import {useEffect,useRef,useState} from 'react';
import {Chart} from '../plots/Chart';

type Channel={wave:string,frequency:number,amplitude:number,phase:number};
const channel=(i:number):Channel=>({wave:'sine',frequency:10+5*i,amplitude:1,phase:0});
const kinds=['sine','cosine','square','triangle','sawtooth','chirp','white','pink','brown'];
export function Waveforms(){
 const [source,setSource]=useState('generated'),[channels,setChannels]=useState([channel(0),channel(1),channel(2)]);
 const [rate,setRate]=useState(1000),[block,setBlock]=useState(128),[seed,setSeed]=useState(42),[noise,setNoise]=useState(.35);
 const [method,setMethod]=useState('NLMS'),[taps,setTaps]=useState(4),[step,setStep]=useState(.12),[forgetting,setForgetting]=useState(.995);
 const [file,setFile]=useState<File|null>(null),[reference,setReference]=useState<File|null>(null);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('Idle'),[error,setError]=useState('');
 const [names,setNames]=useState<string[]>([]),[actualRate,setActualRate]=useState(0),[view,select]=useState(0);
 const [rows,setRows]=useState<number[][]>([]),[count,setCount]=useState(0);
 const socket=useRef<WebSocket|null>(null),timer=useRef(0);
 function close(){
  clearTimeout(timer.current);const ws=socket.current;socket.current=null;ws?.close();
 }
 useEffect(()=>()=>close(),[]);
 function edit(i:number,patch:Partial<Channel>){setChannels(old=>old.map((v,j)=>j===i?{...v,...patch}:v))}
 function start(){
  close();setBusy(true);setError('');setStatus('Opening');setRows([]);setNames([]);select(0);setCount(0);
  const ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/api/waveforms/stream');
  socket.current=ws;ws.binaryType='arraybuffer';
  let width=0,hz=0,due=0,completed=false;
  function fail(message:string){close();setBusy(false);setStatus('Stopped');setError(message)}
  ws.onopen=()=>{
   if(socket.current!==ws)return;
   ws.send(JSON.stringify({source,channels,rate,block,seed,interference:noise,method,taps,step,forgetting,reference_file:!!reference}));
   if(source==='file'&&file){ws.send(file);if(reference)ws.send(reference)}
  };
  ws.onmessage=e=>{
   if(socket.current!==ws)return;
   if(typeof e.data==='string'){
    const info=JSON.parse(e.data);
    if(info.error){fail(info.error);return}
    if(info.done){completed=true;setStatus('Complete');setBusy(false);return}
    width=info.names.length*3;hz=info.rate;setNames(info.names);setActualRate(hz);setStatus('Streaming');
    due=performance.now();ws.send('next');return;
   }
   const data=new Float64Array(e.data),batch:number[][]=[];
   for(let i=0;i<data.length;i+=width)batch.push(Array.from(data.subarray(i,i+width)));
   setCount(x=>x+batch.length);setRows(old=>old.concat(batch).slice(-512));
   due=Math.max(due+batch.length*1000/hz,performance.now());
   timer.current=window.setTimeout(()=>{if(ws.readyState===1)ws.send('next')},Math.max(0,due-performance.now()));
  };
  ws.onclose=()=>{if(socket.current===ws){socket.current=null;setBusy(false);if(!completed){setStatus('Disconnected');setError('Waveform stream closed. Start again to reset the source and filter.')}}};
 }
 const raw=rows.map(row=>row[3*view]),output=rows.map(row=>row[3*view+2]);
 const limit=Math.max(.01,...raw.map(Math.abs),...output.map(Math.abs))*1.05;
 return <section className="panel"><h2>Multichannel waveforms</h2><fieldset disabled={busy}>
 <label>Waveform source <select value={source} onChange={e=>setSource(e.target.value)}><option value="generated">Generator</option><option value="file">Waveform file</option></select></label>
 {source==='generated'?<><table><thead><tr>{['Channel','Waveform','Frequency (Hz)','Amplitude','Phase (°)'].map(s=><th key={s}>{s}</th>)}</tr></thead>
 <tbody>{channels.map((c,i)=><tr key={i}><th>Ch {i+1}</th><td><select aria-label={'Waveform '+(i+1)} value={c.wave} onChange={e=>edit(i,{wave:e.target.value})}>{kinds.map(k=><option key={k}>{k}</option>)}</select></td>
 {(['frequency','amplitude','phase'] as const).map(k=><td key={k}><input aria-label={k+' '+(i+1)} type="number" step="any" value={c[k]} onChange={e=>edit(i,{[k]:+e.target.value})}/></td>)}</tr>)}</tbody></table>
 <button disabled={channels.length>=16} onClick={()=>setChannels([...channels,channel(channels.length)])}>Add channel</button>
 <button disabled={channels.length<=1} onClick={()=>setChannels(channels.slice(0,-1))}>Remove last channel</button>
 <label>Generator seed <input type="number" min={0} value={seed} onChange={e=>setSeed(+e.target.value)}/></label>
 <label>Reference interference gain <input type="number" min={0} max={2} step=".05" value={noise} onChange={e=>setNoise(+e.target.value)}/></label></>:
 <><label>Primary waveform file <input type="file" accept=".wav,.csv" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
 <label>Reference waveform file (optional) <input type="file" accept=".wav,.csv" onChange={e=>setReference(e.target.files?.[0]??null)}/></label>
 <small>WAV uses its native rate. CSV needs a header and one sample column per channel. Without a reference file the filter predicts from the previous sample of each channel.</small></>}
 <label>{source==='file'?'CSV sample rate':'Generator sample rate'} (Hz) <input type="number" min={1} max={192000} value={rate} onChange={e=>setRate(+e.target.value)}/></label>
 <label>Block length <input type="number" min={1} max={2048} value={block} onChange={e=>setBlock(+e.target.value)}/></label>
 <label>Adaptive filter <select value={method} onChange={e=>{setMethod(e.target.value);setStep(e.target.value==='LMS'?.015:.12)}}>{['Bypass','LMS','NLMS','RLS'].map(k=><option key={k}>{k}</option>)}</select></label>
 {method!=='Bypass'&&<label>Filter taps <input type="number" min={1} max={32} value={taps} onChange={e=>setTaps(+e.target.value)}/></label>}
 {['LMS','NLMS'].includes(method)&&<label>Adaptation step <input type="number" min=".0001" step="any" value={step} onChange={e=>setStep(+e.target.value)}/></label>}
 {method==='RLS'&&<label>Forgetting factor <input type="number" min=".9" max={1} step=".001" value={forgetting} onChange={e=>setForgetting(+e.target.value)}/></label>}</fieldset>
 <button disabled={busy||(source==='file'&&!file)} onClick={start}>Start waveform stream</button>
 <button disabled={!busy} onClick={()=>{close();setBusy(false);setStatus('Stopped')}}>Stop waveform stream</button>
 <p role="status">{status} · {count} samples per channel{names.length>0&&` · ${names.length} channels · ${actualRate} Hz`}</p>{error&&<p role="alert">{error}</p>}
 {names.length>0&&<section className="card"><div className="cardhead"><h3>Channel scope</h3><label>Displayed channel <select value={view} onChange={e=>select(+e.target.value)}>{names.map((name,i)=><option key={i} value={i}>{name}</option>)}</select></label></div>
 <div className="legend"><span>Raw input</span><span>Adaptive residual</span></div><div style={{height:230}}><Chart traces={[{data:raw,color:'#ffbc69'},{data:output,color:'#42e5df'}]} xMax={Math.max(1,rows.length-1)/actualRate} yMin={-limit} yMax={limit} xLabel="Window time (s)" yLabel="Amplitude"/></div></section>}</section>
}
