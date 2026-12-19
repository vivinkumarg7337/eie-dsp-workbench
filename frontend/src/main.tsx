import {DockPlot} from './instruments/DockPlot';
import {SingleShot} from './instruments/SingleShot';
import {ProjectTools,LayoutControls,initialLayout} from './workspaces/ProjectTools';
import {Devices} from './workspaces/Devices';
import {Waveforms} from './workspaces/Waveforms';
import {XYZ} from './workspaces/XYZ';
import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity,AudioWaveform,Blocks,Box,ChartNoAxesColumn,Check,ChevronDown,ChevronRight,CircleHelp,CircuitBoard,Clock3,Download,Expand,FlaskConical,FolderOpen,Layers3,ListFilter,Maximize2,Pause,Play,Radio,RotateCcw,Settings2,SlidersHorizontal,Square,Terminal,TrendingUp,Waypoints,Waves,X,Zap} from 'lucide-react';
import {Chart} from './plots/Chart';
import {useStream} from './hooks/useStream';
import {Config,defaults,Design,names} from './stores/model';
import {Hardware} from './workspaces/Hardware';
import {Recorder} from './workspaces/Recorder';
import {Pipeline} from './block_editor/Pipeline';
import {Computing, CodeStudio, Engine} from './workspaces/Computing';
import {Labs,Lab,labNames} from './workspaces/engineering/Labs';
import {Deployment} from './workspaces/Deployment';
import {Experiments} from './workspaces/Experiments';
import {CaptureAnalysis} from './workspaces/CaptureAnalysis';
import {Commands} from './components/Commands';
import './style.css';

const ModelStudio=lazy(()=>import('./block_editor/ModelStudio'));
const GraphStudy=lazy(()=>import('./block_editor/GraphStudy'));
const colors={raw:'#16cdff',filtered:'#ffbf55',fft:'#cd85ff'};
const presets:Record<string,Partial<Config>>={'ORION_IMU':{},'MAINS_60HZ':{filter:'notch',cutoff:60},'TONE_BENCH':{wave:'sine',frequency:125,filter:'highpass',cutoff:80,noise:0.05}};
function fieldNum(label:string,value:number,change:(v:number)=>void,unit='',step='any'){
 return <label className="field">{label}<span><input type="number" aria-label={label} value={Number.isFinite(value)?value:''} step={step} onChange={e=>change(e.target.valueAsNumber)}/><em>{unit}</em></span></label>
}
function App(){
 const [layout,setLayout]=useState(initialLayout);
 const [config,setConfig]=useState<Config>(defaults),[draft,setDraft]=useState(config),[rev,bump]=useState(0),[design,setDesign]=useState<Design|null>(null),[issue,setIssue]=useState(''),[panel,setPanel]=useState('Source'),[tab,setTab]=useState('Workspace'),[project,setProject]=useState('ORION_IMU'),[dialog,setDialog]=useState(''),[logs,setLogs]=useState<string[]>([]),[traces,setTraces]=useState({raw:true,filtered:true}),[version,setVersion]=useState(''),[expanded,setExpanded]=useState('');
 const [mode,setMode]=useState<'Hardware'|'Simulation'|'Replay'>('Hardware');
 const serialIdentity=useRef('');
 const [deviceBusy,setDeviceBusy]=useState(false);
 const [connectedBoard,setConnectedBoard]=useState('');
 const [exampleParams,setExampleParams]=useState<Record<string,string|number|boolean>>({});
 const [lab,setLab]=useState<Lab>('imu');
 const [engines,setEngines]=useState<Engine[]>([]);
 useEffect(()=>{fetch("/api/engines").then(r=>{if(!r.ok)throw Error();return r.json()}).then(setEngines).catch(()=>setIssue("Engine discovery unavailable"))},[]);
 const sourceAllowed = config.source==='simulator' ? mode==='Simulation' : mode==='Hardware';
 const {frame:f,status,error,transport,telemetry,command}=useStream(config,sourceAllowed?rev:0);
 const recording=telemetry.recording, locked=Boolean(recording);
 const ready=['Live','Paused','Waiting for data'].includes(status);
 const sourceName=config.source==='simulator'?(mode==='Hardware'?'No board connected':names[config.wave]):connectedBoard||config.source.toUpperCase();
 function configure(c:Config,label?:string){if(label!==undefined||c.source!==config.source)setConnectedBoard(label||'');setConfig(c);setDraft(c);log('Applied acquisition and pipeline settings')}
 function toggleRecord(){command(recording?'record_stop':'record_start')}
 const inspector=useRef<HTMLElement>(null);
 const log=(s:string)=>setLogs(a=>[new Date().toLocaleTimeString()+'  '+s,...a].slice(0,60));
 useEffect(()=>{log(status)},[status,rev,mode,config.source]);
 useEffect(()=>{fetch('/api/health').then(r=>r.json()).then(x=>setVersion(x.version)).catch(()=>{})},[]);
 useEffect(()=>{
  let active=true;setDesign(null);setIssue('');
  fetch('/api/design',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)}).then(async r=>{
   const data=await r.json();if(!r.ok)throw Error(data.detail?.[0]?.msg||'Invalid parameters');if(active)setDesign(data)
  }).catch(e=>{if(active)setIssue(e.message)});return()=>{active=false}
 },[draft]);
 function connectSource(c:Config,label?:string,identity?:string){serialIdentity.current=identity||'';setMode('Hardware');configure(c,label);bump(v=>v+1)}
 useEffect(()=>{
  if(!rev||mode!=='Hardware'||status!=='Offline'||!serialIdentity.current||!['serial','esp32','stm32'].includes(config.source))return;
  let active=true;
  const timer=setInterval(async()=>{
   try{
    const list=await (await fetch('/api/ports')).json() as {identity:string,path:string}[];
    const matches=list.filter(p=>p.identity===serialIdentity.current);
    if(active&&matches.length===1){active=false;configure({...config,port:matches[0].path});bump(v=>v+1)}
   }catch{/* Try again on the next scan. */}
  },2000);
  return ()=>{active=false;clearInterval(timer)}
 },[rev,mode,status,config]);
 function run(){if(!sourceAllowed)return;if(!rev||status==='Stopped'||status==='Offline')bump(v=>v+1);else transport('run')}
 function inspect(s:string){setPanel(s);setTab('Workspace');requestAnimationFrame(()=>inspector.current?.scrollIntoView({block:'nearest',behavior:'smooth'}))}
 function update<K extends keyof Config>(k:K,v:Config[K]){setDraft(d=>({...d,[k]:v}))}
 function apply(){if(!design||issue||locked)return;setConfig({...draft});log('Applied configuration · stream restarted')}
 function preset(name:string){const c={...defaults,...presets[name],engine:config.engine};setProject(name);setConfig(c);setDraft(c);log('Loaded '+name)}
 function snapshot(){if(!f)return;const lines=[config.blocks.length?'time_s,raw_au,output_au':'time_s,raw_au'];for(let i=0;i<f.n;i++)lines.push([(f.times?.[i]??(f.time-f.n/config.fs+i/config.fs)).toFixed(7),f.raw[i],...(config.blocks.length?[f.filtered[i]]:[])].join(','));const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));a.download=project+'_snapshot.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);log('Exported '+f.n+' samples')}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setDialog('');setExpanded('')}if(e.code==='Space'&&['BODY','MAIN'].includes((e.target as HTMLElement).tagName)){e.preventDefault();status==='Live'?transport('pause'):run()}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[status,rev,mode,config.source]);
 const peak=f?f.db.indexOf(Math.max(...f.db,...(f.outputDb??[]))):0;
 const rms=(d:Float32Array)=>Math.sqrt(d.reduce((a,x)=>a+x*x,0)/d.length);
 const fmt=(v:number|undefined,d=2)=>v===undefined?'—':v.toFixed(d);
 const fs=(config.fs/1000).toFixed(2)+' kHz';
 const stats=[['Raw RMS',fmt(f?rms(f.raw):undefined,3),'a.u.'],['Samples',String(f?.n||0),''],['Peak to peak',fmt(f?Math.max(...f.raw)-Math.min(...f.raw):undefined,3),'a.u.'],['Dominant bin',fmt(f?peak*config.fs/f.n:undefined,1),'Hz']];
 const amplitude=f?Math.max(1,Math.ceil(Math.max(...f.raw.map(Math.abs),...f.filtered.map(Math.abs))*2)/2):1;
 const traceList=f?[...(traces.raw?[{data:f.raw,color:colors.raw}]:[]),...(config.blocks.length&&traces.filtered?[{data:f.filtered,color:colors.filtered}]:[])]:[];
 function nav(label:string,Icon:typeof Activity,click:()=>void,active=false){return <button title={label} className={'nav '+(active?'selected':'')} onClick={click}><Icon size={16}/>{label}</button>}
 function title(s:string,Icon:typeof Activity){return <div className="cardhead"><span className="iconbox"><Icon size={16}/></span><h3>{s}</h3><button className="plain end" aria-label={'Expand '+s} onClick={()=>setExpanded(expanded===s?'':s)}><Maximize2 size={14}/></button></div>}
 const card=(name:string)=>'card '+(expanded===name?'enlarged':'');
 return <div className="app"><header><div className="brand"><span className="brandicon"><AudioWaveform/></span><div><strong>EIE DSP</strong><small>Intelligence Workbench</small></div></div><label className="project">Mode <select aria-label="Acquisition mode" disabled={locked||deviceBusy} value={mode} onChange={e=>{
 const next=e.target.value as typeof mode;
 transport('stop');bump(0);serialIdentity.current='';setMode(next);setTab(next==='Replay'?'Devices':'Workspace');
 if(next==='Simulation')configure({...config,source:'simulator',port:''});
 }}><option>Hardware</option><option>Simulation</option><option>Replay</option></select></label><div className="project"><FolderOpen size={15}/><select aria-label="Project preset" disabled={locked} value={project} onChange={e=>preset(e.target.value)}>{Object.keys(presets).map(p=><option key={p}>{p}</option>)}</select></div><div className="transport"><button disabled={!sourceAllowed} aria-label="Run" title="Run" onClick={run}><Play size={15}/></button><button aria-label="Pause" title="Pause" disabled={!ready} onClick={()=>transport('pause')}><Pause size={15}/></button><button aria-label="Stop" title="Stop" onClick={()=>{transport('stop');bump(0)}}><Square size={13}/></button><button className={recording?'capturing':'capture'} aria-label={recording?'Finish recording':'Start recording'} title={recording?'Finish recording':'Start recording'} disabled={!ready} onClick={toggleRecord}><i/></button></div><span className="timer">{new Date((f?.time||0)*1000).toISOString().slice(11,19)}</span><div className="headend"><select aria-label="Live pipeline engine" title="Live pipeline engine" disabled={locked} value={config.engine} onChange={e=>configure({...config,engine:e.target.value})}>{engines.filter(e=>e.live).map(e=><option key={e.id} value={e.id} disabled={!e.available}>{e.name}</option>)}</select><button className="plain" aria-label="Workbench help" onClick={()=>setDialog('Workbench guide')}><CircleHelp size={18}/></button></div></header>
 <aside> <div className="tabbar">{['Workspace','Analysis','Pipeline','Hardware','Recordings','Engines','Code','Labs','Deploy','Experiments','XYZ','Devices','Waveforms','Model Studio'].map((s,i)=>{const I=[Layers3,TrendingUp,Waypoints,Radio,FolderOpen,CircuitBoard,Blocks,FlaskConical,CircuitBoard,FolderOpen,Radio,Radio,AudioWaveform,Waypoints][i];return <button key={s} title={s} aria-current={s===tab?"page":undefined} className={s===tab?'active':''} onClick={()=>setTab(s)}><I size={15}/>{s}</button>})}</div><div className="shortcuts">{nav('Workbench',Layers3,()=>{setTab('Workspace');setPanel('Source')})}<h4>DSP LABS</h4>{nav('Live acquisition',Radio,()=>setTab('Hardware'),tab==='Hardware')}{nav('Signal generator',AudioWaveform,()=>inspect('Source'))}{nav('Filter designer',ListFilter,()=>inspect('Filter'))}{nav('Spectral analysis',ChartNoAxesColumn,()=>{setTab('Analysis');setExpanded('')})}<h4>ENGINEERING LABS</h4>{(Object.keys(labNames) as Lab[]).map((k,i)=><React.Fragment key={k}>{nav(labNames[k],[Box,TrendingUp,Radio,AudioWaveform,Activity,FlaskConical,ListFilter][i],()=>{setExampleParams({});setLab(k);setTab('Labs')},tab==='Labs'&&lab===k)}</React.Fragment>)}<h4>WORKFLOW</h4>{nav('Measurements',Activity,()=>setDialog('Measurements'))}{nav('Export snapshot',Download,snapshot)}</div><div className="railbottom"><Radio size={18}/><div>{sourceName}<small>{config.source==='simulator'?'Seeded signal source':config.port}</small></div></div></aside>
 <main><div className="hero"><div><h1>{tab==='Labs'?labNames[lab]:tab==='Deploy'?'Deployment studio':tab==='Workspace'?'DSP Workbench':tab==='Devices'&&mode==='Replay'?'IMU shot analysis':tab}</h1><div className="breadcrumb">{project} <ChevronRight size={12}/> {mode} <span className={'state '+(status==='Live'?'on':'')}><i/>{status}{recording?' · REC':''}</span></div></div>{tab!=='Labs'&&<div className="heroMetrics">{[[AudioWaveform,'Sample rate',fs],[Clock3,'DSP latency',fmt(f?.ms,2)+' ms'],[Layers3,'FFT size',String(config.fft)]].map(([Icon,label,val])=>{const I=Icon as typeof Activity;return <div className="metric" key={String(label)}><I size={16}/><small>{String(label)}</small><b>{String(val)}</b></div>})}</div>}</div>

 {error&&<div role="alert">{error} <button onClick={run}>Reconnect</button></div>}
 <div hidden={tab!=='Experiments'}><ProjectTools config={config} layout={layout} frame={f} locked={locked} apply={(c,l)=>{configure(c);setLayout(l)}}/></div>
 {['Workspace','Analysis'].includes(tab)&&<LayoutControls layout={layout} set={setLayout}/>}
 {tab==='Model Studio'?<Suspense fallback={<p>Loading editor…</p>}><ModelStudio/></Suspense>:tab==='Waveforms'?<Waveforms/>:tab==='Devices'?<Devices key={mode} acquisition={mode} onBusy={setDeviceBusy}/>:tab==='XYZ'?<XYZ key={mode} acquisition={mode}/>:tab==='Experiments'?<Experiments config={config} apply={configure} locked={locked} example={e=>{if(e.lab){setLab(e.lab as Lab);setExampleParams(e.parameters||{});setTab('Labs')}else{configure({...defaults,...e.settings});setTab('Workspace')}}}/>:tab==='Deploy'?<Deployment key={JSON.stringify(config)} config={config} frame={f}/>:tab==='Labs'?<Labs lab={lab} select={k=>{setExampleParams({});setLab(k)}} example={exampleParams}/>:<div className={'workspace '+(tab==='Workspace'?'boardWorkspace ':'')+(tab==='Analysis'?'analysis ':'')+(['Workspace','Analysis'].includes(tab)?'dock-'+layout.dock+(layout.spectrumFirst?' spectrumFirst':''):'')}>
 {tab==='Workspace'&&<div className="deviceColumn">
 <section className="card"><div className="cardhead"><Radio size={16}/><h3>Devices</h3></div>
 <div className="deviceReadout"><strong>{sourceName}</strong><span>{status} · {fs}</span>
 {config.source!=='simulator'&&<><span>{['udp','tcp'].includes(config.source)?config.source.toUpperCase()+' '+config.port_number:config.port} · CH {config.channel}</span>
 <span>{telemetry.received} received · {telemetry.missing} missing · {telemetry.invalid} invalid</span></>}
 <span>Latest input <b>{f?.n?fmt(f.raw[f.n-1],4):'—'}</b></span>
 <button onClick={()=>setTab('Devices')}>Multichannel devices</button></div></section>
 {mode==='Hardware'&&<Hardware config={config} locked={locked} connect={connectSource}/>}
 </div>}
 <div className="instruments">
 {tab==='Workspace'&&mode!=='Replay'&&<SingleShot ready={ready} state={telemetry.trigger_state||'Idle'} id={telemetry.shot_key} command={command}/>}
 {tab==='Workspace'&&<Pipeline sourceName={sourceName} key={JSON.stringify(config.blocks)} config={config} locked={locked} apply={blocks=>{configure({...config,blocks});if(blocks.some(b=>b.kind==='filter'))setPanel('Filter')}}/>}
 {tab==='Analysis'&&<CaptureAnalysis config={config} frame={f}/>}
 {tab==='Engines'&&engines.length>0&&<><label className="compactEngine">Live pipeline engine <select value={config.engine} disabled={locked} onChange={e=>configure({...config,engine:e.target.value})}>{engines.filter(e=>e.live).map(e=><option key={e.id} value={e.id} disabled={!e.available}>{e.name}</option>)}</select></label><Computing key={JSON.stringify(config)} config={config} engines={engines}/></>}
 {tab==='Code'&&<CodeStudio config={config}/>}
 {tab==='Pipeline'&&<><Pipeline sourceName={sourceName} key={JSON.stringify(config.blocks)} config={config} locked={locked} apply={blocks=>configure({...config,blocks})}/><Suspense fallback={<p>Loading graph…</p>}><GraphStudy config={config} frame={f}/></Suspense></>}
 {tab==='Hardware'&&mode==='Hardware'&&<><Hardware config={config} locked={locked} connect={connectSource}/><div className="card telemetry"><b>{sourceName}</b><span>{telemetry.received} received</span><span>{telemetry.missing} missing</span><span>{telemetry.invalid} invalid</span>{telemetry.measured_hz!==null&&<span>{telemetry.measured_hz.toFixed(1)} Hz measured</span>}</div></>}
 {tab==='Recordings'&&<Recorder recording={recording} count={telemetry.samples} ready={ready} toggle={toggleRecord}/>}
 {['Workspace','Analysis'].includes(tab)&&!f&&<section className="card computeBody">
 <h3>{!rev?'Scope and FFT idle':status==='Offline'?'Source disconnected':status==='Paused'?'Acquisition paused':'Waiting for signal'}</h3>
 <p>{!rev?'Select a hardware source and connect, or select Simulation mode to generate samples.':status==='Offline'?'Check the source and press Run to reconnect.':status==='Paused'?'Press Run to resume.':'Plots open automatically after '+config.fft+' consecutive samples. Received '+telemetry.received+' so far.'}</p>
 {!rev&&mode==='Simulation'&&config.source==='simulator'&&<button onClick={run}>Start simulation</button>}
 </section>}
 {['Workspace','Analysis'].includes(tab)&&f&&<div className="plotrow" style={layout.split?{gridTemplateColumns:tab==="Analysis"?"1fr":layout.split+"fr "+(100-layout.split)+"fr"}:undefined}><DockPlot name="Time-domain oscilloscope" scope layout={layout} set={setLayout}><section className={card('Time-domain oscilloscope')}>{title('Time-domain oscilloscope',Activity)}<div className="legend">{(['raw','filtered'] as const).filter(k=>k==='raw'||config.blocks.length).map(k=><button key={k} style={{opacity:traces[k]?1:.4}} onClick={()=>setTraces({...traces,[k]:!traces[k]})}><i style={{background:colors[k]}}/> {k==='raw'?'Raw signal':'Output'}</button>)}</div><Chart traces={traceList} times={f?.times} xMax={f?.times?(f.times[f.n-1]-f.times[0])*1000:(config.fft-1)/config.fs*1000} yMin={-amplitude} yMax={amplitude} xLabel="Window time (ms)" yLabel="Amplitude (a.u.)"/></section></DockPlot>
 <DockPlot name="Frequency spectrum" scope={false} layout={layout} set={setLayout}><section className={card('Frequency spectrum')}>{title('Frequency spectrum',ChartNoAxesColumn)}<div className="legend"><span><i style={{background:colors.fft}}/>Raw FFT</span>{f?.outputDb&&<span><i style={{background:colors.filtered}}/>Output FFT</span>}<small>{config.window} window</small></div><Chart traces={f?[{data:f.db,color:colors.fft,fill:true},...(f.outputDb?[{data:f.outputDb,color:colors.filtered}]:[])]:[]} xMax={config.fs/2} yMin={-100} yMax={Math.max(0,f?Math.ceil(Math.max(...f.db,...(f.outputDb??[]))/10)*10:0)} xLabel="Frequency (Hz)" yLabel="Magnitude (dB re 1 a.u.)" peak={f?peak:undefined}/></section></DockPlot></div>}
 <div className="lower">{f&&<section className="card"><div className="cardhead"><span className="iconbox"><Activity size={16}/></span><h3>Signal measurements</h3></div><div className="stats">{stats.map(([s,v,u])=><div key={s}><small>{s}</small><b>{v} <em>{u}</em></b></div>)}</div></section>}
 {tab!=='Workspace'&&<section className="card"><div className="cardhead"><span className="iconbox"><Waypoints size={16}/></span><h3>Signal pipeline</h3></div><div className="nodes compactChain"><button onClick={()=>config.source==='simulator'?inspect('Source'):setTab('Hardware')}><Radio size={18}/><b>{sourceName}</b></button>{config.blocks.map((b,i)=><React.Fragment key={i}><span>→</span><button onClick={()=>setTab('Pipeline')}><Waypoints size={18}/><b>{b.kind}</b><small>{b.kind==='gain'||b.kind==='offset'?b.value:''}</small></button></React.Fragment>)}<span>→</span><button onClick={()=>{setTab('Workspace');setExpanded('Time-domain oscilloscope')}}><Activity size={18}/><b>Scope</b></button></div><div className="pipelinefoot"><i/> Applied chain <span>1 channel</span></div></section>}</div>
 <div className="tools"><b><Zap size={14}/> Quick tools</b>{[[SlidersHorizontal,'Generator',()=>inspect('Source')],[ListFilter,'Saved IMU filters',()=>setTab('Devices')],[Download,'Export CSV',snapshot],[Terminal,'Console',()=>setDialog('Console')]].map(([Icon,s,fn])=>{const I=Icon as typeof Activity;return <button key={String(s)} onClick={fn as ()=>void}><I size={15}/>{String(s)}</button>})}</div></div>
 <section className="card inspector" ref={inspector}><div className="cardhead"><span className="iconbox"><Settings2 size={16}/></span><h3>Inspector</h3></div><div className="switch">{(['Filter','Source']).map(s=><button key={s} className={s===panel?'current':''} onClick={()=>setPanel(s)}>{s}</button>)}</div><div className="insbody">
 {panel==='Filter'?<><h4>FILTER DESIGN</h4><label>Filter type<select value={draft.filter} onChange={e=>update('filter',e.target.value)}>{['lowpass','highpass','bandpass','bandstop','notch','allpass','smooth','dcblock'].map(s=><option value={s} key={s}>{names[s]} filter</option>)}</select></label>{fieldNum(draft.filter==='notch'?'Notch frequency':'Cutoff frequency',draft.cutoff,v=>update('cutoff',v),'Hz')}{['bandpass','bandstop'].includes(draft.filter)&&fieldNum('Upper edge',draft.upper,v=>update('upper',v),'Hz')}{['lowpass','highpass','bandpass','bandstop'].includes(draft.filter)&&<label>Design family<select value={draft.family} onChange={e=>update('family',e.target.value)}>{['butter','cheby1','cheby2','ellip','bessel'].map((k,i)=><option key={k} value={k}>{['Butterworth','Chebyshev I','Chebyshev II','Elliptic','Bessel'][i]}</option>)}</select></label>}{['cheby1','ellip'].includes(draft.family)&&fieldNum('Passband ripple',draft.ripple,v=>update('ripple',v),'dB')}{['cheby2','ellip'].includes(draft.family)&&fieldNum('Stopband attenuation',draft.attenuation,v=>update('attenuation',v),'dB')}{draft.filter==='notch'?fieldNum('Quality factor',draft.q,v=>update('q',v),'Q'):!['allpass','smooth','dcblock'].includes(draft.filter)&&fieldNum('Filter order',draft.order,v=>update('order',v),'','1')}<label className="check"><input type="checkbox" checked={draft.bypass} onChange={e=>update('bypass',e.target.checked)}/> Bypass filter</label><h4>DESIGN RESPONSE</h4><div className="mini"><Chart small traces={design?[{data:design.db,color:colors.filtered,fill:true}]:[]} xMax={design?.hz.at(-1)||draft.fs/2} yMin={-80} yMax={2} xLabel="Frequency (Hz)" yLabel="Magnitude (dB)"/></div><details><summary>Filter coefficients</summary><pre>{design?.sos.map(row=>row.map(x=>x.toPrecision(5)).join('  ')).join('\n')}</pre></details></>:
 <><h4>SOURCE CONFIGURATION</h4><button onClick={()=>setTab('Waveforms')}>Open multichannel waveforms</button>{config.source!=='simulator'?<p>{sourceName} · {config.port}</p>:<><label>Waveform<select value={draft.wave} onChange={e=>update('wave',e.target.value)}>{['imu','sine','cosine','triangle','square','sawtooth','pwm','pulse','step','impulse','ramp','chirp','logchirp','multitone','am','fm','pm','white','pink','brown','expression','ecg','emg','eeg','impulsive'].map(s=><option key={s} value={s}>{names[s]}</option>)}</select></label>{fieldNum('Frequency',draft.frequency,v=>update('frequency',v),'Hz')}{fieldNum('Amplitude',draft.amplitude,v=>update('amplitude',v),'a.u.')}{fieldNum('Noise σ',draft.noise,v=>update('noise',v),'a.u.')}{draft.wave==='expression'&&<label>Expression (t, f, pi)<input value={draft.expression} maxLength={200} onChange={e=>update('expression',e.target.value)}/></label>}<details><summary>Signal mixer</summary>{fieldNum('Second tone frequency',draft.mix_frequency,v=>update('mix_frequency',v),'Hz')}{fieldNum('Second tone amplitude',draft.mix_gain,v=>update('mix_gain',v),'a.u.')}{fieldNum('Linear drift',draft.drift,v=>update('drift',v),'a.u./s')}</details>{fieldNum('DC offset',draft.offset,v=>update('offset',v),'a.u.')}{fieldNum('Phase',draft.phase,v=>update('phase',v),'°')}{['pwm','pulse'].includes(draft.wave)&&fieldNum('Duty fraction',draft.duty,v=>update('duty',v))}{fieldNum('Random seed',draft.seed,v=>update('seed',v),'','1')}</>}{fieldNum('Processing block',draft.block_size,v=>update('block_size',v),'samples','1')}<label>Display limit (Hz)<select value={draft.display_hz} onChange={e=>update('display_hz',+e.target.value)}>{[20,30,60].map(v=><option key={v}>{v}</option>)}</select></label><label>FFT window<select value={draft.window} onChange={e=>update('window',e.target.value)}>{['hann','hamming','blackman','boxcar'].map(k=><option key={k}>{k}</option>)}</select></label>{(['fs','fft'] as const).map(k=><label key={k}>{k==='fs'?'Sampling rate (Hz)':'FFT window (samples)'}<select value={draft[k]} onChange={e=>update(k,Number(e.target.value))}>{(k==='fs'?[1000,2000,4000,8000]:[512,1024,2048,4096]).map(n=><option key={n}>{n}</option>)}</select></label>)}</>}
 {issue&&<p className="error" role="alert">{issue}</p>}<button className="apply" disabled={!design||!!issue||locked} onClick={apply}><Check size={15}/>Apply settings</button>{locked&&<small>Finish recording to change settings.</small>}</div></section></div>}</main>
 <footer><span><i className={status==='Live'?'green':''}/>{status==='Offline'?'Disconnected':sourceName}</span><span>Pipeline <b>{config.engine==='cpp'?'C++17':'Python '+version}</b></span><span>Fs <b>{fs}</b></span><span>Window <b>{config.fft} samples</b></span><span>Server CPU <b>{telemetry.cpu===null?'—':telemetry.cpu+'%'}</b></span><span>RSS <b>{telemetry.rss?(telemetry.rss/1048576).toFixed(0)+' MiB':'—'}</b></span><Commands go={setTab}/><button onClick={()=>setDialog('Console')}><Terminal size={14}/> Console</button></footer>
 {dialog&&<div className="overlay" onClick={()=>setDialog('')}><section className="modal card" role="dialog" aria-modal="true" aria-label={dialog} onClick={e=>e.stopPropagation()}><div className="cardhead"><h3>{dialog}</h3><button autoFocus className="plain end" aria-label="Close" onClick={()=>setDialog('')}><X size={17}/></button></div><div className="detail">{dialog==='Console'?<pre>{logs.join('\n')}</pre>:dialog==='Measurements'?<>{stats.map(([s,v,u])=><p key={s}>{s} <b>{v} {u}</b></p>)}<small>Calculated over the current {config.fft}-sample window. Dominant bin uses the raw {config.window}-windowed FFT.</small></>:<p>Select a preset to start an experiment. Add a filter block and apply the pipeline to compare input and output. Use Devices for saved IMU estimates. Apply settings restarts the seeded simulation. Space pauses or resumes the display. Serial acquisition continues during display pause. Use Recordings for continuous capture or Export CSV for the current window.</p>}</div></section></div>}
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>);
