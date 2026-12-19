import {useEffect,useRef,useState} from 'react';
import {Chart} from '../plots/Chart';

export function ImageLab({snapshot}:{snapshot?:ArrayBuffer}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [pixels,setPixels]=useState<ArrayBuffer>(),[mode,setMode]=useState('Gaussian');
 const [url,setUrl]=useState(''),[error,setError]=useState('');
 useEffect(()=>{if(snapshot)setPixels(snapshot)},[snapshot]);
 useEffect(()=>{
  if(!pixels)return;
  const ctx=canvas.current!.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels),320,240),0,0);
  const controller=new AbortController();
  let objectUrl='';
  setUrl('');setError('');
  fetch('/api/opencv/image?mode='+mode,{method:'POST',body:pixels,headers:{'Content-Type':'application/octet-stream'},signal:controller.signal})
   .then(res=>{if(!res.ok)throw Error('Image processing failed');return res.blob()})
   .then(blob=>{if(!controller.signal.aborted){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}})
   .catch(e=>{if(!controller.signal.aborted)setError(String(e))});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[pixels,mode]);
 async function load(file:File){
  try{
   const image=await createImageBitmap(file);
   const ctx=canvas.current!.getContext('2d')!;
   const scale=Math.min(320/image.width,240/image.height),w=image.width*scale,h=image.height*scale;
   ctx.clearRect(0,0,320,240);ctx.drawImage(image,(320-w)/2,(240-h)/2,w,h);image.close();
   setPixels(ctx.getImageData(0,0,320,240).data.buffer as ArrayBuffer);
  }catch{setError('Choose a valid image')}
 }
 return <section className="card insbody"><h3>OpenCV · camera and images</h3>
 <div className="palette"><label>Image file <input type="file" accept="image/*" onChange={e=>{const file=e.target.files?.[0];if(file)void load(file)}}/></label>
 <label>Image filter <select value={mode} onChange={e=>setMode(e.target.value)}>{['Gaussian','Median','Edges','Grayscale'].map(m=><option key={m}>{m}</option>)}</select></label></div>
 <div className="palette"><canvas hidden={!pixels} ref={canvas} width={320} height={240} style={{maxWidth:'100%'}}/>
 {url&&<><img style={{maxWidth:'100%'}} alt="OpenCV output" src={url}/><a href={url} download={'opencv-'+mode+'.png'}>Download PNG</a></>}</div>
 {error&&<p role="alert">{error}</p>}</section>
}

export function SignalLab({take,channels,units}:{take:string,channels:string[],units:string[]}){
 const [index,select]=useState(0),[width,setWidth]=useState(5),[mode,setMode]=useState('Gaussian');
 const [rows,setRows]=useState<number[][]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function run(){
  setBusy(true);setMessage('');
  try{
   const res=await fetch('/api/opencv/signal/'+take+'?'+new URLSearchParams({mode,channel:String(index),width:String(width)}));
   const data=await res.json();
   if(!res.ok)throw Error(data.detail);
   setRows(data);
  }catch(e){setMessage(String(e))}finally{setBusy(false)}
 }
 function download(){
  const a=document.createElement('a');
  const unit=encodeURIComponent(units[index]);
  const csv=['device_time_us,raw,processed,missing_before',...rows.map(row=>row.join(','))].join('\n');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=take+'-'+channels[index]+'-'+unit+'-'+mode+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 const view=rows.slice(-1024);
 const limit=Math.max(.01,...view.flatMap(row=>[Math.abs(row[1]),Math.abs(row[2])]))*1.1;
 return <details><summary>OpenCV · sensor smoothing</summary>
 <fieldset disabled={busy} onChange={()=>{setRows([]);setMessage('')}}>
 <label>Sensor channel <select value={index} onChange={e=>select(+e.target.value)}>{channels.map((c,i)=><option key={i} value={i}>{c} ({units[i]})</option>)}</select></label>
 <label>Sensor filter <select value={mode} onChange={e=>setMode(e.target.value)}><option>Gaussian</option><option>Moving average</option></select></label>
 <label>Window samples <select value={width} onChange={e=>setWidth(+e.target.value)}>{[3,5,9,15,31].map(n=><option key={n}>{n}</option>)}</select></label>
 <button onClick={run}>Smooth recording</button></fieldset>
 {message&&<p role="alert">{message}</p>}
 {!!rows.length&&<><p>{rows.length} samples · last {view.length} shown · gold input · cyan output</p>
 <div style={{height:220}}><Chart traces={[{data:view.map(r=>r[1]),color:'#efb757'},{data:view.map(r=>r[2]),color:'#50e1db'}]} times={view.map(r=>r[0])} xMax={(view.at(-1)![0]-view[0][0])/1e6||1} yMin={-limit} yMax={limit} xLabel="Time (s)" yLabel={units[index]}/></div>
 <button onClick={download}>Export smoothed CSV</button></>}</details>
}
