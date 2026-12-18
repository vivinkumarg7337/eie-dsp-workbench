import {useEffect,useState} from 'react';

type Session={available:boolean,running:boolean,session_id:string|null,version:string|null};
type Row={axis:string,unit:string,engine:string,scipy_ms:number,scipy_p95:number,ms?:number,p95?:number,max_error?:number,rms_error?:number};
type Result={samples:number,rate:number,resets:number,trials:number,session_id:string|null,failure:string|null,rows:Row[]};
async function api(path:string,method='GET',body?:unknown){
 const r=await fetch('/api/matlab/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=await r.json();if(!r.ok)throw Error(typeof data.detail==='string'?data.detail:'Invalid MATLAB request');return data;
}
export function MatlabSessionControls(){
 const [session,setSession]=useState<Session|null>(null),[error,report]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let mounted=true;api('session').then(v=>{if(mounted)setSession(v)}).catch(e=>{if(mounted)report(String(e))});return()=>{mounted=false}},[]);
 async function change(){setBusy(true);report('');try{setSession(await api('session',session?.running?'DELETE':'POST'))}catch(e){report(String(e))}finally{setBusy(false)}}
 return <div className="benchAction"><b>MATLAB session</b><span>{session?.running?`Running · ${session.version} · ${session.session_id?.slice(0,8)}`:session?.available?'Ready to start':session?'Engine unavailable':'Checking…'}</span>
 <button disabled={busy||!session?.available} onClick={change}>{session?.running?'Close MATLAB session':'Start MATLAB session'}</button>{error&&<p role="alert">{error}</p>}</div>
}
const axes=['ax','ay','az','gx','gy','gz'];
export function MatlabNodes({take}:{take:string}){
 const [engines,setEngines]=useState(axes.map(()=>'matlab')),[cutoff,setCutoff]=useState(5);
 const [result,show]=useState<Result|null>(null),[error,report]=useState(''),[busy,setBusy]=useState(false);
 async function compare(){
  setBusy(true);show(null);report('');
  try{show(await api('device/'+take,'POST',{engines,cutoff}))}catch(e){report(String(e))}finally{setBusy(false)}
 }
 return <details className="card insbody"><summary>Six-axis engine comparison</summary><fieldset disabled={busy}>
 <label>Low-pass cutoff (Hz) <input type="number" min="0.001" step="any" value={cutoff} onChange={e=>{setCutoff(+e.target.value);show(null)}}/></label>
 {axes.map((axis,i)=><label key={axis}>{axis} node engine <select value={engines[i]} onChange={e=>{setEngines(old=>old.map((v,j)=>j===i?e.target.value:v));show(null)}}><option value="matlab">MATLAB</option><option value="scipy">SciPy</option></select></label>)}
 <button disabled={cutoff<=0} onClick={compare}>Compare recording with SciPy</button></fieldset>
 {result&&<><p>{result.samples} samples per axis · {result.rate.toFixed(2)} Hz · {result.resets} gap resets · {result.trials} warm trials</p>
 <table><thead><tr>{['Node','Engine','SciPy median / P95 (ms)','Node median / P95 (ms)','Max |error|','RMS error'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{result.rows.map(r=><tr key={r.axis}><th>{r.axis} ({r.unit})</th><td>{r.engine}</td><td>{r.scipy_ms.toFixed(4)} / {r.scipy_p95.toFixed(4)}</td><td>{r.ms===undefined?'—':r.ms.toFixed(4)+' / '+r.p95?.toFixed(4)}</td><td>{r.max_error?.toExponential(3)??'—'}</td><td>{r.rms_error?.toExponential(3)??'—'}</td></tr>)}</tbody></table>
 {result.failure&&<p role="status">{result.failure}</p>}{result.session_id&&<small>MATLAB session {result.session_id}</small>}</>}
 {error&&<p role="alert">{error}</p>}</details>
}
