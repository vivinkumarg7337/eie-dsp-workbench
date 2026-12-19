import {ImuShotReview} from '../instruments/ImuShotReview';
import {ImageLab} from './OpenCV';
import {BoardPreset} from './BoardPreset';
import {StateEstimator} from './StateEstimator';
import {InstrumentSettings,instrumentDefaults} from './InstrumentSettings';
import {MatlabNodes} from './MatlabNodes';
import {MatExchange} from './MatExchange';
import {PhoneImu} from './PhoneImu';
import {useEffect,useRef,useState} from 'react';
import {Chart} from '../plots/Chart';
import {MultiDevice} from './MultiDevice';
type Meta={device_id:string,source:string,channels:string[],units:string[],timing?:string,trigger?:{axis:string,edge:string,level:number,pre:number,post:number,sequence:number,device_time_us:number}};
const base='/api/xyz';
type Detected={path:string,description:string,identity:string};
export function Devices({acquisition,onBusy}:{acquisition:'Hardware'|'Simulation'|'Replay',onBusy:(busy:boolean)=>void}){
 const detected=useRef<Detected[]>([]);
 const retry=useRef<ReturnType<typeof setTimeout>>();
 const identity=useRef('');
 const reconnecting=useRef(false);
 const [snapshot,setSnapshot]=useState<ArrayBuffer>();
 const [id,setId]=useState('imu-1'),[profile,setProfile]=useState('imu6'),[source,setSource]=useState(acquisition==='Simulation'?'sim':'serial'),[port,setPort]=useState(9100),[baud,setBaud]=useState(115200),[ports,setPorts]=useState<string[]>([]),[device,setDevice]=useState('');
 const [sdr,setSdr]=useState(()=>instrumentDefaults('sdr')),[daq,setDaq]=useState(()=>instrumentDefaults('daq'));
 const instrument=source==='sdr'||source==='daq';
 const [axis,setAxis]=useState("ax"),[edge,setEdge]=useState("rising"),[level,setLevel]=useState("0"),[pre,setPre]=useState("10"),[post,setPost]=useState("89");
 const validWindow=[pre,post].every(v=>v.trim()!==""&&Number.isInteger(+v)&&+v>=0&&+v<=4096)&&level.trim()!==""&&Number.isFinite(+level);
 const [sampleCount,setSampleCount]=useState(0);
 const [hz,setHz]=useState(100),[cut,setCut]=useState(5),[filter,setFilter]=useState(true),[takes,setTakes]=useState<string[]>([]),[key,select]=useState(''),[meta,setMeta]=useState<Meta|null>(null),[rows,setRows]=useState<number[][]>([]),[mode,status]=useState('Idle');
 const [host,setHost]=useState('localhost'),[brokerPort,setBrokerPort]=useState(1883),[topic,setTopic]=useState('sensors/imu-1'),[tls,setTls]=useState(false),[username,user]=useState(''),[password,pass]=useState(''),[fields,mapFields]=useState('');
 const [mqtt,setMqtt]=useState<{state:string,preview:string,retained:number,duplicates:number,dropped:number,invalid:number}|null>(null);
 const [topics,setTopics]=useState<string[]>([]),[rosTopic,rosSelect]=useState('/imu/data'),[rel,setRel]=useState('best_effort'),[dur,setDur]=useState('volatile'),[depth,setDepth]=useState(10),[notice,setNotice]=useState('');
 async function discover(){setNotice('Discovering IMU topics…');try{const r=await fetch(base+'/ros-topics');if(!r.ok)throw Error();const list:string[]=await r.json();setTopics(list);if(list.length)rosSelect(old=>list.includes(old)?old:list[0]);setNotice(list.length?list.length+' IMU topic(s)':'No IMU publishers discovered')}catch{setNotice('ROS discovery unavailable. Check the ROS environment.')}}
 const [peripherals,setPeripherals]=useState<{address:string,name:string,rssi:number}[]>([]),[address,setAddress]=useState(''),[chars,setChars]=useState<{service:string,uuid:string}[]>([]),[chosen,choose]=useState(''),[decoder,setDecoder]=useState('imu20'),[bleBusy,setBleBusy]=useState(false);
 async function scanBle(){setBleBusy(true);setNotice('Scanning…');setPeripherals([]);setAddress('');setChars([]);choose('');
 try{const r=await fetch(base+'/ble-scan');const data=await r.json();if(!r.ok)throw Error(data.detail);setPeripherals(data);setNotice(data.length?'Select a peripheral':'No advertising devices found')}catch(e){setNotice(String(e))}finally{setBleBusy(false)}}
 async function inspectBle(addr:string){setAddress(addr);setChars([]);choose('');if(!addr)return;setBleBusy(true);setNotice('Discovering services…');
 try{const r=await fetch(base+'/ble-characteristics?address='+encodeURIComponent(addr));const data=await r.json();if(!r.ok)throw Error(data.detail);setChars(data);setNotice(data.length?'Select a notification characteristic':'No notification characteristics')}catch(e){setNotice(String(e))}finally{setBleBusy(false)}}
 const sock=useRef<WebSocket|null>(null),epoch=useRef(0);
 const busy=['Recording','Armed','Connecting','Replay','Reconnecting'].includes(mode),serial=source==='serial'||source==='esp32'||source==='stm32';
 useEffect(()=>{onBusy(busy);return ()=>onBusy(false)},[busy,onBusy]);
 async function refresh(){const r=await fetch(base+'/devices');setTakes(await r.json())}
 async function scan(){
  try{
   const response=await fetch('/api/ports');if(!response.ok)return;
   const list:Detected[]=await response.json();detected.current=list;
   setPorts(list.map(d=>d.path));
   setDevice(old=>list.some(d=>d.path===old)?old:list.length===1?list[0].path:'');
  }catch{detected.current=[];setPorts([])}
 }
 useEffect(()=>{
  void refresh();void scan();const timer=setInterval(scan,1500);
  return ()=>{clearInterval(timer);clearTimeout(retry.current);epoch.current++;sock.current?.close()}
 },[]);
 function stop(){clearTimeout(retry.current);reconnecting.current=false;epoch.current++;sock.current?.close();sock.current=null;status('Idle');void refresh()}
 function append(batch:number[][]){if(batch.length)setRows(old=>old.concat(batch).slice(-512))}
 async function metadata(k:string){const r=await fetch(base+'/devices/'+k+'/metadata');if(!r.ok)throw Error('Cannot read device metadata');return await r.json() as Meta}
 const params=new URLSearchParams({device_id:id,source,profile,rate:String(hz),cutoff:String(cut),filtered:String(filter),baud:String(baud),port:String(port),device});
 const hello=instrument?(source==='sdr'?sdr:daq):source==="ros2"?{topic:rosTopic,reliability:rel,durability:dur,depth}:source==="mqtt"?{host,brokerPort,topic,tls,username,password,fields}:source==="ble"?{address,service:chosen.split("/")[0],characteristic:chosen.split("/")[1],decoder}:undefined;
 function record(resumedPath?:string, triggered=false){
  if(triggered){for(const [k,v] of Object.entries({trigger_axis:axis,edge,level,pre,post}))params.set(k,v);select("")}
  if(!resumedPath){identity.current=detected.current.find(p=>p.path===device)?.identity||'';reconnecting.current=false}
  if(resumedPath)params.set('device',resumedPath);
  const token=++epoch.current;setNotice('');setRows([]);setMeta(null);status('Connecting');setSampleCount(0);

  const ws=new WebSocket(location.origin.replace(/^http/,'ws')+base+'/devices/capture?'+params);sock.current=ws;
  setMqtt(null);
  if(hello)ws.onopen=()=>ws.send(JSON.stringify(hello));
  ws.onmessage=async e=>{if(token!==epoch.current)return;try{const msg=JSON.parse(e.data);
   if(msg.armed)status('Armed');
   if(msg.complete){
    ws.onclose=null;
    const info=await metadata(msg.complete);if(token!==epoch.current)return;
    setRows(msg.rows);select(msg.complete);setMeta(info);status('Shot saved');void refresh();return;
   }
   if(msg.key){reconnecting.current=true;const info=await metadata(msg.key);if(token!==epoch.current)return;select(msg.key);setMeta(info);status('Recording')}
   if(msg.ble)setNotice(msg.ble.state+' · Connections '+msg.ble.connections+' · Invalid '+msg.ble.invalid+' · Queue drops '+msg.ble.dropped);
   if(msg.ros)setNotice(msg.ros.matched+' matched publisher(s) · '+(msg.ros.clock?'Simulation clock '+msg.ros.clock.join(' s + ')+' ns':'No /clock received')+' · Invalid '+msg.ros.invalid+' · Queue drops '+msg.ros.dropped);
   if(msg.mqtt)setMqtt(msg.mqtt);
   if(msg.instrument_samples!==undefined)setSampleCount(msg.instrument_samples);
   if(msg.rows)append(msg.rows);
   setTimeout(()=>{if(ws.readyState===1)ws.send('next')},source==='sim'?1000/hz:15);
  }catch{ws.close();status('Capture error')}};
  ws.onclose=e=>{
   if(token!==epoch.current)return;
   void refresh();
   if(!serial||!identity.current||!reconnecting.current){status(e.reason||'Disconnected');return}
   status('Reconnecting');setNotice('Waiting for the same serial board. Reconnection starts a new saved take.');
   function retryConnection(){
    if(token!==epoch.current)return;
    const matches=detected.current.filter(p=>p.identity===identity.current);
    if(matches.length===1){setDevice(matches[0].path);record(matches[0].path)}
    else retry.current=setTimeout(retryConnection,1500);
   }
   retry.current=setTimeout(retryConnection,1800);
  };
 }
 async function replay(){
  const token=++epoch.current;status('Replay');setRows([]);
  try{const info=await metadata(key);if(token!==epoch.current)return;setMeta(info);let offset=0,first=0;const start=performance.now();
   while(token===epoch.current){const r=await fetch(base+'/'+key+'/rows?offset='+offset);if(!r.ok)throw Error();const batch:number[][]=await r.json();if(!batch.length)break;
    for(const row of batch){const t=row[['ros2','ble'].includes(info.source)?2:1];if(!offset)first=t;while(token===epoch.current&&performance.now()-start<(t-first)/1000)await new Promise(resolve=>setTimeout(resolve,10));if(token!==epoch.current)return;append([row]);offset++}
   }if(token===epoch.current)status('Idle')
  }catch{if(token===epoch.current)status('Replay failed')}
 }
 const cannotRecord=busy||(source==='ble'&&(!chosen||bleBusy))||!id.trim()||(serial&&!device)||hz<1||(filter&&(cut<=0||cut>=hz/2));
 return <section className="panel devicesPanel"><h2>{acquisition==='Replay'?'Replay device recordings':'Devices'}</h2>{acquisition!=='Replay'&&<><fieldset disabled={busy}><label>Device ID <input value={id} maxLength={80} onChange={e=>setId(e.target.value)}/></label>
 {!instrument&&<label>Profile <select disabled={source==="ros2"||source==="ble"} value={profile} onChange={e=>setProfile(e.target.value)}><option value="imu6">Six-axis IMU</option><option value="accel3">Three-axis acceleration</option></select></label>}
 {acquisition==='Hardware'&&<button onClick={()=>{setSource('udp');setProfile('imu6');setId('phone-imu');setFilter(false);setPort(9100)}}>Phone sensors</button>}
 {source==='udp'&&profile==='imu6'&&<small>Record device → Pair phone IMU → scan QR. Send motion or a camera snapshot from the phone.</small>}
 {acquisition==='Hardware'&&<BoardPreset select={(name,transport)=>{
  setId(name.toLowerCase().replaceAll(' ','-'));setSource(transport);setProfile('imu6');
  setHz(100);setBaud(115200);setPort(9100);setFilter(false);setNotice('');
 }}/>}
 <label>Transport <select value={source} onChange={e=>{setSource(e.target.value);setNotice('');if(e.target.value==='ble')setProfile('imu6');if(e.target.value==='ros2'){setProfile('imu6');void discover()}}}>{(acquisition==='Simulation'?['sim']:['udp','esp32','stm32','serial','mqtt','ros2','ble','sdr','daq']).map(t=><option key={t} value={t}>{t==='sdr'?'SDR · rtl_tcp':t==='daq'?'DAQ · Modbus TCP':t}</option>)}</select></label>
 {instrument&&<InstrumentSettings key={source} kind={source} value={source==='sdr'?sdr:daq} change={source==='sdr'?setSdr:setDaq}/>}
 {source==='ble'&&<div><button disabled={bleBusy} onClick={scanBle}>Scan BLE devices</button><label>Peripheral <select disabled={bleBusy} value={address} onChange={e=>void inspectBle(e.target.value)}><option value="">Select device</option>{peripherals.map(d=><option key={d.address} value={d.address}>{d.name} · {d.address} · {d.rssi} dBm</option>)}</select></label><label>Notification characteristic <select disabled={bleBusy} value={chosen} onChange={e=>choose(e.target.value)}><option value="">Select characteristic</option>{chars.map(c=><option key={c.service+'/'+c.uuid} value={c.service+'/'+c.uuid}>{c.service} / {c.uuid}</option>)}</select></label><label>Notification format <select value={decoder} onChange={e=>setDecoder(e.target.value)}><option value="imu20">EIE IMU · 20-byte binary</option><option value="csv">CSV · one sample per notification</option></select></label><p>{notice}</p></div>}
 {source==='ros2'&&<div><button onClick={discover}>Discover IMU topics</button><label>ROS topic <input list="imu-topics" value={rosTopic} onChange={e=>rosSelect(e.target.value)}/></label><datalist id="imu-topics">{topics.map(t=><option key={t} value={t}/>)}</datalist><label>Reliability <select value={rel} onChange={e=>setRel(e.target.value)}><option>best_effort</option><option>reliable</option></select></label><label>Durability <select value={dur} onChange={e=>setDur(e.target.value)}><option>volatile</option><option>transient_local</option></select></label><label>Keep-last depth <input type="number" min="1" max="1000" value={depth} onChange={e=>setDepth(+e.target.value)}/></label><p>{notice}</p></div>}
 {source==='mqtt'&&<div><label>Broker host <input value={host} onChange={e=>setHost(e.target.value)}/></label><label>Broker port <input type="number" value={brokerPort} onChange={e=>setBrokerPort(+e.target.value)}/></label><label>Topic <input value={topic} onChange={e=>setTopic(e.target.value)}/></label><label><input type="checkbox" checked={tls} onChange={e=>{setTls(e.target.checked);setBrokerPort(e.target.checked?8883:1883)}}/>TLS</label><label>Username <input value={username} onChange={e=>user(e.target.value)}/></label><label>Password <input type="password" value={password} onChange={e=>pass(e.target.value)}/></label><label>JSON field order <input value={fields} placeholder={'seq,time_us,ax,ay,az'+(profile==='imu6'?',gx,gy,gz':'')} onChange={e=>mapFields(e.target.value)}/></label></div>}
 {source==='udp'&&<label>UDP port <input type="number" value={port} onChange={e=>setPort(+e.target.value)}/></label>}
 {serial&&<><label>Serial port <select aria-label="Serial port" value={device} onChange={e=>setDevice(e.target.value)}><option value="">Select detected port</option>{ports.map(p=><option key={p} value={p}>{p} · {detected.current.find(d=>d.path===p)?.description}</option>)}</select></label><button onClick={scan}>Refresh ports</button><label>Baud <select value={baud} onChange={e=>setBaud(+e.target.value)}>{[9600,57600,115200,230400,460800].map(b=><option key={b}>{b}</option>)}</select></label></>}
 {!instrument&&<p>{source==="ros2"?"sensor_msgs/msg/Imu":"Packet:"} seq,time_us,ax,ay,az{profile==='imu6'?',gx,gy,gz':''} · acceleration in m/s² · angular velocity in rad/s</p>}
 <label>Sample rate (Hz) <input type="number" value={hz} onChange={e=>setHz(+e.target.value)}/></label><label><input type="checkbox" checked={filter} onChange={e=>setFilter(e.target.checked)}/>Low-pass each channel</label>{filter&&<label>Cutoff (Hz) <input type="number" value={cut} onChange={e=>setCut(+e.target.value)}/></label>}</fieldset>
 {source==='udp'&&profile==='imu6'&&(mode==='Recording'||mode==='Armed')&&<PhoneImu port={port} onImage={setSnapshot}/>} 
 <ImageLab snapshot={snapshot}/>
 <MultiDevice config={{id,source,hz,params:params.toString(),hello}} disabled={busy||!id.trim()||(serial&&!device)||(source==='ble'&&!chosen)||hz<1||(filter&&(cut<=0||cut>=hz/2))}/>
 {!instrument&&profile==='imu6'&&<fieldset disabled={busy}><legend>IMU single-shot trigger</legend>
 <label>Trigger axis <select value={axis} onChange={e=>setAxis(e.target.value)}>{['ax','ay','az','gx','gy','gz'].map(a=><option key={a}>{a}</option>)}</select></label>
 <label>Trigger edge <select value={edge} onChange={e=>setEdge(e.target.value)}><option value="rising">Rising</option><option value="falling">Falling</option></select></label>
 <label>Trigger level ({axis.startsWith('a')?'m/s²':'rad/s'}) <input type="number" step="any" value={level} onChange={e=>setLevel(e.target.value)}/></label>
 <label>Pre-trigger samples <input type="number" min="0" max="4096" value={pre} onChange={e=>setPre(e.target.value)}/></label>
 <label>Post-trigger samples <input type="number" min="0" max="4096" value={post} onChange={e=>setPost(e.target.value)}/></label>
 <button disabled={!validWindow||cannotRecord} onClick={()=>record(undefined,true)}>Arm IMU shot</button></fieldset>}
 <button disabled={cannotRecord} onClick={()=>record()}>Record device</button><button disabled={!busy} onClick={stop}>Stop device</button> {mode} {serial&&mode==='Reconnecting'&&notice} {instrument&&sampleCount>0&&<span>{sampleCount} scans recorded</span>}
 {source==='mqtt'&&mqtt&&busy&&<div><strong>{mqtt.state}</strong> · Retained skipped {mqtt.retained} · Duplicates {mqtt.duplicates} · Queue drops {mqtt.dropped} · Invalid {mqtt.invalid}<pre>{mqtt.preview}</pre></div>}
 </>}
 {acquisition==='Replay'&&mode==='Replay'&&<button onClick={stop}>Stop replay</button>}
 <div><select aria-label="Device recording"  disabled={busy} value={key} onChange={e=>{select(e.target.value);setMeta(null);setRows([])}}><option value="">Select recording</option>{Array.from(new Set([key,...takes])).filter(Boolean).map(k=><option key={k}>{k}</option>)}</select><button disabled={busy||!key} onClick={replay}>Replay device</button>{key&&<a href={base+'/'+key+'/csv'}>Export device CSV</a>}</div>
 {key&&!busy&&<StateEstimator key={'estimate-'+key} take={key}/>}
 <MatExchange take={key} busy={busy} onImport={k=>{select(k);setMeta(null);setRows([]);void refresh()}}/>
 {key&&!busy&&<MatlabNodes key={key} take={key}/>}
 {meta&&<><h3>{meta.device_id} · {meta.source}</h3>{meta.trigger&&<p>Trigger · {meta.trigger.axis} {meta.trigger.edge} at {meta.trigger.level} {meta.trigger.axis.startsWith("a")?"m/s²":"rad/s"} · sequence {meta.trigger.sequence} · {meta.trigger.pre} before / {meta.trigger.post} after</p>}{meta.timing&&<p>Timestamp basis · {meta.timing}</p>}<table><thead><tr>{meta.channels.map((c,i)=><th key={c}>{c} ({meta.units[i]})</th>)}</tr></thead><tbody><tr>{meta.channels.map((c,i)=><td key={c}>{rows[rows.length-1]?.[4+i]?.toFixed(3)}</td>)}</tr></tbody></table>
 <div className="deviceReview"><div className="deviceScopes"><h3>Time domain</h3>{Array.from(new Set(meta.units)).map(unit=>{const traces=meta.channels.flatMap((_,i)=>meta.units[i]===unit?[{color:['#13caff','#d380ff','#ffb848','#83eaff','#f4baff','#ffe3a3'][i]||'hsl('+i*47+' 80% 65%)',data:rows.map(r=>r[i+4])}]:[]);const limit=Math.max(1,...traces.flatMap(t=>t.data.map(Math.abs)));return <div key={unit} className="deviceTrace"><div className="legend">{meta.channels.filter((_,i)=>meta.units[i]===unit).map((c,i)=><span key={c}><i style={{background:traces[i].color}}/>{c}</span>)}</div><Chart traces={traces} times={rows.map(r=>r[['ros2','ble'].includes(meta.source)?2:1])} xMax={rows.length?(rows[rows.length-1][['ros2','ble'].includes(meta.source)?2:1]-rows[0][['ros2','ble'].includes(meta.source)?2:1])/1e6:1} yMin={-limit} yMax={limit} xLabel={['ros2','ble'].includes(meta.source)?'Arrival time (s)':'Device time (s)'} yLabel={unit}/></div>})}
 </div>{meta.trigger&&<ImuShotReview key={key} take={key} triggerAxis={meta.trigger.axis} crossing={meta.trigger.pre} last={meta.trigger.pre+meta.trigger.post}/>}</div></>}</section>
}
