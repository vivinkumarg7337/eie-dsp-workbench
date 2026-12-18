import {useState} from 'react';
import {Config,Frame} from '../stores/model';
import {Plot,Instrument} from './engineering/Instrument';
type Result={note:string,plots:Plot[],metrics:{name:string,value:number|string,unit:string}[],model:string};
export function CaptureAnalysis({config,frame}:{config:Config,frame:Frame|null}){
 const [result,setResult]=useState<Result|null>(null),[selected,select]=useState(0),[error,setError]=useState('');
 async function capture(){if(!frame)return;try{const r=await fetch('/api/deployment/instruments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({settings:config,samples:Array.from(frame.raw),output:Array.from(frame.filtered)})});if(!r.ok)throw Error('Cannot analyze window');setResult(await r.json());setError('')}catch(e){setError(String(e))}}
 return <section className="card"><div className="cardhead"><h3>Measurement instruments</h3><button className="end" disabled={!frame} onClick={capture}>Analyze window</button></div>{result&&<div className="computeBody"><label>Instrument <select value={selected} onChange={e=>select(+e.target.value)}>{result.plots.map((p,i)=><option key={p.title} value={i}>{p.title}</option>)}</select></label><Instrument data={result.plots[selected]}/><div className="stats">{result.metrics.map(m=><div key={m.name}><small>{m.name}</small><b>{typeof m.value==='number'?Number(m.value.toPrecision(4)):m.value} <em>{m.unit}</em></b></div>)}</div><p>{result.model}</p><small>{result.note}</small></div>}{error&&<p role="alert">{error}</p>}</section>
}
