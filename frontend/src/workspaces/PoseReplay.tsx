import {useEffect,useMemo,useState} from 'react';
import {Attitude} from './engineering/Attitude';
import {Chart} from '../plots/Chart';

export function PoseReplay({rows}:{rows:number[][]}){
 const [cursor,seek]=useState(0),[playing,play]=useState(false);
 const pose=useMemo(()=>({seconds:rows.map(row=>(row[0]-rows[0][0])/1e6),quaternions:rows.map(row=>row.slice(4,8))}),[rows]);
 useEffect(()=>{
  if(!playing)return;
  const start=performance.now()-pose.seconds[cursor]*1000;
  let i=cursor,frame=0;
  function advance(now:number){
   while(i+1<rows.length&&pose.seconds[i+1]*1000<=now-start)i++;
   seek(i);
   if(i===rows.length-1)play(false);
   else frame=requestAnimationFrame(advance);
  }
  frame=requestAnimationFrame(advance);
  return ()=>cancelAnimationFrame(frame);
 },[playing,pose]);
 const colors=['#ffbe68','#64e6d6','#c3a0ff'];
 const step=Math.ceil(rows.length/2000);
 const preview=rows.filter((_,i)=>i%step===0||i===rows.length-1);
 return <div>
 <button onClick={()=>{if(cursor===rows.length-1)seek(0);play(!playing)}}>{playing?'Pause orientation':'Replay orientation'}</button>
 <div className="palette">{['Roll','Pitch','Relative yaw'].map((name,i)=><strong style={{color:colors[i]}} key={name}>{name} {rows[cursor][i+1].toFixed(2)}°</strong>)}</div>
 <Attitude pose={pose} cursor={cursor} onSeek={i=>{play(false);seek(i)}}/>
 {preview.length>1&&<div style={{height:240}}><Chart traces={colors.map((color,i)=>({color,data:preview.map(row=>row[i+1])}))} times={preview.map(row=>row[0])} xMax={pose.seconds.at(-1)!} yMin={-180} yMax={180} xLabel="Time (s)" yLabel="Angle (°)"/></div>}
 </div>
}
