import {XYZNyquist} from './XYZNyquist';
import {XYZPoleZero} from './XYZPoleZero';
import {XYZResponses} from './XYZResponses';
import {useEffect,useState} from 'react';
import {XYZTransfer} from './XYZTransfer';
import {Chart} from '../plots/Chart';

const axes=['ax','ay','az','gx','gy','gz'];
const unit=(axis:string)=>axis.startsWith('a')?'m/s²':'rad/s';
type Spectrum={transfer:(number|null)[][],frequency:number[],magnitude:number[],coherence:(number|null)[],phase:(number|null)[],window:number,windows:number,rate:number};

export function ImuShotPair({take}:{take:string}){
 const [open,setOpen]=useState(false),[reference,setReference]=useState('ax'),[response,setResponse]=useState('ay');
 const [windowSize,setWindow]=useState('0'),[selected,setSelected]=useState<number|null>(null);
 const [result,setResult]=useState<{url:string,spectrum?:Spectrum,notice?:string}>();
 const url='/api/xyz/devices/'+take+'/shot-pair?'+new URLSearchParams({reference,response,window:windowSize});
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  fetch(url,{signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error('Unable to read the selected shot.');
   const data=await r.json();
   if(!controller.signal.aborted)setResult(data.notice?{url,notice:data.notice}:{url,spectrum:data});
  }).catch(e=>{if(!controller.signal.aborted)setResult({url,notice:String(e)})});
  return ()=>controller.abort();
 },[url,open]);
 const current=result?.url===url?result:undefined,s=current?.spectrum;
 const bins=s?.transfer.map(row=>row.map(v=>v??NaN))??[];
 const peak=s?s.magnitude.reduce((best,v,i,all)=>v>all[best]?i:best,0):0;
 const bin=s&&selected!==null&&selected<s.frequency.length?selected:peak;
 const units='('+unit(reference)+')·('+unit(response)+')/Hz';
 const options=axes.map(a=><option key={a}>{a}</option>);
 return <details className="card computeBody" onToggle={e=>setOpen(e.currentTarget.open)}>
 <summary>IMU cross-spectrum, coherence and phase</summary>
 <div className="libraryFields">
 <label>Reference axis<select aria-label="Reference axis" value={reference} onChange={e=>{if(e.target.value===response)setResponse(reference);setReference(e.target.value);setSelected(null)}}>{options}</select></label>
 <label>Response axis<select aria-label="Response axis" value={response} onChange={e=>{if(e.target.value===reference)setReference(response);setResponse(e.target.value);setSelected(null)}}>{options}</select></label>
 <label>Pair window (samples)<select aria-label="Pair window (samples)" value={windowSize} onChange={e=>{setWindow(e.target.value);setSelected(null)}}><option value="0">Auto</option>{[8,16,32,64,128,256,512,1024].map(w=><option key={w}>{w}</option>)}</select></label></div>
 {s?<><p>{s.windows} Hann windows of {s.window} samples · 50% overlap · Positive phase means {response} leads {reference}.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,250px),1fr))',gap:12}}>
 {[{label:'Cross-spectrum '+units,values:s.magnitude,low:0,high:Math.max(1e-15,...s.magnitude)*1.05,color:'#38dae0'},
 {label:'Magnitude-squared coherence',values:s.coherence,low:0,high:1,color:'#c39aff'},
 {label:'Relative phase (°)',values:s.phase,low:-180,high:180,color:'#ffba61'}].map(p=><div key={p.label}><small>{p.label}</small>
 <Chart small traces={[{data:p.values.map(v=>v??NaN),color:p.color}]} xMax={s.rate/2} yMin={p.low} yMax={p.high} xLabel="Frequency (Hz)" yLabel={p.label}/></div>)}</div>
 <label>Inspect frequency (Hz)<select aria-label="Inspect frequency (Hz)" value={bin} onChange={e=>setSelected(+e.target.value)}>{s.frequency.map((v,i)=><option key={i} value={i}>{Number(v.toPrecision(7))}</option>)}</select></label>
 <output aria-label="IMU pair measurement">Cross-spectrum {s.magnitude[bin].toPrecision(6)} {units} · Coherence {s.coherence[bin]?.toFixed(4)??'—'} · Phase {s.phase[bin]==null?'—':s.phase[bin]!.toFixed(2)+'°'}</output>
 <XYZNyquist bins={bins} coherence={s.coherence.map(v=>v??NaN)}/>
 <XYZResponses bins={bins} fs={s.rate}/>
 <XYZTransfer bins={bins} measurement={{index:bin,units:'('+unit(response)+')/('+unit(reference)+')'}}/>
 </>:<p>{current?.notice??'Loading pair spectrum…'}</p>}<XYZPoleZero rows={[]} a={1} b={2} shotUrl={'/api/xyz/devices/'+take+'/model-input?'+new URLSearchParams({reference,response})}/></details>
}
