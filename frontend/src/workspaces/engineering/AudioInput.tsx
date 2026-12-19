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
 const [status,setStatus]=useState('Demo signal'),[busy,setBusy]=useState(false);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 async function load(blob:Blob,name:string){
  setBusy(true);try{const clip=await decode(blob,name);if(mounted.current){onClip(clip);setStatus(name)}}catch(e){if(mounted.current)setStatus(String(e))}finally{if(mounted.current)setBusy(false)}
 }
 return <div className="labInputs"><label>WAV clip<input type="file" accept=".wav,audio/wav" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void load(f,f.name);e.target.value=''}}/></label>
 <div><button type="button" disabled={busy} onClick={()=>{onClip(null);setStatus('Demo signal')}}>Use demo</button></div><small role="status">{status}</small></div>
}
