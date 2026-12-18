import {RoboticsLab,type Calibration} from './RoboticsLab';
import {ClockAlignment} from './ClockAlignment';
import {useEffect,useRef,useState} from 'react';
import {Chart} from '../plots/Chart';
export type DeviceConfig={id:string,source:string,params:string,hello?:object,hz:number};
export type Track={status:string,count:number,gaps:number,rows:number[][],channels:string[],units:string[]};
const blank=():Track=>({status:'Connecting',count:0,gaps:0,rows:[],channels:[],units:[]});
const api='/api/device-sessions';
export function MultiDevice({config,disabled}:{config:DeviceConfig,disabled:boolean}){
 const [queue,setQueue]=useState<DeviceConfig[]>([]),[tracks,setTracks]=useState<Record<string,Track>>({}),[mode,setMode]=useState('Idle'),[keys,setKeys]=useState<string[]>([]),[key,select]=useState(''),[cursor,setCursor]=useState(0);
 const [aligned,setAligned]=useState(false);
 const [cal,setCal]=useState<Calibration|null>(null);
 const sockets=useRef<WebSocket[]>([]),generation=useRef(0),reader=useRef<AbortController|null>(null);
 const running=mode==='Recording'||mode==='Replay';
 function close(){generation.current++;sockets.current.forEach(s=>s.close());sockets.current=[];reader.current?.abort()}
 useEffect(()=>{void refresh();return close},[]);
 async function refresh(){const r=await fetch(api);if(r.ok)setKeys(await r.json())}
 function patch(id:string,fn:(t:Track)=>Track){setTracks(old=>({...old,[id]:fn(old[id]||blank())}))}
 function append(id:string,rows:number[][]){if(rows.length)patch(id,t=>({...t,count:t.count+rows.length,gaps:t.gaps+rows.reduce((s,r)=>s+r[3],0),rows:t.rows.concat(rows).slice(-256)}))}
 async function start(){
  close();setCal(null);const gen=generation.current;setTracks({});setMode('Recording');setCursor(0);
  try{const r=await fetch(api,{method:'POST'});if(!r.ok)throw Error();const session=(await r.json()).key;if(gen!==generation.current)return;
   setAligned(false);select(session);void refresh();let first=Infinity;
   for(const c of queue){
    const s=new WebSocket(location.origin.replace(/^http/,'ws')+'/api/xyz/devices/capture?'+c.params+'&session='+session);
    sockets.current.push(s);patch(c.id,blank);
    s.onopen=()=>{if(c.hello)s.send(JSON.stringify(c.hello))};
    s.onmessage=async e=>{if(gen!==generation.current)return;
     try{const msg=JSON.parse(e.data);
      if(msg.key){const m=await (await fetch('/api/xyz/devices/'+msg.key+'/metadata')).json();if(gen!==generation.current)return;patch(c.id,t=>({...t,channels:m.channels,units:m.units,status:'Recording'}))}
      const state=msg.ble?.state||msg.mqtt?.state||(msg.ros?msg.ros.matched+' matched ROS publisher(s)':null);
      if(state)patch(c.id,t=>({...t,status:state}));
      if(msg.rows?.length){append(c.id,msg.rows);first=Math.min(first,msg.rows[0][2]);setCursor(v=>Math.max(v,(msg.rows[msg.rows.length-1][2]-first)/1e6))}
      if(msg.instrument_samples!==undefined)patch(c.id,t=>({...t,count:msg.instrument_samples,gaps:msg.instrument_missed}));
      setTimeout(()=>{if(s.readyState===1)s.send('next')},c.source==='sim'?1000/c.hz:15);
     }catch{s.close()}}
    s.onclose=e=>{if(gen===generation.current)patch(c.id,t=>({...t,status:'Disconnected'+(e.reason?' · '+e.reason:'')}))};
   }
  }catch{close();setMode('Session start failed')}
 }
 async function replay(){
  close();setCal(null);const gen=generation.current,controller=new AbortController();reader.current=controller;setMode('Replay');setTracks({});setCursor(0);
  try{const resp=await fetch(api+'/'+key+'/replay?aligned='+aligned,{signal:controller.signal});if(!resp.ok||!resp.body)throw Error();
   const endings:Record<string,string>={};
   const stream=resp.body.pipeThrough(new TextDecoderStream()).getReader();let partial='',first:number|undefined,start=0;
   while(gen===generation.current){const {done,value}=await stream.read();if(done)break;
    const lines=(partial+value).split('\n');partial=lines.pop()!;
    for(const line of lines){if(gen!==generation.current)return;const msg=JSON.parse(line);
     if(msg.tracks){setCal(msg.alignment??null);for(const t of msg.tracks){endings[t.device_id]=t.end_reason||'Finished';patch(t.device_id,()=>({...blank(),channels:t.channels,units:t.units,status:'Replay'}))}continue}
     if(first===undefined){first=Number(msg.timeline_us);start=performance.now()}
     const elapsed=(msg.timeline_us-first)/1000;
     while(gen===generation.current&&performance.now()-start<elapsed)await new Promise(r=>setTimeout(r,Math.min(40,elapsed-performance.now()+start)));
     if(gen!==generation.current)return;append(msg.device,[[...msg.row.slice(0,2),msg.timeline_us,...msg.row.slice(3)]]);setCursor(elapsed/1000);
    }
   }
   if(gen===generation.current){setMode('Replay complete');setTracks(old=>Object.fromEntries(Object.entries(old).map(([id,t])=>[id,{...t,status:endings[id]}])))}
  }catch{if(gen===generation.current)setMode('Replay failed')}
 }
 return <details><summary>Multi-device session</summary>
 <button disabled={disabled||running||queue.some(c=>c.id===config.id)} onClick={()=>setQueue([...queue,config])}>Add configured device</button>
 {queue.map(c=><p key={c.id}>{c.id} · {c.source} · {c.hz} Hz <button disabled={running} onClick={()=>setQueue(queue.filter(d=>d!==c))}>Remove</button></p>)}
 <button disabled={running||queue.length<2} onClick={start}>Record session</button><button disabled={!running} onClick={()=>{close();setMode('Stopped');setTracks(old=>Object.fromEntries(Object.entries(old).map(([id,t])=>[id,{...t,status:t.status.startsWith('Disconnected')?t.status:'Stopped'}])))}}>Stop session</button>
 <select aria-label="Saved session" disabled={running} value={key} onChange={e=>{select(e.target.value);setAligned(false)}}><option value="">Select session</option>{Array.from(new Set([key,...keys])).filter(Boolean).map(k=><option key={k}>{k}</option>)}</select>
 <button disabled={running||!key} onClick={replay}>Replay session</button>{key&&<a href={api+'/'+key+'/csv?aligned='+aligned}>Export session CSV</a>}
 {key&&<ClockAlignment session={key} aligned={aligned} change={setAligned} disabled={running}/>}
 <RoboticsLab tracks={tracks} cal={cal}/>
 <p>{mode} · {cal?'Aligned':'Host-arrival'} timeline {cursor.toFixed(3)} s</p>
 {Object.entries(tracks).map(([id,t])=><section aria-label={id+' session track'} key={id}><h3>{id}</h3><p>{t.status} · {t.count} samples · {t.gaps} missing</p>
 {t.channels.map((c,i)=><span key={c} style={{marginRight:12}}>{id}.{c} {t.rows[t.rows.length-1]?.[4+i]?.toFixed(3)} {t.units[i]}</span>)}
 {t.rows.length>1&&<div style={{height:160}}><Chart traces={[{color:'#38dae0',data:t.rows.map(r=>r[4])}]} times={t.rows.map(r=>r[2])} xMax={(t.rows[t.rows.length-1][2]-t.rows[0][2])/1e6} yMin={Math.min(-1,...t.rows.map(r=>r[4]))} yMax={Math.max(1,...t.rows.map(r=>r[4]))} xLabel="Track time (s)" yLabel={t.channels[0]}/></div>}</section>)}</details>
}
