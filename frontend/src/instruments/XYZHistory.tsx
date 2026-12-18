import {useEffect,useMemo,useRef,useState} from 'react';
import {spectrum} from './XYZSpectrum';

type Slice={time:number,bins:number[]};
type View='Spectrogram'|'Waterfall';
const floor=-80,ceiling=20;
function level(amplitude:number){
 return Math.min(1,Math.max(0,(20*Math.log10(Math.max(1e-4,amplitude))-floor)/(ceiling-floor)));
}
function Plot({slices,name,view,nyquist}:{slices:Slice[],name:string,view:View,nyquist:number}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const ctx=ref.current?.getContext('2d');
  if(!ctx)return;
  const w=480,h=170;
  ctx.fillStyle='#151d31';ctx.fillRect(0,0,w,h);
  const bins=slices[0].bins.length;
  slices.forEach(({bins:data},i)=>{
   if(view==='Spectrogram'){
    const dx=w/slices.length,dy=h/bins;
    data.forEach((v,k)=>{
     const z=level(v);
     ctx.fillStyle='hsl('+(257-215*z)+' 86% '+(8+58*z)+'%)';
     ctx.fillRect(i*dx,h-(k+1)*dy,Math.ceil(dx),Math.ceil(dy));
    });
   }else{
    const depth=i/Math.max(1,slices.length-1);
    ctx.beginPath();
    const left=55*(1-depth),base=72+95*depth;
    ctx.moveTo(left,base);
    data.forEach((v,k)=>ctx.lineTo(left+k*(w-58)/(bins-1),base-70*level(v)));
    ctx.lineTo(left+w-58,base);ctx.closePath();
    ctx.fillStyle='#16253a';ctx.fill();ctx.strokeStyle='hsl('+(265-90*depth)+' 82% 70%)';ctx.stroke();
   }
  });
 },[slices,view]);
 return <figure style={{margin:0}}><figcaption>{name} · {view==='Spectrogram'?'Frequency ↑':'Frequency →'} 0–{nyquist.toFixed(1)} Hz</figcaption><canvas ref={ref} width={480} height={170} style={{width:'100%',display:'block'}} aria-label={name+' '+view}/></figure>
}
export function XYZHistory({rows}:{rows:number[][]}){
 const [open,setOpen]=useState(false),[size,setSize]=useState(64),[view,setView]=useState<View>('Spectrogram');
 const history=useMemo(()=>{
  if(!open||rows.length<2)return null;
  const last=rows.length-1,dt=rows[last][1]-rows[last-1][1];
  if(dt<=0)return null;
  let start=last;
  while(start>0&&!rows[start][5]&&Math.abs(rows[start][1]-rows[start-1][1]-dt)<=dt*.1)start--;
  const hop=size/4,channels=[2,3,4,...rows[last].slice(6).map((_,i)=>6+i)];
  const slices:Slice[][]=channels.map(()=>[]);
  let nyquist=0;
  for(let end=start+size-1;end<=last;end++){
   if((rows[end][0]+1)%hop!==0)continue;
   const frame=rows.slice(end-size+1,end+1);
   nyquist=5e5*(size-1)/(frame[size-1][1]-frame[0][1]);
   channels.forEach((c,i)=>slices[i].push({time:(frame[0][1]+frame[size-1][1])/2e6,bins:spectrum(frame.map(r=>r[c]))}));
  }
  return slices[0].length?{slices,nyquist}:null;
 },[rows,size,open]);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Spectrogram and waterfall</summary>
 <label>View <select value={view} onChange={e=>setView(e.target.value as View)}><option>Spectrogram</option><option>Waterfall</option></select></label>
 <label> Hann window <select value={size} onChange={e=>setSize(Number(e.target.value))}>{[32,64,128,256].map(n=><option key={n}>{n}</option>)}</select> samples</label>
 {history?<><p>{history.slices[0].length} windows · {history.slices[0][0].time.toFixed(3)}–{history.slices[0][history.slices[0].length-1].time.toFixed(3)} s · {view==='Spectrogram'?'Time increases to the right':'Newest trace in front'} · −80 to +20 dB re 1 input unit</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:12}}>{history.slices.map((s,i)=><Plot key={i} slices={s} nyquist={history.nyquist} view={view} name={i<3?'XYZ'[i]:'B'+(i-2)}/>)}</div></>:<p>Waiting for a contiguous window at a stable sample rate.</p>}</details>
}
