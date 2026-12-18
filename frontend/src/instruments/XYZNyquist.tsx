import {useState} from 'react';
import {measureMargins} from './xyzMargins';

export function XYZNyquist({bins,spectra,power}:{bins:number[][],spectra:number[][],power:Float64Array}){
 const [minimum,setMinimum]=useState(.5),[open,show]=useState(false);
 const {usable,crossings}=open?measureMargins(bins,spectra.map(r=>r[2]),power,minimum):{usable:[],crossings:[]};
 const extent=Math.max(1,...bins.filter((_,i)=>usable[i]).map(r=>Math.max(Math.abs(r[1]),Math.abs(r[2]))));
 const scale=90/extent;
 const path=(sign:number)=>bins.map((r,i)=>usable[i]?(usable[i-1]?'L':'M')+r[1]*scale+' '+(-sign*r[2]*scale):'').join(' ');
 const fmt=(n:number)=>Number(n.toPrecision(8));
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Nyquist plot and stability margins</summary>
 {open&&<><p>Margins assume the selected response / reference is the dimensionless open-loop transfer for unity negative feedback. A measured axis pair alone cannot establish closed-loop stability.</p>
 <label>Minimum coherence <select aria-label="Minimum margin coherence" value={minimum} onChange={e=>setMinimum(+e.target.value)}>{[0,.5,.8,.95].map(c=><option key={c}>{c}</option>)}</select></label>
 <p>{usable.filter(Boolean).length}/{bins.length} usable bins · Reference power cutoff −80 dB · Solid: positive frequencies · Dashed: conjugate mirror</p>
 <svg role="img" aria-label="Measured Nyquist locus" viewBox="-112 -112 224 224" style={{width:'min(100%,340px)',background:'#151d31'}}>
 <path d="M-104 0H104 M0 -104V104" stroke="#536078"/><circle r={scale} fill="none" stroke="#8a98ad" strokeDasharray="3 3"/>
 <path d={path(-1)} fill="none" stroke="#c39aff" strokeWidth="1.2" strokeDasharray="3 2"/><path d={path(1)} fill="none" stroke="#38dae0" strokeWidth="1.5"/>
 {bins.map((r,i)=>usable[i]?<circle key={i} cx={r[1]*scale} cy={-r[2]*scale} r="1.2" fill="#38dae0"><title>{fmt(r[0])} Hz · {fmt(r[1])} + j({fmt(r[2])})</title></circle>:null)}
 <path transform={'translate('+(-scale)+' 0)'} d="M-3 -3L3 3 M-3 3L3 -3" stroke="#ffba61"/><text x={-scale} y="12" fontSize="7" fill="#ffba61">−1</text><text x="92" y="-4" fontSize="7" fill="#adbace">Real</text><text x="3" y="-98" fontSize="7" fill="#adbace">Imag</text></svg>
 {(['Gain','Phase'] as const).map(kind=>{
  const closest=crossings.filter(c=>c.kind===kind).sort((a,b)=>Math.abs(a.margin)-Math.abs(b.margin))[0];
  return <p key={kind}>{kind} margin: {closest?fmt(closest.margin)+(kind==='Gain'?' dB':'°')+' at '+fmt(closest.hz)+' Hz (closest to zero)':'No crossover observed in usable bins'}</p>
 })}
 <table aria-label="Measured margin crossovers"><thead><tr><th>Crossover</th><th>Frequency (Hz)</th><th>Signed margin</th></tr></thead><tbody>{crossings.map((c,i)=><tr key={i}><td>{c.kind==='Gain'?'Negative real axis':'Unity gain'}</td><td>{fmt(c.hz)}</td><td>{fmt(c.margin)} {c.kind==='Gain'?'dB':'°'}</td></tr>)}</tbody></table>
 <p>Crossovers are interpolated along straight segments between adjacent usable bins.</p></>}</details>
}
