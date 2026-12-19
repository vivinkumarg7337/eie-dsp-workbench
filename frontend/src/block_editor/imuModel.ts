import type {Node,Edge} from '@xyflow/react';
export const axes=['ax','ay','az','gx','gy','gz'];
export const kinds=['axis','gain','offset','rectify','sum','scope'] as const;
export type Kind=typeof kinds[number];
export type Block=Node<{kind:Kind,axis:string,value:number,label:string}>;
export type Model={nodes:Block[],edges:Edge[]};
export function block(id:string,kind:Kind,x:number,y:number,axis='ax',value=1):Block {
 return {id,type:kind==='axis'?'input':kind==='scope'?'output':'default',position:{x,y},
  data:{kind,axis,value,label:kind==='axis'?axis:kind==='gain'||kind==='offset'?kind+' '+value:kind==='scope'?'Scope '+axis:kind}};
}
export function template():Model {
 const nodes=axes.flatMap((axis,i)=>[block(axis,'axis',20,i*70,axis),block('out-'+axis,'scope',430,i*70,axis)]);
 nodes.push(block('scale','gain',220,440,'ax',2),block('out-scale','scope',430,440,'2 × ax'));
 const edges=axes.map(axis=>({id:'wire-'+axis,source:axis,target:'out-'+axis}));
 edges.push({id:'branch',source:'ax',target:'scale'},{id:'scaled',source:'scale',target:'out-scale'});
 return {nodes,edges};
}
export function validate(model:Model,complete=false){
 if(!model||!Array.isArray(model.nodes)||!Array.isArray(model.edges)||model.nodes.length>64||model.edges.length>128)throw Error('Model exceeds editor limits');
 const nodes=new Map(model.nodes.map(n=>[n.id,n]));
 if(nodes.size!==model.nodes.length)throw Error('Duplicate block ID');
 for(const n of model.nodes){
  if(typeof n.id!=='string'||!n.id||!kinds.includes(n.data.kind)||!Number.isFinite(n.data.value)||!Number.isFinite(n.position.x)||!Number.isFinite(n.position.y)||typeof n.data.label!=='string'||(n.data.kind==='axis'&&!axes.includes(n.data.axis)))throw Error('Invalid block');
 }
 const order:Block[]=[],done=new Set<string>(),active=new Set<string>(),wires=new Set<string>(),ids=new Set<string>();
 for(const e of model.edges){
  const pair=JSON.stringify([e.source,e.target]);
  if(typeof e.id!=='string'||ids.has(e.id)||wires.has(pair)||!nodes.has(e.target)||!nodes.has(e.source)||nodes.get(e.source)?.data.kind==='scope')throw Error('Invalid or duplicate wire');
  wires.add(pair);ids.add(e.id);
 }
 function visit(n:Block){
  if(done.has(n.id))return;
  if(active.has(n.id))throw Error('A wire would create a cycle');
  active.add(n.id);
  const parents=model.edges.filter(e=>e.target===n.id),arity=n.data.kind==='axis'?0:n.data.kind==='sum'?2:1;
  if(parents.length>arity||(complete&&parents.length!==arity))throw Error(n.data.label+' requires '+arity+' input(s)');
  for(const e of parents)visit(nodes.get(e.source)!);
  active.delete(n.id);done.add(n.id);order.push(n);
 }
 model.nodes.forEach(visit);
 if(complete&&!order.some(n=>n.data.kind==='scope'))throw Error('Connect at least one scope');
 return order;
}
export function compile(model:Model,channels:string[]){
 const order=validate(model,true);
 const steps=order.map(n=>{
  const index=channels.indexOf(n.data.axis);
  if(n.data.kind==='axis'&&index<0)throw Error('Recording lacks '+n.data.axis);
  return {n,index,parents:model.edges.filter(e=>e.target===n.id).map(e=>order.findIndex(p=>p.id===e.source))};
 });
 return (row:number[])=>{
  const values:number[]=[],output:number[]=[];
  for(const {n,index,parents} of steps){
   const x=values[parents[0]],{kind,value}=n.data;
   const y=kind==='axis'?row[4+index]:kind==='gain'?x*value:kind==='offset'?x+value:kind==='rectify'?Math.abs(x):kind==='sum'?x+values[parents[1]]:x;
   if(!Number.isFinite(y))throw Error('Invalid numeric result at '+n.data.label);
   values.push(y);if(kind==='scope')output.push(y);
  }
  return output;
 };
}
