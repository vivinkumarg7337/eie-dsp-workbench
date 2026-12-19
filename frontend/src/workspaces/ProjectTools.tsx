import {useEffect,useRef,useState} from 'react';
import type {Config,Frame} from '../stores/model';
import AnalysisWorker from '../code_studio/analysis.worker?worker';

export type Layout = {dock:'left'|'right'|'bottom',spectrumFirst:boolean,split?:number,scopeHeight?:number,fftHeight?:number};
const standard:Layout = {dock:'right',spectrumFirst:false};
const key = 'eie.workspace.layout.1';
export function initialLayout():Layout {
 try {
  const saved = JSON.parse(localStorage.getItem(key)||'null');
  if (saved && ['left','right','bottom'].includes(saved.dock) && typeof saved.spectrumFirst==='boolean') return saved;
 } catch { /* Use the standard layout if browser storage is unavailable. */ }
 return standard;
}
export function LayoutControls({layout,set}:{layout:Layout,set:(v:Layout)=>void}) {
 const [status,setStatus]=useState('');
 return <details className="projectLayout"><summary>Workspace layout</summary><div className="palette"><label>Inspector dock <select value={layout.dock} onChange={e=>{set({...layout,dock:e.target.value as Layout['dock']});setStatus('')}}>{['right','left','bottom'].map(v=><option key={v}>{v}</option>)}</select></label><label><input type="checkbox" checked={layout.spectrumFirst} onChange={e=>{set({...layout,spectrumFirst:e.target.checked});setStatus('')}}/> Spectrum first</label><label>Left plot width (%)<input type="range" min="25" max="75" value={layout.split??50} onChange={e=>set({...layout,split:+e.target.value})}/></label><button onClick={()=>{set(initialLayout());setStatus("Saved layout loaded")}}>Load layout</button><button onClick={()=>{try{localStorage.setItem(key,JSON.stringify(layout));setStatus('Layout saved')}catch{setStatus('Browser storage unavailable')}}}>Save layout</button><span role="status">{status}</span></div></details>
}
export function ProjectTools({config,layout,frame,locked,apply}:{config:Config,layout:Layout,frame:Frame|null|undefined,locked:boolean,apply:(c:Config,l:Layout)=>void}) {
 const [name,setName]=useState('Signal study'),[notes,setNotes]=useState(''),[script,setScript]=useState('gain 2\nrectify\nmean'),[samples,setSamples]=useState([-1,0,1]),[status,setStatus]=useState(''),[result,setResult]=useState('');
 const worker=useRef<Worker|null>(null), busy=useRef(locked),generation=useRef(0);
 busy.current=locked;
 useEffect(()=>()=>{generation.current++;worker.current?.terminate()},[]);
 function invalidate(){worker.current?.terminate();setResult('')}
 function run(){
  invalidate(); const w=new AnalysisWorker();worker.current=w;
  w.onmessage=e=>{setResult(e.data.error||JSON.stringify(e.data.values));w.terminate()};
  w.onerror=()=>{setResult('Worker failed');w.terminate()};w.postMessage({script,samples});
 }
 async function open(file:File){
  const id=++generation.current;
  try {
   if(file.size>512*1024)throw Error('Project exceeds 512 KiB');
   const response=await fetch('/api/projects/open',{method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()});
   if(!response.ok)throw Error('Unsupported format or invalid project settings');
   const p=await response.json();if(id!==generation.current)return;
   if(busy.current)throw Error('Finish recording before opening a project');
   invalidate();apply(p.settings,p.layout);setName(p.name);setNotes(p.notes);setScript(p.script);setSamples(p.samples);setStatus('Opened '+p.name);
  }catch(e){if(id===generation.current)setStatus(String(e))}
 }
 function save(){
  const project={format:'eie-dsp-project',version:2,name,notes,settings:config,layout,script,samples};
  const url=URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=(name.trim()||'project')+'.eie.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="card"><div className="cardhead"><h3>Portable project</h3></div><div className="computeBody"><div className="libraryFields"><label>Project title<input maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Project notes<input maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label><button disabled={!name.trim()} onClick={save}>Export project</button><label>Open project<input type="file" accept=".json" disabled={locked} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void open(f)}}/></label></div><p role="status">{status}</p><label>Analysis script<textarea rows={4} maxLength={4096} value={script} onChange={e=>{invalidate();setScript(e.target.value)}}/></label><p>One operation per line. Use gain or offset with a number, or use rectify, mean or rms.</p><div className="palette"><button disabled={!frame?.n} onClick={()=>{if(frame){invalidate();setSamples(Array.from(frame.raw))}}}>Use live raw window</button><span>{samples.length} input samples</span><button onClick={run}>Run analysis script</button></div><output aria-label="Script result" className="scriptResult">{result}</output></div></section>
}
