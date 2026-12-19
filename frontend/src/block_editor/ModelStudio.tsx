import {useEffect,useRef,useState} from 'react';
import {ReactFlow,Background,Controls,useNodesState,useEdgesState,ReactFlowInstance,Edge} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {axes,block,Block,compile,Kind,kinds,Model,template,validate} from './imuModel';
import {Chart} from '../plots/Chart';

export default function ModelStudio(){
 const [initial]=useState(template),[nodes,setNodes,onNodesChange]=useNodesState(initial.nodes),[edges,setEdges,onEdgesChange]=useEdgesState(initial.edges);
 const model={nodes,edges},flow=useRef<ReactFlowInstance<Block,Edge>|null>(null);
 const [past,history]=useState<Model[]>([]),[future,redoStack]=useState<Model[]>([]);
 const [selected,select]=useState(''),[wire,selectWire]=useState('');
 const current=nodes.find(n=>n.id===selected);
 const [message,status]=useState(''),[takes,list]=useState<string[]>([]),[take,choose]=useState('');
 const [rows,show]=useState<number[][]>([]),[labels,label]=useState<string[]>([]),[cursor,seek]=useState(0),[playing,play]=useState(false),[loading,load]=useState(false);
 const request=useRef<AbortController|null>(null);
 useEffect(()=>{const c=new AbortController();fetch('/api/xyz/devices',{signal:c.signal}).then(r=>r.json()).then(list).catch(()=>{});return()=>{c.abort();request.current?.abort()}},[]);
 function clear(){request.current?.abort();load(false);play(false);show([]);seek(0);status('')}
 function remember(){history(h=>[...h.slice(-49),model]);redoStack([]);clear()}
 function restore(next:Model){setNodes(next.nodes);setEdges(next.edges);select('');selectWire('');clear()}
 function commit(next:Model){try{validate(next);remember();restore(next)}catch(e){status(String(e))}}
 function add(kind:Kind,x:number,y:number){const id=crypto.randomUUID();const n=block(id,kind,x,y,kind==='scope'?id.slice(0,5):'ax');commit({nodes:[...nodes,n],edges});select(n.id)}
 function update(axis:string,value:number){if(!current)return;const n=block(current.id,current.data.kind,current.position.x,current.position.y,axis,value);remember();setNodes(nodes.map(v=>v.id===n.id?n:v))}
 function save(){const url=URL.createObjectURL(new Blob([JSON.stringify({format:'eie-imu-model',version:1,...model},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='imu-model.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 async function open(file:File){try{
  if(file.size>256*1024)throw Error('Model exceeds 256 KiB');
  const data=JSON.parse(await file.text());if(data.format!=='eie-imu-model'||data.version!==1)throw Error('Unknown model format');validate(data);
  commit({nodes:data.nodes.map((n:Block)=>block(n.id,n.data.kind,n.position.x,n.position.y,n.data.axis,n.data.value)),edges:data.edges.map((e:Edge)=>({id:e.id,source:e.source,target:e.target}))});
 }catch(e){status(String(e))}}
 async function replay(){
  clear();const c=new AbortController();request.current=c;load(true);
  try{
   const get=async(path:string)=>{const r=await fetch('/api/xyz/'+path,{signal:c.signal});if(!r.ok)throw Error('Cannot read recording');return r.json()};
   const meta=await get('devices/'+take+'/metadata'),evaluate=compile(model,meta.channels);
   const result:number[][]=[];
   for(;;){const batch:number[][]=await get(take+'/rows?offset='+result.length);if(!batch.length)break;
    if(result.length+batch.length>250000)throw Error('Choose a take with up to 250,000 samples');
    for(const row of batch)result.push([row[1],...evaluate(row)]);
   }
   if(!result.length)throw Error('Empty recording');
   if(c.signal.aborted)return;
   label(validate(model,true).filter(n=>n.data.kind==='scope').map(n=>n.data.label));show(result);play(true);
  }catch(e){if(!c.signal.aborted)status(String(e))}finally{if(!c.signal.aborted)load(false)}
 }
 useEffect(()=>{if(!playing||!rows.length)return;let i=cursor,frame=0;const start=performance.now();
  const tick=()=>{const time=rows[cursor][0]+(performance.now()-start)*1000;while(i+1<rows.length&&rows[i+1][0]<=time)i++;seek(i);if(i===rows.length-1)play(false);else frame=requestAnimationFrame(tick)};
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)
 },[playing,rows]);
 const window=rows.slice(Math.max(0,cursor-255),cursor+1),limit=Math.max(.01,...window.flatMap(r=>r.slice(1).map(Math.abs)));
 return <section className="card"><div className="cardhead"><h3>IMU model editor</h3></div><div className="computeBody">
 <div className="palette">{kinds.map(k=><button key={k} draggable onDragStart={e=>e.dataTransfer.setData('application/x-eie-block',k)} onClick={()=>add(k,80+nodes.length*8,60+nodes.length*12)}>{k}</button>)}
 <button disabled={!past.length} onClick={()=>{redoStack([...future,model]);restore(past.at(-1)!);history(past.slice(0,-1))}}>Undo</button>
 <button disabled={!future.length} onClick={()=>{history([...past,model]);restore(future.at(-1)!);redoStack(future.slice(0,-1))}}>Redo</button>
 <button onClick={save}>Save model</button><label>Load model <input type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)void open(f);e.target.value=''}}/></label></div>
 <p>Drag blocks onto the canvas. Wire an output handle to an input. An output can feed several blocks.</p>
 <div style={{height:420}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const k=e.dataTransfer.getData('application/x-eie-block') as Kind;const pos=flow.current?.screenToFlowPosition({x:e.clientX,y:e.clientY});if(pos&&kinds.includes(k))add(k,pos.x,pos.y)}}>
 <ReactFlow nodes={nodes} edges={edges} onInit={f=>{flow.current=f}} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} deleteKeyCode={null} onNodeDragStart={remember} onNodeClick={(_,n)=>{select(n.id);selectWire('')}} onPaneClick={()=>{select('');selectWire('')}} onEdgeClick={(_,e)=>{selectWire(e.id);select('')}} onConnect={c=>commit({nodes,edges:[...edges,{id:crypto.randomUUID(),source:c.source,target:c.target}]})} fitView colorMode="dark"><Controls/><Background/></ReactFlow></div>
 <div className="editstrip">{current&&<><b>{current.data.label}</b>{current.data.kind==='axis'&&<label>Channel <select value={current.data.axis} onChange={e=>update(e.target.value,current.data.value)}>{axes.map(a=><option key={a}>{a}</option>)}</select></label>}
 {['gain','offset'].includes(current.data.kind)&&<label>Parameter <input type="number" value={current.data.value} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))update(current.data.axis,e.target.valueAsNumber)}}/></label>}
 <button onClick={()=>commit({nodes:nodes.filter(n=>n.id!==selected),edges:edges.filter(e=>e.source!==selected&&e.target!==selected)})}>Delete block</button></>}
 {wire&&<button onClick={()=>commit({nodes,edges:edges.filter(e=>e.id!==wire)})}>Delete wire</button>}</div>
 <div className="palette"><label>IMU recording <select value={take} onChange={e=>{clear();choose(e.target.value)}}><option value="">Select recording</option>{takes.map(k=><option key={k}>{k}</option>)}</select></label><button disabled={!take||loading} onClick={replay}>Run model replay</button>
 {rows.length>0&&<button onClick={()=>{if(cursor===rows.length-1)seek(0);play(!playing)}}>{playing?'Pause playback':'Play outputs'}</button>}</div>
 {loading&&<p>Processing recording…</p>}{message&&<p role="alert">{message}</p>}
 {!!rows.length&&<><label>Model sample <input type="range" min={0} max={rows.length-1} value={cursor} onChange={e=>{play(false);seek(+e.target.value)}}/></label>
 <p>Sample {cursor+1} of {rows.length} · {rows[cursor][0]} µs</p>
 <table aria-label="Model outputs"><tbody>{labels.map((name,i)=><tr key={i}><th>{name}</th><td>{rows[cursor][i+1]}</td></tr>)}</tbody></table>
 {window.length>1&&<div style={{height:220}}><Chart times={window.map(r=>r[0])} traces={labels.map((_,i)=>({data:window.map(r=>r[i+1]),color:'hsl('+i*51+' 80% 65%)'}))} xMax={(window.at(-1)![0]-window[0][0])/1e6} yMin={-limit} yMax={limit} xLabel="Time (s)" yLabel="Channel value"/></div>}</>}
 </div></section>
}
