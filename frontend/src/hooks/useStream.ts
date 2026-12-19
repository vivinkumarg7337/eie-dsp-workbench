import {useEffect,useRef,useState} from 'react';
import {Config,Frame,unpack} from '../stores/model';
type Telemetry={trigger_state?:string,shot_key?:string,cpu:number|null,rss:number,display_skips:number,paused:boolean,recording:string|null,samples:number,received:number,invalid:number,missing:number,waiting:boolean,measured_hz:number|null};
const initial:Telemetry={cpu:null,rss:0,display_skips:0,paused:false,recording:null,samples:0,received:0,invalid:0,missing:0,waiting:false,measured_hz:null};
export function useStream(config:Config, revision:number){
 const [frame,setFrame]=useState<Frame|null>(null),[status,setStatus]=useState('Idle'),[error,setError]=useState('');
 const [telemetry,setTelemetry]=useState(initial);
 const socket=useRef<WebSocket|null>(null);
 useEffect(()=>{
   if(!revision){
    socket.current=null;setFrame(null);setStatus('Idle');setError('');setTelemetry(initial);
    return;
   }
   let active=true;
   setFrame(null);setStatus('Connecting');setError('');setTelemetry(initial);
   const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/stream');
   socket.current=ws;ws.binaryType='arraybuffer';
   ws.onopen=()=>{if(active)ws.send(JSON.stringify({...config,compare_fft:config.blocks.length>0}))};
   ws.onmessage=e=>{
     if(!active)return;
     if(typeof e.data!=='string'){setFrame(unpack(e.data));return}
     const m=JSON.parse(e.data);
     if(m.error){setError(m.error);return}
     setTelemetry(m);
     if(m.waiting&&!m.paused)setFrame(null);
     setStatus(m.paused?'Paused':m.waiting?'Waiting for data':'Live');
   };
   ws.onclose=()=>{if(active){setStatus('Offline');setFrame(null);setTelemetry(initial)}};
   ws.onerror=()=>{if(active)setError('Stream unavailable. Check the local server and reconnect.')};
   return ()=>{active=false;ws.onopen=ws.onmessage=ws.onclose=ws.onerror=null;ws.close()};
 },[config,revision]);
 function command(action:string,fields:Record<string,unknown>={}){
   const ws=socket.current;
   if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({action,...fields}));
 }
 function transport(action:'run'|'pause'|'stop'){
   if(action!=='stop'){command(action);return}
   const ws=socket.current;
   if(ws){ws.onmessage=ws.onopen=ws.onclose=null;ws.close()}
   setStatus('Stopped');setFrame(null);setTelemetry(initial);
 }
 return {frame,status,error,transport,telemetry,command};
}
