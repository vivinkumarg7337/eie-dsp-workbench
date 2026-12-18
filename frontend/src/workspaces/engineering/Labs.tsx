import {LiveVoice} from './LiveVoice';
import {memo,useEffect,useRef,useState} from 'react';
import {Activity,AudioWaveform,Box,FlaskConical,Play,Radio,Settings2,TrendingUp} from 'lucide-react';
import {Equation} from '../../components/Equation';
import {Attitude,Pose} from './Attitude';
import {AudioInput,Clip} from './AudioInput';
import {Heat,Instrument,Plot,Spectrogram} from './Instrument';
export const labNames={imu:'Sensor fusion',control:'Control systems',comms:'Communications',audio:'Audio DSP',vibration:'Motor vibration',math:'Mathematics',filters:'Filter comparison'};
export type Lab=keyof typeof labNames;
const icons={imu:Box,control:TrendingUp,comms:Radio,audio:AudioWaveform,vibration:Activity,math:FlaskConical,filters:Activity};
type Values=Record<string,number|string|boolean>;
type Field={title:string,type:string,default:number|string|boolean,minimum?:number,maximum?:number,enum?:string[]};
type Output={plots:Plot[],metrics:{name:string,value:number|string,unit:string}[],note:string,model?:string,wav?:string,heat?:Heat,pose?:Pose};
type Take={id:string,started:string,samples:number,source:string};
function format(n:number|string){if(typeof n==='string')return n;return Number(n.toPrecision(5)).toLocaleString(undefined,{maximumFractionDigits:7})}
function Panel({lab,fields,example}:{lab:Lab,fields:Record<string,Field>,example:Values}){
 const initial=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.default]));
 const [params,setParams]=useState<Values>({...initial,...example}),[result,setResult]=useState<Output|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
 const [takes,setTakes]=useState<Take[]>([]),[take,setTake]=useState(''),[clip,setClip]=useState<Clip|null>(null);
 const [imuFile,setImuFile]=useState<File|null>(null);
 const ctl=useRef<AbortController|null>(null);
 async function analyze(){
  ctl.current?.abort();const token=new AbortController();ctl.current=token;
  setBusy(true);setError('');
  let url='/api/labs/'+lab,body:BodyInit=JSON.stringify(params),type='application/json';
  if(lab==='imu'&&imuFile){url+='/csv?correction='+params.correction+'&calibrate='+params.calibrate;body=imuFile;type='text/csv'}
  if(lab==='vibration'&&take)url+='/take/'+take;
  if(lab==='audio'&&clip){
   const query=new URLSearchParams({fs:String(clip.fs)});Object.entries(params).forEach(([k,v])=>query.set(k,String(v)));
   url+='/clip?'+query;body=new Blob([new Float32Array(clip.samples).buffer]);type='application/octet-stream'
  }
  try{
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':type},body,signal:token.signal});
   if(!r.ok){const data=await r.json();throw Error(typeof data.detail==='string'?data.detail:'Invalid experiment parameters')}
   const data=await r.json();if(!token.signal.aborted){setResult(data);setDirty(false)}
  }catch(e){if(!token.signal.aborted)setError(String(e))}finally{if(!token.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{void analyze();if(lab==='vibration'){fetch('/api/recordings').then(r=>r.json()).then(setTakes).catch(()=>setError('Could not load recordings.'))}return()=>ctl.current?.abort()},[]);
 return <div className="labWorkspace"><div className="labOutput">
 {lab==='audio'&&<LiveVoice/>}
 {result&&<>{lab==='math'&&<Equation name={String(params.operation)}/>}<div className="labMetrics">{result.metrics.map(m=><div key={m.name}><small>{m.name}</small><b>{format(m.value)} <em>{m.unit}</em></b></div>)}</div>
 {result.wav&&<div className="labPlayback"><audio controls aria-label="Processed audio" src={'data:audio/wav;base64,'+result.wav}/><a download="workbench-audio.wav" href={'data:audio/wav;base64,'+result.wav}>Download WAV</a></div>}
 <div className="labPlots">{result.pose&&<Attitude pose={result.pose}/>} {result.plots.map(p=><Instrument key={p.title} data={p}/>)}{result.heat&&<Spectrogram heat={result.heat}/>}</div>
 {result.model&&<details className="card labModel"><summary>Model details</summary><pre>{result.model}</pre></details>}<p className="labNote">{result.note}</p></>}
 {!result&&<p className="labNote">{busy?'Computing experiment…':'No result available.'}</p>}</div>
 <section className="card inspector"><div className="cardhead"><span className="iconbox"><Settings2 size={16}/></span><h3>Experiment settings</h3></div><form className="insbody" onSubmit={e=>{e.preventDefault();void analyze()}}><fieldset disabled={busy}>
 {lab==='imu'&&<div className="labInputs"><label>Six-axis CSV<input type="file" accept=".csv,text/csv" onChange={e=>{setImuFile(e.target.files?.[0]||null);setDirty(true)}}/></label><small>time_s, ax_g, ay_g, az_g, gx_dps, gy_dps, gz_dps</small>{imuFile&&<button type="button" onClick={()=>{setImuFile(null);setDirty(true)}}>Use demo</button>}</div>}
 {lab==='audio'&&<AudioInput onClip={v=>{setClip(v);setDirty(true)}}/>}
 {lab==='vibration'&&<label>Signal source<select value={take} onChange={e=>{setTake(e.target.value);setDirty(true)}}><option value="">Simulated rotor</option>{takes.map(r=><option value={r.id} key={r.id}>{r.source} · {new Date(r.started).toLocaleString()} · {r.samples}</option>)}</select></label>}
 {Object.entries(fields).filter(([k])=>(!take||!['impacts','sweep'].includes(k))&&(!imuFile||!['amplitude','bias'].includes(k))).map(([k,f])=>{
  const change=(v:number|string|boolean)=>{setParams({...params,[k]:v});setDirty(true)};
  if(f.enum)return <label key={k}>{f.title}<select value={String(params[k])} onChange={e=>change(e.target.value)}>{f.enum.map(o=><option key={o}>{o}</option>)}</select></label>;
  if(f.type==='boolean')return <label key={k} className="check"><input type="checkbox" checked={Boolean(params[k])} onChange={e=>change(e.target.checked)}/>{f.title}</label>;
  return <label key={k}>{f.title}<input className="labNumber" type="number" required min={f.minimum} max={f.maximum} step={f.type==='integer'?1:'any'} value={String(params[k])} onChange={e=>change(e.target.value===''?'':Number(e.target.value))}/></label>})}
 <button className="apply" type="submit"><Play size={14}/>{busy?'Computing…':'Run experiment'}</button></fieldset>
 {dirty&&<small>Run to apply changes.</small>}{error&&<p role="alert">{error}</p>}</form></section></div>
}
export const Labs=memo(function Labs({lab,select,example}:{lab:Lab,select:(lab:Lab)=>void,example:Values}){
 const [schemas,setSchemas]=useState<Record<Lab,Record<string,Field>>|null>(null),[error,setError]=useState('');
 useEffect(()=>{fetch('/api/labs').then(r=>{if(!r.ok)throw Error('Lab catalogue unavailable');return r.json()}).then(setSchemas).catch(e=>setError(String(e)))},[]);
 return <><div className="labTabs" aria-label="Engineering laboratories">{(Object.keys(labNames) as Lab[]).map(k=>{const I=icons[k];return <button key={k} aria-pressed={k===lab} onClick={()=>select(k)}><I size={15}/>{labNames[k]}</button>})}</div>{schemas&&<Panel key={lab} lab={lab} fields={schemas[lab]} example={example}/>} {error&&<p role="alert">{error}</p>}</>
});
