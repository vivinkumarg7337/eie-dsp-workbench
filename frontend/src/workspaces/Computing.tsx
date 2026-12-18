import {MatlabSessionControls} from './MatlabNodes';
import {lazy,Suspense,useEffect,useState} from 'react';
import {CircuitBoard,Code2,Download,Play} from 'lucide-react';
import {Config} from '../stores/model';

const Draft=lazy(()=>import('../code_studio/Draft'));
export type Engine={id:string,name:string,live:boolean,available:boolean,detail:string};
type Row={id:string,version:string,median:number,p95:number,throughput:number,error:number,failure?:string};
type Result={samples:number,seed:number,trials:number,rows:Row[]};
const languages:Record<string,string>={python:'Python',c:'C99',cpp:'C++17',matlab:'MATLAB',octave:'GNU Octave'};

async function post(path:string,data:unknown,signal?:AbortSignal){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
 if(!response.ok){const detail=await response.text();throw Error(detail.slice(0,400))}
 return response;
}
function download(blob:Blob,filename:string){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function Computing({config,engines}:{config:Config,engines:Engine[]}){
 const [selected,setSelected]=useState(engines.filter(e=>e.available).map(e=>e.id));
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function run(){
  setBusy(true);setError('');setResult(null);
  try{const response=await post('/api/benchmark',{settings:config,engines:selected});setResult(await response.json())}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <section className="card"><div className="cardhead"><span className="iconbox"><CircuitBoard size={16}/></span><h3>Engine comparison</h3></div>
 <div className="computeBody"><MatlabSessionControls/><div className="engineGrid">{engines.map(e=><label key={e.id} className={'engineOption '+(selected.includes(e.id)?'picked':'')}>
 <input type="checkbox" checked={selected.includes(e.id)} disabled={!e.available||busy} onChange={ev=>setSelected(ev.target.checked?[...selected,e.id]:selected.filter(k=>k!==e.id))}/>
 <span><b>{e.name}</b><small>{e.detail}</small></span><em>{e.available?(e.live?'Live + batch':'Batch'):'Unavailable'}</em></label>)}</div>
 <div className="benchAction"><p>Compare the applied pipeline on {config.fft} identical simulated samples, seed {config.seed}. Error is measured against SciPy.</p>
 <button disabled={busy||!selected.length} onClick={run}><Play size={14}/>{busy?'Measuring…':'Run benchmark'}</button></div>
 {result&&<div className="benchResult"><table><caption>{result.trials} timed runs per engine · one warm-up</caption><thead><tr>{['Engine','Median (ms)','P95 (ms)','Samples/s','Max |error|'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{result.rows.map(r=><tr key={r.id}><th>{languages[r.id]}</th>{r.failure?<td colSpan={4} className="error">{r.failure}</td>:<><td>{r.median.toFixed(4)}</td><td>{r.p95.toFixed(4)}</td><td>{Math.round(r.throughput).toLocaleString()}</td><td>{r.error.toExponential(2)}</td></>}</tr>)}</tbody></table></div>}
 {error&&<p role="alert">{error}</p>}</div></section>
}
export function CodeStudio({config}:{config:Config}){
 const [editing,edit]=useState(false),[draft,setDraft]=useState('');
 const [target,select]=useState('python'),[code,setCode]=useState(''),[filename,setFilename]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  const ctl=new AbortController();edit(false);setCode('');setError('');
  post('/api/code/'+target,config,ctl.signal).then(r=>r.json()).then(data=>{if(!ctl.signal.aborted){setCode(data.code);setFilename(data.filename)}}).catch(e=>{if(!ctl.signal.aborted)setError(String(e))});
  return()=>ctl.abort()
 },[config,target]);
 async function exportBundle(){try{const r=await post('/api/export/'+target,config);download(await r.blob(),'eie-'+target+'.zip')}catch(e){setError(String(e))}}
 return <section className="card"><div className="cardhead"><span className="iconbox"><Code2 size={16}/></span><h3>Code studio</h3><small className="end">{filename}</small></div>
 <div className="computeBody"><div className="codeActions"><label>Target <select aria-label="Export language" value={target} onChange={e=>select(e.target.value)}>{Object.entries(languages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <button disabled={!code} onClick={exportBundle}><Download size={14}/>Export bundle</button></div>
 <div className="codeActions"><button disabled={!code} onClick={()=>{if(!editing)setDraft(localStorage.getItem('eie.draft.'+target)??code);edit(!editing)}}>{editing?'View generated source':'Edit local draft'}</button>{editing&&<button onClick={()=>download(new Blob([draft],{type:'text/plain'}),filename)}>Download edited source</button>}</div>{editing?<Suspense fallback={<p>Loading editor…</p>}><Draft initial={draft} language={target==='python'?'python':target==='cpp'||target==='c'?'cpp':'plaintext'} change={v=>{setDraft(v);localStorage.setItem('eie.draft.'+target,v)}}/></Suspense>:<pre className="sourcePreview" tabIndex={0} aria-label="Generated pipeline source">{code}</pre>}
 <small>Includes pipeline source, applied settings, 128 reference samples, and a verification program.</small>{error&&<p role="alert">{error}</p>}</div></section>
}
