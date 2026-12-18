import {useMemo,useState} from 'react';
import {welch} from '../instruments/XYZCross';
import type {Track} from './MultiDevice';

export type Calibration={reference:string,mode:string,models:Record<string,{check?:{max_us:number}|null}>};
type Point={t:number,y:number,gap:number};
function points(track:Track|undefined,channel:string):Point[]{
 if(!track)return [];
 const i=track.channels.indexOf(channel);
 return i<0?[]:track.rows.map(r=>({t:r[2],y:r[i+4],gap:r[3]}));
}
function period(p:Point[]){
 const d=p.slice(1).map((v,i)=>v.t-p[i].t).filter(t=>t>0).sort((a,b)=>a-b);
 return d.length?d[Math.floor(d.length/2)]:0;
}
function interpolate(p:Point[],t:number,dt:number){
 let lo=0,hi=p.length-1;
 while(lo<hi){const mid=(lo+hi)>>1;if(p[mid].t<t)lo=mid+1;else hi=mid}
 const b=p[lo],a=p[lo-1];
 if(b.t===t)return b.y;
 if(!a||b.gap||b.t-a.t>2*dt||b.t<=a.t)return NaN;
 return a.y+(b.y-a.y)*(t-a.t)/(b.t-a.t);
}
function analyze(a:Point[],b:Point[]){
 if(a.length<2||b.length<2)return null;
 const da=period(a),db=period(b),dt=Math.max(da,db);
 if(!dt)return null;
 const end=Math.min(a[a.length-1].t,b[b.length-1].t),start=Math.max(a[0].t,b[0].t);
 const pairs:number[][]=[];
 // Work backwards from the newest overlap. Stop at lost packets or large holes.
 for(let i=0;i<256;i++){
  const t=end-i*dt;if(t<start)break;
  if([a,b].some(p=>p.some(v=>v.gap&&v.t>t&&v.t<=t+dt&&i>0)))break;
  const x=interpolate(a,t,da),y=interpolate(b,t,db);if(!Number.isFinite(x+y))break;
  pairs.push([i,t,x,y,0,0]);
 }
 return welch(pairs.reverse(),2,3,32);
}

export function RoboticsLab({tracks,cal}:{tracks:Record<string,Track>,cal:Calibration|null}){
 const [open,show]=useState(false),[left,L]=useState(''),[right,R]=useState(''),[lc,LC]=useState('ax'),[rc,RC]=useState('ax'),[bin,B]=useState(1);
 const ids=Object.keys(tracks),a=ids.includes(left)?left:ids[0],b=ids.includes(right)&&right!==a?right:ids.find(id=>id!==a);
 const x=tracks[a],y=b?tracks[b]:undefined;
 const xc=x?.channels.includes(lc)?lc:x?.channels[0],yc=y?.channels.includes(rc)?rc:y?.channels[0];
 const pa=useMemo(()=>open?points(x,xc):[],[open,x,xc]),pb=useMemo(()=>open?points(y,yc||''):[],[open,y,yc]);
 const data=useMemo(()=>analyze(pa,pb),[pa,pb]);
 const row=data?.data[bin],gain=data?.transfer[bin]?.[3],delay=data?.transfer[bin]?.[5];
 const all=[...pa,...pb],first=Math.min(...all.map(p=>p.t)),span=Math.max(1,...all.map(p=>p.t-first));
 const maximum=Math.max(1,...all.map(p=>Math.abs(p.y)));
 const same=x&&y&&x.units[x.channels.indexOf(xc)]===y.units[y.channels.indexOf(yc||'')];
 const error=(id:string)=>cal?.mode==='events'&&cal.reference===id?0:cal?.models[id]?.check?.max_us;
 const e1=error(a),e2=b?error(b):undefined;
 const phaseError=row&&e1!==undefined&&e2!==undefined?360*row[0]*(e1+e2)/1e6:undefined;
 function selector(label:string,id:string|undefined,channel:string|undefined,setId:(s:string)=>void,setChannel:(s:string)=>void,options:string[]){
  return <div><label>{label} device <select value={id||''} onChange={e=>setId(e.target.value)}>{options.map(k=><option key={k}>{k}</option>)}</select></label><label>{label} channel <select value={channel||''} onChange={e=>setChannel(e.target.value)}>{tracks[id||'']?.channels.map(c=><option key={c}>{c}</option>)}</select></label></div>
 }
 const fmt=(v:number|undefined)=>v!==undefined&&Number.isFinite(v)?Number(v.toPrecision(6)):'—';
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Robotics and IoT lab</summary>
 {open&&<>{selector('Lab reference',a,xc,L,LC,ids)}{selector('Lab response',b,yc,R,RC,ids.filter(id=>id!==a))}
 <p>Choose a recorded _lp channel for the device’s low-pass output. Time basis: {cal?cal.reference:'host arrival'}.</p>
 {same&&all.length>0?<><p>{a}.{xc} (cyan) · {b}.{yc} (amber) · ±{fmt(maximum)} {x.units[x.channels.indexOf(xc)]} · {fmt(span/1e6)} s</p>
 <svg role="img" aria-label="Cross-device time overlay" viewBox="0 0 700 180" style={{width:'100%',background:'#151d31'}}><path d="M5 90H695" stroke="#536078"/>
 {[pa,pb].map((p,i)=><path key={i} d={p.map((v,j)=>(j&&!v.gap?'L':'M')+(5+690*(v.t-first)/span)+' '+(90-80*v.y/maximum)).join(' ')} fill="none" stroke={i?'#ffba61':'#38dae0'} strokeWidth="1.5"/>)}</svg></>:<p>Select two channels with matching units for the overlay.</p>}
 <p>Timing quality: {cal?.mode==='events'&&e1!==undefined&&e2!==undefined?'Held-out event residuals':cal?.mode==='arrival'?'Arrival fit includes transport jitter':'Relative timing unverified'}. {e1!==undefined&&e2!==undefined?'Combined observed residual: '+fmt(e1+e2)+' µs.':''}</p>
 {data&&row?<><label>Pair frequency <select value={bin} onChange={e=>B(+e.target.value)}>{data.data.map((v,i)=><option key={i} value={i}>{fmt(v[0])} Hz</option>)}</select></label>
 <p aria-label="Pair measurement">Coherence {fmt(row[2])} · Phase {fmt(row[3])}° · Gain {fmt(gain)} dB · Group delay {fmt(delay)} ms</p>
 <p>{data.count} Welch windows · {fmt(data.fs)} Hz analysis grid · Timing contribution at this bin: {fmt(phaseError)}° (observed residual estimate).</p></>:<p>Waiting for 48 contiguous overlapping samples on the slower grid.</p>}</>}
 </details>
}
