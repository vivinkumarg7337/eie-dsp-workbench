import {useEffect,useRef,useState} from 'react';

import {pairPhone} from './phoneVoice';
import {exportVoiceMat} from './voiceMat';

type AudioSession={ctx:AudioContext,stream:MediaStream,high:BiquadFilterNode,low:BiquadFilterNode,
 notch:BiquadFilterNode,wet:GainNode,dry:GainNode,monitor:GainNode,rec:AudioWorkletNode};
function wav(parts:Float32Array[],rate:number){
 const n=parts.reduce((total,p)=>total+p.length,0),buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
 function tag(at:number,s:string){for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}
 tag(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
 tag(36,'data');v.setUint32(40,2*n,true);let pos=44;
 for(const part of parts)for(const x of part){v.setInt16(pos,Math.round(Math.max(-1,Math.min(1,x))*(x<0?32768:32767)),true);pos+=2}
 return URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));
}
export function LiveVoice(){
 const session=useRef<AudioSession|null>(null),epoch=useRef(0),urls=useRef<string[]>([]);
 const [active,setActive]=useState(false),[pending,setPending]=useState(false),[recording,record]=useState(false),[monitor,listen]=useState(false);
 const [hp,H]=useState(100),[lp,L]=useState(4000),[hum,N]=useState(0),[bypass,B]=useState(false),[vol,V]=useState(.25);
 const [error,E]=useState(''),[clips,C]=useState<string[]>([]),[rate,R]=useState(0),[devices,D]=useState<MediaDeviceInfo[]>([]),[mic,M]=useState('');
 const [levels,meter]=useState([0,0]);
 async function devicesList(){try{D(await navigator.mediaDevices.enumerateDevices())}catch{/* Permission may be pending. */}}
 const call=useRef<WebSocket|null>(null);
 const [callState,setCallState]=useState<'off'|'starting'|'on'>('off');
 function endCall(){
  session.current?.rec.port.postMessage('call-off');
  const socket=call.current;call.current=null;socket?.close();setCallState('off');
 }
 function startCall(){
  const s=session.current;if(!s||call.current)return;
  E('');setCallState('starting');
  const socket=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/api/voice/call/${s.ctx.sampleRate}`);
  call.current=socket;
  socket.onmessage=e=>{
   if(call.current!==socket)return;
   const msg=JSON.parse(e.data);
   if(msg.error){E(msg.error);endCall();return}
   if(msg.ready){s.rec.port.postMessage('call-on');setCallState('on')}
  };
  socket.onclose=()=>{if(call.current===socket){E('Call microphone disconnected. Check the local audio service and restart the call microphone.');endCall()}};
 }
 const phone=useRef<ReturnType<typeof pairPhone>|null>(null);
 const [joint,setJoint]=useState(false),[qr,setQr]=useState('');
 const [phoneStats,setPhoneStats]=useState<{status?:string,rtt?:number,jitter?:number,take?:string,samples?:number}>({});
 const [pairLink,showPairLink]=useState('');
 function dispose(){phone.current?.close();phone.current=null;showPairLink('');endCall();epoch.current++;const s=session.current;session.current=null;if(s){s.stream.getTracks().forEach(t=>t.stop());void s.ctx.close()}}
 function stop(){dispose();setPending(false);setActive(false);record(false);listen(false);meter([0,0])}
 useEffect(()=>{void devicesList();return ()=>{dispose();urls.current.forEach(URL.revokeObjectURL)}},[]);
 useEffect(()=>{
  const s=session.current;if(!s)return;const t=s.ctx.currentTime;
  s.high.frequency.setTargetAtTime(hp,t,.01);s.low.frequency.setTargetAtTime(Math.min(lp,s.ctx.sampleRate*.49),t,.01);
  s.notch.type=hum?'notch':'allpass';s.notch.frequency.value=hum||0;
  s.wet.gain.setTargetAtTime(bypass?0:1,t,.008);s.dry.gain.setTargetAtTime(bypass?1:0,t,.008);
  s.monitor.gain.setTargetAtTime(monitor?vol:0,t,.008);
 },[active,hp,lp,hum,bypass,vol,monitor]);
 async function start(){
  const token=++epoch.current;setPending(true);E('');let ctx:AudioContext|undefined,stream:MediaStream|undefined;
  try{
   ctx=new AudioContext({latencyHint:'interactive'});await ctx.resume();
   if(mic==='phone'){
    setPhoneStats({});phone.current=pairPhone(ctx,joint,({url,qr,...state})=>{
     if(token!==epoch.current)return;
     if(url)showPairLink(url);if(qr)setQr(qr);
     setPhoneStats(prev=>({...prev,...state}));
    },msg=>{if(token===epoch.current){stop();E(msg)}});
    stream=await phone.current.stream;
   }else stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:mic?{exact:mic}:undefined,channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
   await ctx.audioWorklet.addModule('/voice-recorder.js');
   if(token!==epoch.current){stream.getTracks().forEach(t=>t.stop());await ctx.close();return}
   const src=ctx.createMediaStreamSource(stream),high=ctx.createBiquadFilter(),low=ctx.createBiquadFilter(),notch=ctx.createBiquadFilter();
   high.type='highpass';low.type='lowpass';high.Q.value=low.Q.value=Math.SQRT1_2;notch.Q.value=15;
   const wet=ctx.createGain(),dry=ctx.createGain(),out=ctx.createGain(),monitorNode=ctx.createGain();
   dry.gain.value=0;monitorNode.gain.value=0;
   src.connect(high).connect(notch).connect(low).connect(wet).connect(out);src.connect(dry).connect(out);
   out.connect(monitorNode).connect(ctx.destination);
   const rec=new AudioWorkletNode(ctx,'paired-voice-recorder',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[1]});
   src.connect(rec,0,0);out.connect(rec,0,1);rec.connect(ctx.destination); // silent output keeps the recorder scheduled
   const raw:Float32Array[]=[],filtered:Float32Array[]=[];const fs=ctx.sampleRate;
   rec.port.onmessage=({data})=>{if(epoch.current!==token)return;if(data.call){
     const socket=call.current;
     if(socket?.readyState===WebSocket.OPEN && socket.bufferedAmount<fs*0.4)socket.send(data.call);
    }
    if(data.raw){raw.push(data.raw);filtered.push(data.filtered)}
    if(data.done){record(false);if(raw.length){urls.current.forEach(URL.revokeObjectURL);urls.current=[wav(raw,fs),wav(filtered,fs)];C(urls.current);raw.length=filtered.length=0}}};
   const taps=[src,out].map(node=>{const a=ctx!.createAnalyser();a.fftSize=1024;node.connect(a);return a});
   const buffer=new Float32Array(1024);
   function update(){if(token!==epoch.current)return;meter(taps.map(a=>{a.getFloatTimeDomainData(buffer);return Math.max(...buffer.map(Math.abs))}));setTimeout(update,150)}
   session.current={ctx,stream,high,low,notch,wet,dry,monitor:monitorNode,rec};stream.getAudioTracks()[0].onended=()=>{if(token===epoch.current){stop();E('Microphone disconnected')}};
   showPairLink('');R(fs);setActive(true);setPending(false);void devicesList();update();
  }catch(err){stream?.getTracks().forEach(t=>t.stop());if(ctx&&ctx.state!=='closed')void ctx.close();if(token===epoch.current){stop();E(String(err))}}
 }
 return <section className="card insbody"><h3>Live voice</h3><label>Voice microphone <select disabled={active||pending} value={mic} onChange={e=>M(e.target.value)}><option value="">System default</option><option value="phone">Wireless phone</option>{devices.filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default').map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Microphone '+(i+1)}</option>)}</select></label>
 {mic==='phone'&&<label><input type="checkbox" checked={joint} disabled={active||pending} onChange={e=>setJoint(e.target.checked)}/>Record six-axis IMU with voice</label>}
 <label>Voice high-pass <select value={hp} onChange={e=>H(+e.target.value)}>{[60,100,180,300].map(v=><option key={v} value={v}>{v} Hz</option>)}</select></label>
 <label>Voice low-pass <select value={lp} onChange={e=>L(+e.target.value)}>{[1000,2000,4000,8000].map(v=><option key={v} value={v}>{v} Hz</option>)}</select></label>
 <label>Hum notch <select value={hum} onChange={e=>N(+e.target.value)}>{[0,50,60].map(v=><option key={v} value={v}>{v?v+' Hz':'Off'}</option>)}</select></label>
 <label><input type="checkbox" checked={bypass} onChange={e=>B(e.target.checked)}/>Bypass voice filters</label>
 <button disabled={active||pending} onClick={start}>Start voice microphone</button><button disabled={(!active&&!(pending&&mic==='phone'))||recording} onClick={stop}>{pending&&mic==='phone'?'Cancel pairing':'Stop microphone'}</button>
 {pairLink&&qr&&<img width={200} height={200} style={{background:'white'}} alt="Phone pairing QR code" src={qr}/>}
 {mic==='phone'&&active&&<p>{phoneStats.status} · Link RTT {phoneStats.rtt?.toFixed(1)??'—'} ms · Audio jitter {phoneStats.jitter?.toFixed(1)??'—'} ms</p>}
 {mic==='phone'&&phoneStats.take&&<p><a href={'/api/xyz/'+phoneStats.take+'/csv'}>Export phone IMU CSV</a> · Saved in Devices</p>}
 {pairLink&&<label>Open this pairing link on your phone <input aria-label="Phone pairing link" readOnly value={pairLink} onFocus={e=>e.target.select()}/></label>}
 <label><input type="checkbox" disabled={!active} checked={monitor} onChange={e=>listen(e.target.checked)}/>Monitor in headphones</label>
 <label>Monitor volume <input type="range" min={0} max={1} step=".01" value={vol} onChange={e=>V(+e.target.value)}/></label>
 <button disabled={!active} onClick={callState==='off'?startCall:endCall}>{callState==='off'?'Start call microphone':callState==='starting'?'Cancel call microphone':'Stop call microphone'}</button>
 {callState==='on'&&<p role="status">Select EIE_Filtered_Voice as the microphone in your call. Keep headphones selected as the speaker.</p>}
 <small>Connect headphones and select them as your system output before enabling monitoring.</small>
 {active&&<p>{rate} Hz · Raw peak {levels[0].toFixed(3)} · Filtered peak {levels[1].toFixed(3)}</p>}
 <button disabled={!active} onClick={()=>{if(recording)session.current?.rec.port.postMessage('finish');else{record(true);session.current?.rec.port.postMessage('record')}}}>{recording?'Finish voice take':'Record voice take'}</button> <small>Up to 60 seconds per take</small>
 {clips.length===2&&<button onClick={()=>void exportVoiceMat(clips).catch(e=>E(String(e)))}>Download MATLAB take</button>}{clips.map((url,i)=><div className="labPlayback" key={url}><label>{i?'Filtered voice':'Raw voice'}<audio controls aria-label={i?'Filtered voice playback':'Raw voice playback'} src={url}/></label><a href={url} download={(i?'filtered':'raw')+'-voice.wav'}>Download {i?'filtered':'raw'} WAV</a></div>)}{error&&<p role="alert">{error}</p>}</section>
}
