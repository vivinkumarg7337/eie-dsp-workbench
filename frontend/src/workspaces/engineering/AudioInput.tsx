import {useEffect,useRef,useState} from 'react';
export type Clip={samples:Float32Array,fs:number,name:string};
async function decode(blob:Blob,name:string):Promise<Clip>{
 if(blob.size>16*1024*1024)throw Error('Choose an audio file smaller than 16 MiB.');
 const audio=new AudioContext({sampleRate:48000});
 try{
  const buf=await audio.decodeAudioData(await blob.arrayBuffer());
  if(buf.duration>10.001||buf.length<512)throw Error('Choose a clip between 11 milliseconds and 10 seconds.');
  const samples=new Float32Array(buf.length);
  for(let c=0;c<buf.numberOfChannels;c++){const channel=buf.getChannelData(c);for(let i=0;i<samples.length;i++)samples[i]+=channel[i]/buf.numberOfChannels}
  return {samples,fs:buf.sampleRate,name}
 }finally{await audio.close()}
}
export function AudioInput({onClip}:{onClip:(clip:Clip|null)=>void}){
 const [status,setStatus]=useState('Demo signal'),[busy,setBusy]=useState(false),[recording,setRecording]=useState(false);
 const mounted=useRef(true),rec=useRef<MediaRecorder|null>(null),timer=useRef(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clearTimeout(timer.current);if(rec.current?.state==='recording')rec.current.stop();rec.current?.stream.getTracks().forEach(t=>t.stop())}},[]);
 async function load(blob:Blob,name:string){
  setBusy(true);try{const clip=await decode(blob,name);if(mounted.current){onClip(clip);setStatus(name)}}catch(e){if(mounted.current)setStatus(String(e))}finally{if(mounted.current)setBusy(false)}
 }
 async function record(){
  if(recording){rec.current?.stop();return}
  setBusy(true);let stream:MediaStream|undefined;
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return}
   const r=new MediaRecorder(stream);rec.current=r;const chunks:Blob[]=[];
   r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   r.onstop=()=>{clearTimeout(timer.current);r.stream.getTracks().forEach(t=>t.stop());if(mounted.current){setRecording(false);void load(new Blob(chunks,{type:r.mimeType}),'Microphone clip')}};
   r.start();setRecording(true);setStatus('Microphone active');timer.current=window.setTimeout(()=>{if(r.state==='recording')r.stop()},5000)
  }catch(e){stream?.getTracks().forEach(t=>t.stop());if(mounted.current){setStatus(String(e));setBusy(false)}}
 }
 return <div className="labInputs"><label>WAV clip<input type="file" accept=".wav,audio/wav" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void load(f,f.name);e.target.value=''}}/></label>
 <div><button type="button" disabled={busy&&!recording} onClick={record}>{recording?'Finish capture':'Capture mic · 5 s'}</button> <button type="button" disabled={busy} onClick={()=>{onClip(null);setStatus('Demo signal')}}>Use demo</button></div><small role="status">{status}</small></div>
}
