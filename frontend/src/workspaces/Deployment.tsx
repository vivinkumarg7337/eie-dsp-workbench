import {useEffect,useMemo,useState} from 'react';
import {CircuitBoard,Download,ScanLine,Play,Layers3,MessageSquare,RefreshCw} from 'lucide-react';
import {Config,Frame} from '../stores/model';
import {Instrument} from './engineering/Instrument';
type Plugin={id:string,name:string,description:string};
type Inventory={plugins:Plugin[],issues:string[],model:string};
type Reading={name:string,value:number,unit:string};
type Inspection={notes:{title:string,reason:string,assumption:string}[]};
type Fixed={fixed:number[],floating:number[],rms_error:number,peak_error:number,stage_clips:number,input_clips:number,pole_radius:number|null,state_bytes:number,coefficient_error:number};
type Snapshot={settings:Config,samples:number[],output:number[]};
async function request(path:string,data?:unknown){
 const r=await fetch('/api/deployment'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 if(!r.ok){const e=await r.json();throw Error(typeof e.detail==='string'?e.detail:'Invalid deployment request')}
 return r;
}
export function Deployment({config,frame}:{config:Config,frame:Frame|null}){
 const [tab,tabTo]=useState('Embedded'),[precision,format]=useState('q15'),[board,setBoard]=useState('esp32');
 const [catalog,setCatalog]=useState<Inventory>({plugins:[],issues:[],model:''}),[plugin,choose]=useState('');
 const [fixed,setFixed]=useState<Fixed|null>(null),[readings,setReadings]=useState<Reading[]>([]),[report,setReport]=useState<Inspection|null>(null);
 const [question,setQuestion]=useState('Which signal or filter setting should I inspect first?'),[answer,setAnswer]=useState('');
 const [snap,setSnap]=useState<Snapshot|null>(null),[stamp,setStamp]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function refresh(){try{const d:Inventory=await(await request('')).json();setCatalog(d);choose(p=>d.plugins.some(x=>x.id===p)?p:d.plugins[0]?.id||'')}catch(e){setError(String(e))}}
 useEffect(()=>{refresh()},[]);
 function capture(){
  if(!frame)return;
  setSnap({settings:config,samples:Array.from(frame.raw),output:Array.from(frame.filtered)});setStamp(frame.time.toFixed(3));
  setFixed(null);setReadings([]);setReport(null);setAnswer('');setError('')
 }
 async function perform(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError(String(e))}finally{setBusy(false)}}
 async function bundle(){
  const r=await request('/embedded/'+board+'/'+precision,config),url=URL.createObjectURL(await r.blob());
  const a=document.createElement('a');a.href=url;a.download='eie-'+board+'-'+precision+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 const plot=useMemo(()=>fixed?{title:'Pipeline output',xlabel:'Sample index',ylabel:'Amplitude',log:false,series:[{name:'Float64',y:fixed.floating},{name:precision.toUpperCase(),y:fixed.fixed}].map(s=>({...s,mode:'line',x:s.y.map((_,i)=>i)}))}:null,[fixed,precision]);
 const metrics=fixed?[['RMS error',fixed.rms_error.toPrecision(4)],['Input clips',fixed.input_clips],['Stage clips',fixed.stage_clips],['Delay state',fixed.state_bytes+' B'],['Max pole radius',fixed.pole_radius?.toPrecision(6)??'—']]:[];
 return <div className="deploy"><div className="labTabs">{['Embedded','Plugins','Assistant'].map((s,i)=>{const Icon=[CircuitBoard,Layers3,MessageSquare][i];return <button key={s} aria-pressed={s===tab} onClick={()=>{tabTo(s);setError('')}}><Icon size={15}/>{s}</button>})}</div>
 <div className="card captureStrip"><button disabled={!frame||busy} onClick={capture}><ScanLine size={15}/>Capture window</button><span>{snap?snap.samples.length+' samples · '+snap.settings.fs+' Hz · stream time '+stamp+' s':'Capture a live or paused window for analysis.'}</span></div>
 {tab==='Embedded'&&<div className="deployGrid"><section className="card"><div className="cardhead"><span className="iconbox"><CircuitBoard size={16}/></span><h3>Fixed-point validation</h3></div><div className="computeBody"><div className="codeActions"><label>Sample format <select disabled={busy} aria-label="Sample format" value={precision} onChange={e=>{format(e.target.value);setFixed(null)}}><option value="q15">Q15 · int16</option><option value="q31">Q31 · int32</option></select></label><button disabled={!snap||busy} onClick={()=>perform(async()=>setFixed(await(await request('/fixed/'+precision,snap)).json()))}><Play size={14}/>Compare</button></div>
 <p>Reprocess the captured raw samples from zero state in float64 and fixed point. Input full scale is −1 to just below +1.</p>
 {fixed&&<><div className="labMetrics">{metrics.map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
 {plot&&<Instrument data={plot}/>}
 {fixed.pole_radius!==null&&fixed.pole_radius>=1&&<p role="alert">Quantized filter is unstable. Change precision or filter settings.</p>}</>}</div></section>
 <section className="card"><div className="cardhead"><h3>Firmware export</h3></div><div className="computeBody"><label>Board profile <select value={board} disabled={busy} onChange={e=>setBoard(e.target.value)}><option value="esp32">ESP32 · GPIO34</option><option value="stm32">STM32 · A0</option><option value="arduino">Arduino Uno · A0</option></select></label><p>Export the applied {config.fs} Hz chain as {precision.toUpperCase()} C with an Arduino-core sketch and 128 bit-exact host test vectors.</p><button disabled={busy} onClick={()=>perform(bundle)}><Download size={15}/>Download firmware</button></div></section></div>}
 {tab==='Plugins'&&<section className="card"><div className="cardhead"><h3>Measurement plugins</h3><button className="end" onClick={refresh}><RefreshCw size={13}/>Refresh</button></div><div className="computeBody"><label>Installed plugin <select aria-label="Installed plugin" value={plugin} disabled={busy} onChange={e=>{choose(e.target.value);setReadings([])}}>{catalog.plugins.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><p>{catalog.plugins.find(p=>p.id===plugin)?.description}</p><button disabled={!plugin||!snap||busy} onClick={()=>perform(async()=>setReadings(await(await request('/plugins/'+plugin,snap)).json()))}><Play size={14}/>Run plugin</button><div className="stats">{readings.map(m=><div key={m.name}><small>{m.name}</small><b>{m.value.toPrecision(5)} <em>{m.unit}</em></b></div>)}</div>{catalog.issues.map(s=><p key={s} role="alert">{s}</p>)}</div></section>}
 {tab==='Assistant'&&<div className="deployGrid"><section className="card"><div className="cardhead"><h3>Signal inspection</h3></div><div className="computeBody"><p>Inspect the captured signal and applied pipeline with offline measurement rules.</p><button disabled={!snap||busy} onClick={()=>perform(async()=>setReport(await(await request('/inspect',snap)).json()))}>Inspect signal</button>{report?.notes.map(n=><div className="advice" key={n.title}><b>{n.title}</b><p>{n.reason}</p><small>{n.assumption}</small></div>)}</div></section><section className="card"><div className="cardhead"><h3>Local AI assistant</h3></div><div className="computeBody"><p>{catalog.model?'Configured model · '+catalog.model:'Set EIE_OLLAMA_MODEL to a model installed in local Ollama, then restart the workbench.'}</p><textarea aria-label="Engineering question" value={question} maxLength={1500} onChange={e=>setQuestion(e.target.value)}/><button disabled={!catalog.model||!snap||!question.trim()||busy} onClick={()=>perform(async()=>setAnswer((await(await request('/ask',{...snap,question})).json()).reply))}>Ask local model</button>{answer&&<p className="modelReply">{answer}</p>}</div></section></div>}
 {busy&&<small role="status">Processing…</small>}{error&&<p role="alert">{error}</p>}</div>
}
