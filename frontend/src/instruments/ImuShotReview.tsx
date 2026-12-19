import {ImuShotPair} from './ImuShotPair';
import {useEffect,useState} from 'react';
import {Instrument} from '../workspaces/engineering/Instrument';

type Result = {
 time_ms:number[], values:number[], crossing:number, frequency?:number[], amplitude?:number[],
 peak?:number|null, rate?:number, fundamental?:number, amplitudes?:number[], thd?:number|null, notice?:string
};

export function ImuShotReview({take,triggerAxis,crossing,last}:{take:string,triggerAxis:string,crossing:number,last:number}){
 const [axis,setAxis]=useState(triggerAxis),[a,setA]=useState(crossing),[b,setB]=useState(last);
 const [entry,setEntry]=useState(''),[hz,setHz]=useState('');
 const [response,setResponse]=useState<{url:string,data?:Result,error?:string}>();
 const url='/api/xyz/devices/'+take+'/shot-analysis?axis='+axis+(hz?'&fundamental='+encodeURIComponent(hz):'');
 useEffect(()=>{
  const controller=new AbortController();
  fetch(url,{signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error('Unable to read the saved IMU shot.');
   const data:Result=await r.json();
   if(!controller.signal.aborted)setResponse({url,data});
  }).catch(e=>{if(!controller.signal.aborted)setResponse({url,error:String(e)})});
  return ()=>controller.abort();
 },[url]);
 const current=response?.url===url?response:undefined,data=current?.data;
 const unit=axis.startsWith('a')?'m/s²':'rad/s';
 const x=data?.time_ms??[],y=data?.values??[];
 const low=Math.min(...y),span=Math.max(...y)-low||1;
 return <section className="card"><div className="cardhead"><h3>IMU shot measurements</h3></div><div className="computeBody">
 <label>Measurement axis <select value={axis} onChange={e=>setAxis(e.target.value)}>{['ax','ay','az','gx','gy','gz'].map(v=><option key={v}>{v}</option>)}</select></label>
 {data?<><Instrument data={{title:'IMU triggered waveform',xlabel:'Time from trigger (ms)',ylabel:axis+' ('+unit+')',log:false,series:[
  {name:axis,x,y,mode:y.length===1?'dots':'line'},
  ...[a,b].map((n,i)=>({name:'Cursor '+(i?'B':'A'),x:[x[n],x[n]],y:[low,low+span*(i?.55:.75)],mode:'line'})),
  {name:'Trigger · 0 ms',x:[0,0],y:[low,low+span],mode:'line'},
  {name:'Crossing sample',x:[0],y:[y[data.crossing]],mode:'dots'}
 ]}}/>
 <div className="shotTimeline">
 <span>{x[0].toFixed(1)} ms</span>
 <div><svg viewBox="0 0 1000 50" preserveAspectRatio="none" aria-hidden="true">
 <polyline fill="none" stroke="currentColor" strokeWidth="1.4" vectorEffect="non-scaling-stroke" points={y.map((v,i)=>[1000*i/(last||1),46-42*(v-low)/span].join(',')).join(' ')}/>
 </svg><input aria-label="Scrub IMU cursor B" type="range" min={0} max={last} value={b} onChange={e=>setB(+e.target.value)}/></div>
 <span>{x[last].toFixed(1)} ms</span></div>
 <div className="libraryFields">{[a,b].map((n,i)=><label key={i}>IMU cursor {i?'B':'A'} sample
  <input type="number" min="0" max={last} value={n} onChange={e=>{const v=e.target.valueAsNumber;if(Number.isInteger(v)&&v>=0&&v<=last)(i?setB:setA)(v)}}/>
  <small>{x[n].toFixed(3)} ms · {y[n].toPrecision(6)} {unit}</small></label>)}</div>
 <output aria-label="IMU cursor difference">Δt {(x[b]-x[a]).toFixed(3)} ms · Δ {axis} {(y[b]-y[a]).toPrecision(6)} {unit}</output>
 {data.frequency&&data.amplitude&&<><Instrument data={{title:axis+' FFT',xlabel:'Frequency (Hz)',ylabel:'Peak amplitude ('+unit+')',log:false,series:[{name:'Hann · mean removed',x:data.frequency,y:data.amplitude,mode:'line'}]}}/>
 <p>FFT peak {data.peak==null?'unavailable':data.peak.toFixed(3)+' Hz'} · {y.length} samples · {data.rate?.toFixed(3)} Hz measured rate</p></>}
 </>:<p>{current?.error??'Loading shot…'}</p>}
 <form className="palette" onSubmit={e=>{e.preventDefault();setHz(entry)}}><label>IMU fundamental (Hz)<input type="number" step="any" value={entry} placeholder="Auto · FFT peak" onChange={e=>setEntry(e.target.value)}/></label>
 <button disabled={entry!==''&&!(Number(entry)>0)}>Analyze IMU harmonics</button></form>
 {data?.amplitudes&&<><p>Fundamental {data.fundamental?.toFixed(3)} Hz · THD {data.thd==null?'unavailable':data.thd.toFixed(3)+'%'}</p>
 <table aria-label="IMU harmonic amplitudes"><thead><tr><th>Order</th><th>Frequency (Hz)</th><th>Peak amplitude ({unit})</th></tr></thead><tbody>
 {data.amplitudes.map((v,i)=><tr key={i}><td>{i+1}</td><td>{((i+1)*data.fundamental!).toFixed(3)}</td><td>{v.toPrecision(6)}</td></tr>)}</tbody></table></>}
 {data?.notice&&<p>{data.notice}</p>}<ImuShotPair take={take}/></div></section>
}
