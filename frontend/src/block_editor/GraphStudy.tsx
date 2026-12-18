import {useState} from 'react';
import {ReactFlow,Background,Controls,addEdge,useNodesState,useEdgesState,Node,Edge,Connection} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {Config,Frame} from '../stores/model';
import {Instrument} from '../workspaces/engineering/Instrument';
type Data={kind:string,value:number,engine:'python'|'cpp'|'matlab',label:string};
type N=Node<Data>;
type Stats=Record<string,{values:number[],rms:number,fs:number,ms:number,samples:number}>;
const node=(id:string,kind:string,x:number,y:number):N=>({id,position:{x,y},type:kind==='source'?'input':'default',data:{kind,value:kind==='decimate'?2:1,engine:'python',label:kind}});
const initialNodes=[node('input','source',15,95),node('filter','filter',210,40),node('monitor','scope',410,40),node('raw','scope',215,165)];
const link=(a:string,b:string):Edge=>({id:a+'-'+b,source:a,target:b});
const initialEdges=[link('input','filter'),link('filter','monitor'),link('input','raw')];
function read(){try{const v=JSON.parse(localStorage.getItem('eie.graph.v1')||'null');if(v&&Array.isArray(v.nodes)&&v.nodes.length<=32&&v.nodes.every((n:N)=>n.data&&n.position)&&Array.isArray(v.edges))return v}catch{}return {nodes:initialNodes,edges:initialEdges}}
export default function GraphStudy({config,frame}:{config:Config,frame:Frame|null}){
 const [saved]=useState(read),[nodes,setNodes,onNodesChange]=useNodesState<N>(saved.nodes),[edges,setEdges,onEdgesChange]=useEdgesState<Edge>(saved.edges);
 const [selected,select]=useState('filter'),[kind,setKind]=useState('gain'),[stats,setStats]=useState<Stats|null>(null),[error,setError]=useState(''),[msg,message]=useState('');
 const current=nodes.find(n=>n.id===selected);
 function invalidate(){setStats(null);message('')}
 function connect(c:Connection){setEdges(v=>addEdge(c,v));invalidate()}
 async function evaluate(){if(!frame)return;try{
  const body={settings:config,samples:Array.from(frame.raw),nodes:nodes.map(n=>({id:n.id,kind:n.data.kind,value:n.data.value,engine:n.data.engine,inputs:edges.filter(e=>e.target===n.id).map(e=>e.source)}))};
  const r=await fetch('/api/graph',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const v=await r.json();if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:'Invalid graph');setStats(v);setError('')
 }catch(e){setError(String(e));setStats(null)}}
 const chosen=stats?.[selected];
 return <section className="card"><div className="cardhead"><h3>Branching graph study</h3></div><div className="palette"><label>Node type <select value={kind} onChange={e=>setKind(e.target.value)}>{['filter','gain','offset','rectify','sum','subtract','integrate','differentiate','delay','noise','decimate','scope'].map(k=><option key={k}>{k}</option>)}</select></label><button disabled={nodes.length>=32} onClick={()=>{const id=crypto.randomUUID();setNodes(v=>[...v,node(id,kind,100+nodes.length*13,80+nodes.length*12)]);select(id);invalidate()}}>Add node</button><button onClick={()=>{localStorage.setItem('eie.graph.v1',JSON.stringify({nodes,edges}));message('Graph saved')}}>Save layout</button><button disabled={!frame} onClick={evaluate}>Evaluate capture</button></div>
 <div style={{height:310}}><ReactFlow nodes={nodes} edges={edges} onNodesChange={changes=>{onNodesChange(changes);if(changes.some(c=>c.type==='remove'))invalidate()}} onEdgesChange={changes=>{onEdgesChange(changes);if(changes.some(c=>c.type==='remove'))invalidate()}} onConnect={connect} onNodeClick={(_,n)=>select(n.id)} fitView colorMode="dark"><Background/><Controls/></ReactFlow></div>
 <div className="editstrip">{current&&<><b>{current.data.kind}</b>{['gain','offset','delay','noise','decimate'].includes(current.data.kind)&&<label>Parameter <input type="number" value={current.data.value} onChange={e=>{setNodes(ns=>ns.map(n=>n.id===selected?{...n,data:{...n.data,value:+e.target.value}}:n));invalidate()}}/></label>}{['filter','gain','offset','rectify'].includes(current.data.kind)&&<label>Block engine <select value={current.data.engine} onChange={e=>{setNodes(ns=>ns.map(n=>n.id===selected?{...n,data:{...n.data,engine:e.target.value as Data['engine']}}:n));invalidate()}}><option value="python">Python</option><option value="cpp">C++</option><option value="matlab">MATLAB</option></select></label>}</>}{chosen&&<span>{chosen.samples} samples · {chosen.fs} Hz · {chosen.ms.toFixed(3)} ms · RMS {chosen.rms.toPrecision(4)}</span>}{msg}</div>
 {chosen&&<Instrument data={{title:'Selected node output',xlabel:'Time (s)',ylabel:'Amplitude',log:false,series:[{name:current?.data.kind||'Output',x:chosen.values.map((_,i)=>i/chosen.fs),y:chosen.values,mode:'line'}]}}/>}{error&&<p role="alert">{error}</p>}<p className="labNote">Drag between handles to connect blocks. Select a node to inspect its measured output. This trial processes a captured window from zero state.</p></section>
}
