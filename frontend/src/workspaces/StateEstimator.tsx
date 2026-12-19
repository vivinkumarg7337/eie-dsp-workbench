import {SignalLab} from './OpenCV';
import {Orientation} from './orientation';
import {PoseReplay} from './PoseReplay';
import {useEffect,useState} from 'react';
import {Chart} from '../plots/Chart';

type Meta={channels:string[],units:string[]};
export function StateEstimator({take}:{take:string}){
 const [meta,setMeta]=useState<Meta>(),[channel,setChannel]=useState('0');
 const [q,setQ]=useState(.001),[r,setR]=useState(.05);
 const [points,setPoints]=useState<number[][]>([]),[status,setStatus]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/xyz/devices/'+take+'/metadata',{signal:controller.signal})
   .then(res=>res.json()).then(data=>{if(data.channels)setMeta(data)})
   .catch(()=>{if(!controller.signal.aborted)setStatus('Cannot read channel information')});
  return ()=>controller.abort();
 },[take]);
 const [ay,az,gx]=['ay','az','gx'].map(name=>meta?.channels.indexOf(name)??-1);
 const axes=['ax','ay','az','gx','gy','gz'].map(name=>meta?.channels.indexOf(name)??-1);
 const compatible=axes.every((j,i)=>j>=0&&meta?.units[j]===(i<3?'m/s²':'rad/s'));
 const full=channel==='orientation';
 const roll=channel==='roll';
 const [running,setRunning]=useState(false);
 const [controller]=useState(()=>new AbortController());
 useEffect(()=>()=>controller.abort(),[controller]);
 async function processTake(){
  setRunning(true);setPoints([]);setStatus('Reading recording…');
  const orientation=new Orientation();
  const output:number[][]=[];
  let state=0,variance=1,last=0;
  try{
   while(true){
    const response=await fetch('/api/xyz/'+take+'/rows?offset='+output.length,{signal:controller.signal});
    if(!response.ok)throw Error('Recording unavailable');
    const rows:number[][]=await response.json();
    if(!rows.length)break;
    for(const row of rows){
     if(output.length>=250000)throw Error('Select a take with up to 250,000 samples.');
     const time=row[1],dt=(time-last)/1e6;
     if(full){
      const values=axes.map(i=>row[4+i]);
      const reset=!output.length||!!row[3]||dt<=0||dt>1;
      const result=orientation.update(values.slice(0,3),values.slice(3),dt,reset,q,r);
      if(!result.every(Number.isFinite))throw Error('Invalid orientation estimate');
      output.push([time,...result,row[3],Number(reset)]);
      last=time;
      continue;
     }
     const y=row[4+ay],z=row[4+az];
     const measurement=roll?Math.atan2(y,z):row[4+Number(channel)];
     if(!output.length||row[3]||dt<=0){
      state=measurement;variance=r;
     }else if(roll){
      // Predict roll from gx. Linearize normalized gravity h(theta) = [sin(theta), cos(theta)].
      state+=row[4+gx]*dt;
      variance+=q*dt;
      const length=Math.hypot(y,z);
      if(length>1e-8){
       const gain=variance/(variance+r);
       state+=gain*(Math.cos(state)*y-Math.sin(state)*z)/length;
       variance*=1-gain;
      }
      state=Math.atan2(Math.sin(state),Math.cos(state));
     }else{
      variance+=q*dt;
      const gain=variance/(variance+r);
      state+=gain*(measurement-state);
      variance*=1-gain;
     }
     last=time;
     if(!Number.isFinite(state))throw Error('Invalid measurement or noise settings');
     output.push([time,measurement,state,row[3]]);
    }
   }
   setPoints(output);setStatus(output.length+' samples processed');
  }catch(error){setStatus(String(error))}finally{setRunning(false)}
 }
 const view=points.slice(-1024);
 const scale=Math.max(.001,...view.flatMap(p=>[Math.abs(p[1]),Math.abs(p[2])]))*1.1;
 function download(){
  const url=URL.createObjectURL(new Blob([full?'device_time_us,roll_deg,pitch_deg,relative_yaw_deg,qx,qy,qz,qw,missing_before,reset\n':'device_time_us,measurement,estimate,missing_before\n',points.map(p=>p.join(',')).join('\n')],{type:'text/csv'}));
  const link=document.createElement('a');link.href=url;link.download=take+'-'+channel+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <>{meta&&<SignalLab take={take} channels={meta.channels} units={meta.units}/>}<details><summary>Kalman &amp; EKF · saved recording</summary>
 <fieldset disabled={running} onChange={()=>{setPoints([]);setStatus('')}}>
 <label>Estimator <select value={channel} onChange={e=>setChannel(e.target.value)}>
 {meta?.channels.map((name,i)=><option value={i} key={i}>Kalman · {name} ({meta.units[i]})</option>)}
 {compatible&&<option value="orientation">MPU6050 · 3D EKF (roll, pitch, yaw)</option>}
 {ay>=0&&az>=0&&meta?.units[gx]==='rad/s'&&<option value="roll">EKF · roll (rad)</option>}</select></label>
 <label>Process variance / s <input type="number" min="0" step="any" value={q} onChange={e=>setQ(e.target.valueAsNumber)}/></label>
 <label>Measurement variance <input type="number" min="0" step="any" value={r} onChange={e=>setR(e.target.valueAsNumber)}/></label>
 <button disabled={!meta||!(q>=0&&r>0)} onClick={processTake}>Estimate recording</button>
 </fieldset>
 <p>{full?'Start still. Relative yaw drifts without a heading reference. Gaps and intervals over one second restart the pose.':roll?'For motion about X near steady gravity. Uses gx and normalized ay, az.':'Smooth one channel using a random-walk model.'} Estimates restart at sample gaps.</p>
 <small role="status">{status}</small>
 {full&&points.length>0&&<><PoseReplay rows={points}/><button onClick={download}>Export orientation CSV</button></>}
 {!full&&view.length>0&&<><p>Gold · measurement　 Cyan · estimate　 Last {view.length} samples</p>
 <div style={{height:240}}><Chart traces={[{data:view.map(p=>p[1]),color:'#efb757'},{data:view.map(p=>p[2]),color:'#50e1db'}]} times={view.map(p=>p[0])} xMax={(view.at(-1)![0]-view[0][0])/1e6||1} yMin={-scale} yMax={scale} xLabel="Time (s)" yLabel={roll?'Roll (rad)':meta!.units[Number(channel)]}/></div>
 <button onClick={download}>Export estimates CSV</button></>}
 </details></>
}
