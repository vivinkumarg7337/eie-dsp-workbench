import {useEffect,useMemo,useState} from 'react';
import {identify} from './xyzModel';

import {XYZRootLocus} from "./XYZRootLocus";

export function XYZPoleZero({rows,a,b,shotUrl}:{rows:number[][],a:number,b:number,shotUrl?:string}){
 const [open,show]=useState(false);
 const [loaded,setLoaded]=useState<{url:string,rows?:number[][]}>();
 useEffect(()=>{
  if(!open||!shotUrl)return;
  const controller=new AbortController();
  fetch(shotUrl,{signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error();
   const samples=await r.json();
   if(!controller.signal.aborted)setLoaded({url:shotUrl,rows:samples});
  }).catch(()=>{if(!controller.signal.aborted)setLoaded({url:shotUrl})});
  return ()=>controller.abort();
 },[open,shotUrl]);
 const samples=shotUrl?(loaded?.url===shotUrl?loaded.rows:undefined):rows;
 const m=useMemo(()=>open&&samples?identify(samples,a,b,!!shotUrl):null,[open,samples,a,b,shotUrl]);
 const roots=m?[...m.poles.map(v=>({kind:'Pole',v})),...m.zeros.map(v=>({kind:'Zero',v}))]:[];
 const zoom=90/Math.max(1,...roots.map(({v})=>Math.hypot(v[0],v[1])));
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Pole–zero estimation and stability</summary>
 {m?<><p>Fitted model: <strong>{m.status}</strong> · Maximum pole radius {m.radius.toPrecision(6)} · Prediction RMSE {m.residual.toPrecision(4)} · {m.count} prediction samples</p>
 <p>Second-order discrete-time ARX fit. Stability describes the fitted denominator. Poles × and zeros ○ are shown against the unit circle.</p>
 <svg role="img" aria-label="Estimated poles and zeros" viewBox="-110 -110 220 220" style={{width:'min(100%,300px)',background:'#151d31'}}>
 <path d="M-105 0H105 M0 -105V105" stroke="#536078"/><circle r={zoom} fill="none" stroke="#8a98ad" strokeDasharray="3 3"/>
 {roots.map(({kind,v},i)=><g key={i} transform={'translate('+v[0]*zoom+' '+(-v[1]*zoom)+')'}>{kind==='Pole'?<path d="M-3 -3L3 3 M-3 3L3 -3" stroke="#ffba61" strokeWidth="2"/>:<circle r="4" fill="none" stroke="#38dae0" strokeWidth="2"/>}</g>)}</svg>
 <table aria-label="Fitted roots"><thead><tr>{['Root','Real','Imaginary','Radius'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{roots.map(({kind,v},i)=><tr key={i}><td>{kind}</td>{[...v,Math.hypot(v[0],v[1])].map((n,j)=><td key={j}>{Number(n.toPrecision(9))}</td>)}</tr>)}</tbody></table><XYZRootLocus denominator={m.denominator} numerator={m.numerator}/></>:<p>{shotUrl&&!samples?(loaded?.url===shotUrl?'Could not read the shot.':'Loading shot…'):'The fit requires at least 16 evenly spaced samples and independent signals. Use broadband excitation.'}</p>}</details>
}
