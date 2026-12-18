import {useEffect,useState} from 'react';
import {Radio,RefreshCw} from 'lucide-react';
import {Config,Source} from '../stores/model';
type Port={path:string,description:string};
export function Hardware({config,locked,connect}:{config:Config,locked:boolean,connect:(c:Config)=>void}){
 const [source,setSource]=useState<Source>(config.source==='simulator'?'esp32':config.source),[port,setPort]=useState(config.port),[baud,setBaud]=useState(config.baud),[fs,setFs]=useState(config.source==='simulator'?1000:config.fs);
 const mic=source==='microphone';
 const network=source==='udp'||source==='tcp';
 const [number,setNumber]=useState(config.port_number),[channel,setChannel]=useState(config.channel);
 const [ports,setPorts]=useState<Port[]>([]),[issue,setIssue]=useState('');
 async function refresh(){try{const r=await fetch('/api/ports');if(!r.ok)throw Error('Port discovery failed');const list:Port[]=await r.json();setPorts(list);setPort(p=>list.some(x=>x.path===p)?p:list[0]?.path||'');setIssue('')}catch(e){setIssue(String(e))}}
 useEffect(()=>{refresh()},[]);
 return <section className="card"><div className="cardhead"><span className="iconbox"><Radio size={16}/></span><h3>Live acquisition</h3><button className="end" onClick={refresh}><RefreshCw size={13}/>Refresh ports</button></div><div className="hardwareForm">
 <label>Board<select value={source} onChange={e=>setSource(e.target.value as Source)}><option value="esp32">ESP32</option><option value="stm32">STM32</option><option value="udp">UDP receiver</option><option value="tcp">TCP receiver</option><option value="microphone">Browser microphone</option></select></label>
 {mic?<small>Mono microphone · 8 kHz · browser permission required</small>:network?<label>Listen port<input type="number" min="1024" max="65535" value={number} onChange={e=>setNumber(+e.target.value)}/></label>:<><label>Serial port<select value={port} onChange={e=>setPort(e.target.value)}>{!ports.length&&<option value="">No ports detected</option>}{ports.map(p=><option key={p.path} value={p.path}>{p.path} · {p.description}</option>)}</select></label>
 <label>Baud rate<select value={baud} onChange={e=>setBaud(+e.target.value)}>{[115200,230400,250000,460800,921600].map(v=><option key={v}>{v}</option>)}</select></label>
 </>}{!mic&&<><label>Channel index<input type="number" min="0" max="31" value={channel} onChange={e=>setChannel(+e.target.value)}/></label>
 <label>Device sample rate (Hz)<select value={fs} onChange={e=>setFs(+e.target.value)}>{[1000,2000,4000,8000].map(v=><option key={v}>{v}</option>)}</select></label>
 </>}<p>Use CSV sequence,time_us,channel0,… or JSON with seq, time_us and values. Network receivers bind to loopback unless EIE_SENSOR_BIND is set on the server.</p>
 <div><button disabled={locked||(!mic&&!network&&!port)||channel<0||channel>31||!Number.isInteger(channel)||(network&&(number<1024||number>65535||!Number.isInteger(number)))} onClick={()=>{if(config.cutoff>=(mic?8000:fs)/2||config.frequency>=(mic?8000:fs)/2){setIssue('Reduce the source and filter frequencies below the new Nyquist limit first.');return}setIssue('');connect({...config,source,port,baud,fs:mic?8000:fs,channel,port_number:number})}}>{mic?'Start microphone':network?'Start receiver':'Connect board'}</button> <button disabled={locked||config.source==='simulator'} onClick={()=>connect({...config,source:'simulator',port:''})}>Use simulator</button></div>
 {issue&&<p role="alert">{issue}</p>}</div></section>
}
