import {useMemo,useState} from 'react';
import {roots} from './xyzModel';

export function closedLoop(d:number[],n:number[],gain:number){
 const [a,b,c]=d.map((v,i)=>v+gain*n[i]);
 // Direct feedthrough makes feedback ill-posed when 1 + K*b0 vanishes.
 if(Math.abs(a)<=1e-12*(Math.abs(d[0])+Math.abs(gain*n[0])))return null;
 const poles=roots(1,b/a,c/a,false);
 const radius=Math.max(...poles.map(([x,y])=>Math.hypot(x,y)));
 return {poles,radius,status:radius>1+1e-6?'Unstable':radius<1-1e-6?'Stable':'On unit-circle boundary'};
}

export function XYZRootLocus({denominator,numerator}:{denominator:number[],numerator:number[]}){
 const [open,show]=useState(false),[gain,setGain]=useState(1),[max,setMax]=useState(10);
 const locus=useMemo(()=>open?Array.from({length:201},(_,i)=>{
  const k=max*i/200;
  return {k,poles:closedLoop(denominator,numerator,k)?.poles??[]};
 }):[],[open,max,denominator,numerator]);
 const current=closedLoop(denominator,numerator,gain);
 // Keep the unit circle readable even when a pole approaches infinity.
 const [wide,setWide]=useState(false);
 const extent=wide?Math.max(1,...locus.flatMap(s=>s.poles.map(p=>Math.hypot(...p))),...(current?.poles??[]).map(p=>Math.hypot(...p))):1.5;
 const scale=90/extent;
 return <details className="rootStudy" onToggle={e=>show(e.currentTarget.open)}><summary>Root locus and closed-loop stability</summary>
 {open&&<><p>Unity negative feedback on the fitted model. Each point is a root of D(z) + K N(z) for a sampled gain.</p>
 <label>Sweep limit <select aria-label="Root locus sweep limit" value={max} onChange={e=>{const limit=Number(e.target.value);setMax(limit);setGain(Math.min(gain,limit))}}>{[1,10,100,1000].map(v=><option key={v}>{v}</option>)}</select></label>
 <label> Gain K <input aria-label="Closed-loop gain" type="number" min={0} max={max} step="any" value={gain} onChange={e=>{const v=e.target.valueAsNumber;if(Number.isFinite(v))setGain(Math.max(0,Math.min(max,v)))}}/></label>
 <input type="range" aria-label="Adjust closed-loop gain" min={0} max={max} step={max/1000} value={gain} onChange={e=>setGain(Number(e.target.value))}/>
 <label><input type="checkbox" checked={wide} onChange={e=>setWide(e.target.checked)}/> Fit all poles</label>
 <p aria-label="Closed-loop classification">{current?'Closed loop: '+current.status:'Singular feedback: direct-feedthrough denominator vanishes'}</p>
 {current&&<p>Maximum pole radius {current.radius.toPrecision(6)} · Unit-circle tolerance ±0.000001</p>}
 <svg aria-label="Closed-loop root locus" role="img" viewBox="-105 -105 210 210" style={{width:'min(100%,360px)',background:'#151d31'}}>
 <path d="M-102 0H102 M0 -102V102" stroke="#536078"/><circle r={scale} fill="none" stroke="#8a98ad" strokeDasharray="3 3"/>
 {locus.map(({k,poles})=>poles.map(([x,y],j)=><circle key={k+'-'+j} cx={x*scale} cy={-y*scale} r="1.4" fill={'hsl('+(192+85*k/max)+' 80% 68%)'}><title>K={Number(k.toPrecision(5))}</title></circle>))}
 {(current?.poles??[]).map(([x,y],i)=><path key={i} transform={'translate('+x*scale+' '+(-y*scale)+')'} d="M-3 -3L3 3 M-3 3L3 -3" stroke="#ffba61" strokeWidth="2"/>)}</svg>
 <p>201 gains from 0 to {max} · × selected poles · dashed unit circle</p>
 {current&&<table aria-label="Closed-loop poles"><thead><tr><th>Real</th><th>Imaginary</th><th>Radius</th></tr></thead><tbody>{current.poles.map(([x,y],i)=><tr key={i}>{[x,y,Math.hypot(x,y)].map((v,j)=><td key={j}>{Number(v.toPrecision(9))}</td>)}</tr>)}</tbody></table>}</>}</details>
}
