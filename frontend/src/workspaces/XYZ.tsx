import {XYZCross} from '../instruments/XYZCross';
import {XYZWavelet} from "../instruments/XYZWavelet";
import {XYZHistory} from "../instruments/XYZHistory";
import {useEffect,useRef,useState} from 'react';
import {Chart} from '../plots/Chart';

import {XYZSpectrum} from "../instruments/XYZSpectrum";

export function XYZ({acquisition}:{acquisition:'Simulation'|'Hardware'|'Replay'}){
 const [source,setSource]=useState(acquisition==='Simulation'?'sim':'serial'),[port,setPort]=useState(9100),[takes,setTakes]=useState<string[]>([]),[key,select]=useState(''),[mode,setMode]=useState('Idle'),[rows,setRows]=useState<number[][]>([]);
 const [devices,setDevices]=useState<{path:string,description:string}[]>([]),[device,setDevice]=useState(''),[baud,setBaud]=useState(115200);
 const serial=source==='serial'||source==='esp32'||source==='stm32';
 async function refreshPorts(){const response=await fetch('/api/ports');const list=await response.json();setDevices(list);setDevice(old=>list.some((d:{path:string})=>d.path===old)?old:list[0]?.path||'')}
 useEffect(()=>{if(serial)void refreshPorts()},[serial]);
 const [nodes,setNodes]=useState<{op:string,a:string,b:string,value:number,fs?:number}[]>([]);
 function changeNode(i:number,patch:Partial<typeof nodes[number]>){setNodes(old=>old.map((node,j)=>j===i?{...node,...patch}:node))}
 const socket=useRef<WebSocket|null>(null),generation=useRef(0);
 async function refresh(){const r=await fetch('/api/xyz');setTakes(await r.json())}
 useEffect(()=>{void refresh();return ()=>{generation.current++;socket.current?.close()}},[]);
 function append(batch:number[][]){if(batch.length)setRows(old=>old.concat(batch).slice(-512))}
 function record(){
  const ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/api/xyz/capture?source='+source+'&port='+port+'&device='+encodeURIComponent(device)+'&baud='+baud+'&graph='+encodeURIComponent(JSON.stringify(nodes)));
  socket.current=ws;setMode('Recording');setRows([]);
  ws.onmessage=e=>{const data=JSON.parse(e.data);if(data.key)select(data.key);if(data.rows)append(data.rows);
   setTimeout(()=>{if(ws.readyState===1)ws.send('next')},20)};
  ws.onclose=e=>{socket.current=null;setMode(e.reason||'Idle');void refresh()}
 }
 async function replay(){
  const id=++generation.current;setMode('Playing');setRows([]);
  let offset=0,first=0;const start=performance.now();
  try{while(id===generation.current){const r=await fetch('/api/xyz/'+key+'/rows?offset='+offset);if(!r.ok)throw Error('Replay failed');
   const batch:number[][]=await r.json();if(!batch.length)break;
   for(const row of batch){if(!offset)first=row[1];while(id===generation.current && performance.now()-start<(row[1]-first)/1000)await new Promise(resolve=>setTimeout(resolve,10));if(id!==generation.current)return;append([row]);offset++}
  }if(id===generation.current)setMode('Idle')}catch{if(id===generation.current)setMode('Replay failed')}
 }
 const busy=['Playing','Recording'].includes(mode),colors=['#38dae0','#c39aff','#ffba61'];
 const limit=Math.max(1,...rows.flatMap(r=>[...r.slice(2,5),...r.slice(6)].map(Math.abs)));
 return <section className="panel"><h2>XYZ acquisition</h2><select aria-label="XYZ source" disabled={busy||acquisition==='Replay'} value={source} onChange={e=>setSource(e.target.value)}>{acquisition==='Simulation'&&<option value="sim">Simulated accelerometer</option>}{acquisition!=='Simulation'&&<><option value="udp">UDP sensor</option><option value="esp32">ESP32 serial</option><option value="serial">Generic USB serial</option><option value="stm32">STM32 serial</option></>}</select>
 {source==='udp'&&<label> UDP port <input type="number" disabled={busy} value={port} onChange={e=>setPort(+e.target.value)}/> One CSV packet per datagram: seq,time_us,x,y,z</label>}
 {serial&&<div><label>Serial port <select disabled={busy} value={device} onChange={e=>setDevice(e.target.value)}>{!devices.length&&<option value="">No ports detected</option>}{devices.map(d=><option key={d.path} value={d.path}>{d.path} · {d.description}</option>)}</select></label><button disabled={busy} onClick={refreshPorts}>Refresh ports</button><label>Baud rate <select disabled={busy} value={baud} onChange={e=>setBaud(+e.target.value)}>{[9600,57600,115200,230400,460800,921600].map(b=><option key={b}>{b}</option>)}</select></label><small> Send one CSV line per sample: seq,time_us,x,y,z</small></div>}
 <details><summary>Live branching pipeline</summary><fieldset disabled={busy}>
 {nodes.map((n,i)=>{const inputs=['X','Y','Z',...nodes.slice(0,i).map((_,j)=>'B'+(j+1))];return <div key={i}><strong>B{i+1} </strong><select aria-label={'Operation B'+(i+1)} value={n.op} onChange={e=>changeNode(i,{op:e.target.value,fs:n.fs??(source==='sim'?50:100)})}>{['sum','subtract','gain','smooth','abs','lowpass','highpass','notch'].map(o=><option key={o}>{o}</option>)}</select>
 {(['a','b'] as const).filter(k=>k==='a'||['sum','subtract'].includes(n.op)).map(k=><select key={k} aria-label={'B'+(i+1)+' input '+k} value={n[k]} onChange={e=>changeNode(i,{[k]:e.target.value})}>{inputs.map(o=><option key={o}>{o}</option>)}</select>)}
 {['lowpass','highpass','notch'].includes(n.op)&&<><label>Frequency (Hz) <input aria-label={'Frequency B'+(i+1)} type="number" step="any" value={n.value} onChange={e=>changeNode(i,{value:Number(e.target.value)})}/></label><label>Input rate (Hz) <input aria-label={'Rate B'+(i+1)} type="number" step="any" value={n.fs} onChange={e=>changeNode(i,{fs:Number(e.target.value)})}/></label></>}
 {['gain','smooth'].includes(n.op)&&<label>{n.op==='gain'?'Multiplier':'Alpha'} <input type="number" step="any" value={n.value} onChange={e=>changeNode(i,{value:Number(e.target.value)})}/></label>}</div>})}
 <button disabled={nodes.length>=12} onClick={()=>setNodes([...nodes,{op:'sum',a:'X',b:'Y',value:0.5}])}>Add branch</button><button disabled={!nodes.length} onClick={()=>setNodes(nodes.slice(0,-1))}>Remove last branch</button></fieldset></details>
 <button disabled={acquisition==='Replay'||busy||(serial&&!device)} onClick={record}>Record XYZ</button><button disabled={!busy} onClick={()=>{generation.current++;if(socket.current?.readyState===1)socket.current.send('stop');else{socket.current?.close();setMode('Idle')}}}>Stop</button> {mode}
 <div><select aria-label="XYZ recording" disabled={busy} value={key} onChange={e=>select(e.target.value)}><option value="">Select recording</option>{Array.from(new Set([key,...takes])).filter(Boolean).map(k=><option key={k}>{k}</option>)}</select><button disabled={!key||busy} onClick={replay}>Replay XYZ</button>{key&&<a href={'/api/xyz/'+key+'/csv'}>Export XYZ CSV</a>}</div>
 <p>{colors.map((c,i)=><span key={c} style={{color:c,marginRight:20}}>{'XYZ'[i]} {rows[rows.length-1]?.[i+2]?.toFixed(3)}</span>)}{rows[rows.length-1]?.slice(6).map((v,i)=><span key={i} style={{marginRight:20,color:'hsl('+((i*67+45)%360)+' 80% 65%)'}}>B{i+1} {v.toFixed(3)}</span>)}</p><div style={{height:300}}><Chart traces={[...colors.map((color,i)=>({color,data:rows.map(r=>r[i+2])})),...(rows[rows.length-1]?.slice(6)||[]).map((_,i)=>({color:'hsl('+((i*67+45)%360)+' 80% 65%)',data:rows.map(r=>r[6+i])}))]} times={rows.map(r=>r[1])} xMax={rows.length?(rows[rows.length-1][1]-rows[0][1])/1e6:1} yMin={-limit} yMax={limit} xLabel="Time (s)" yLabel="Sensor amplitude"/></div><XYZSpectrum rows={rows}/><XYZHistory rows={rows}/><XYZWavelet rows={rows}/><XYZCross rows={rows}/></section>
}
