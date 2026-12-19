import {useEffect,useState} from 'react';
import {Instrument} from '../workspaces/engineering/Instrument';

type Spec={edge:string,level:number,pre:number,post:number};
type Shot={spec:Spec,rows:number[][],fs:number};
type Harmonics={amplitudes:number[],thd:number|null};

export function SingleShot({ready,state,id,command}:{ready:boolean,state:string,id?:string,command:(action:string,fields?:Record<string,unknown>)=>void}){
 const [spec,set]=useState<Spec>({edge:'rising',level:0,pre:128,post:383});
 const armed=state==='Armed'||state==='Collecting';
 const valid=[spec.pre,spec.post].every(n=>Number.isInteger(n)&&n>=0&&n<=4096)&&Number.isFinite(spec.level);
 return <section className="card"><div className="cardhead"><h3>Single-shot trigger</h3><small className="end">{state}</small></div><div className="computeBody">
 <fieldset className="libraryFields" disabled={armed}><label>Raw edge<select value={spec.edge} onChange={e=>set({...spec,edge:e.target.value})}><option value="rising">Rising</option><option value="falling">Falling</option></select></label>
 {(['level','pre','post'] as const).map((k,i)=><label key={k}>{['Trigger level','Pre-trigger samples','Post-trigger samples'][i]}<input type="number" value={Number.isFinite(spec[k])?spec[k]:''} step={k==='level'?'any':1} onChange={e=>set({...spec,[k]:e.target.valueAsNumber})}/></label>)}</fieldset>
 <button disabled={!ready||(!armed&&!valid)} onClick={()=>command(armed?'cancel_trigger':'arm_trigger',armed?{}:{trigger:spec})}>{armed?'Cancel trigger':'Arm single shot'}</button>
 {id&&<ShotReview key={id} id={id}/>}</div></section>
}

export function ShotReview({id}:{id:string}){
 const [shot,setShot]=useState<Shot|null>(null),[a,A]=useState(0),[b,B]=useState(0);
 const [channel,select]=useState<'raw'|'output'>('raw'),[hz,F]=useState(50);
 const [result,setResult]=useState<Harmonics|null>(null),[error,E]=useState('');
 useEffect(()=>{
  const c=new AbortController();
  fetch('/api/recordings/'+id+'/shot',{signal:c.signal}).then(async r=>{if(!r.ok)throw Error('Cannot open capture');const s:Shot|null=await r.json();setShot(s);if(s){A(s.spec.pre);B(s.rows.length-1)}}).catch(e=>{if(!c.signal.aborted)E(String(e))});
  return ()=>c.abort()
 },[id]);
 const [analysis,analyze]=useState(0);
 useEffect(()=>{
  setResult(null);E('');if(!analysis||!shot||!(hz>0))return;
  const c=new AbortController();
  fetch('/api/recordings/'+id+'/shot/harmonics?fundamental='+hz+'&channel='+channel,{signal:c.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(typeof data.detail==='string'?data.detail:'Invalid frequency');if(!c.signal.aborted)setResult(data)}).catch(e=>{if(!c.signal.aborted)E(String(e))});
  return ()=>c.abort()
 },[id,analysis,hz,channel,shot]);
 if(!shot)return error?<p role="alert">{error}</p>:null;
 const {rows,spec}=shot,j=channel==='raw'?2:3,origin=rows[spec.pre][1];
 const x=rows.map(row=>(row[1]-origin)*1000),y=rows.map(row=>row[j]);
 return <div className="computeBody"><h3>Captured edge</h3><p>{spec.edge} · level {spec.level} · {spec.pre} before + crossing + {spec.post} after · {rows.length} samples</p>
 <label>Measurement channel <select value={channel} onChange={e=>select(e.target.value as typeof channel)}><option>raw</option><option>output</option></select></label>
 <Instrument data={{title:'Triggered waveform',xlabel:'Time from trigger (ms)',ylabel:'Amplitude',log:false,series:[{name:channel,x,y,mode:'line'},...([a,b] as const).map((index,i)=>({name:i?'Cursor B':'Cursor A',x:[x[index],x[index]],y:[Math.min(...y),Math.max(...y)],mode:'line' as const}))]}}/>
 <div className="libraryFields">{([a,b] as const).map((v,i)=><label key={i}>Cursor {i?'B':'A'} sample<input type="number" min={0} max={rows.length-1} value={v} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isInteger(n)&&n>=0&&n<rows.length)(i?B:A)(n)}}/><small>{x[v].toFixed(3)} ms · {y[v].toPrecision(6)}</small></label>)}</div>
 <output aria-label="Cursor difference">Δt {(x[b]-x[a]).toFixed(3)} ms · Δ amplitude {(y[b]-y[a]).toPrecision(6)}</output>
 <div className="palette"><label>Fundamental (Hz) <input type="number" value={Number.isFinite(hz)?hz:''} min="0" step="any" onChange={e=>F(e.target.valueAsNumber)}/></label><button disabled={!(hz>0)} onClick={()=>analyze(v=>v+1)}>Analyze harmonics</button></div>
 {result&&<><strong>THD {result.thd===null?'unavailable':result.thd.toFixed(3)+'%'}</strong><table aria-label="Harmonic amplitudes"><thead><tr><th>Order</th><th>Hz</th><th>Peak amplitude</th></tr></thead><tbody>{result.amplitudes.map((v,i)=><tr key={i}><td>{i+1}</td><td>{(i+1)*hz}</td><td>{v.toPrecision(6)}</td></tr>)}</tbody></table></>}
 {error&&<p role="alert">{error}</p>}</div>
}
