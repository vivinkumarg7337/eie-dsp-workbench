import {useMemo,useState} from 'react';
import {Chart} from '../plots/Chart';
import {complexFFT} from './XYZSpectrum';

function estimate(bins:number[][],power:Float64Array|undefined,fs:number){
 const n=2*(bins.length-1),peak=power?Math.max(...power):1;
 if(peak<=0)return null;
 const re=new Array<number>(n).fill(0),im=new Float64Array(n);
 let used=0;
 for(let k=0;k<bins.length;k++){
  if((power&&power[k]<peak*1e-8)||!Number.isFinite(bins[k][1])||!Number.isFinite(bins[k][2]))continue;
  used++;
  re[k]=bins[k][1];
  // Invert via FFT(conjugate(H)); the Hermitian spectrum gives a real impulse.
  if(k>0&&k<n/2){
   re[n-k]=re[k];im[k]=-bins[k][2];im[n-k]=bins[k][2];
  }
 }
 if(!used)return null;
 complexFFT(re,im);
 const impulse=re.map(v=>v/n);
 let sum=0;
 const step=impulse.map(v=>sum+=v);
 return {impulse,step,time:impulse.map((_,i)=>1000*i/fs),used};
}

export function XYZResponses({bins,power,fs}:{bins:number[][],power?:Float64Array,fs:number}){
 const [open,show]=useState(false);
 const r=useMemo(()=>open?estimate(bins,power,fs):null,[bins,power,fs,open]);
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Impulse and step response estimates</summary>
 {r?<><p>{r.used} of {bins.length} frequency bins used. Bins below −80 dB of peak reference power are set to zero. The impulse estimate spans one circular Welch window; the unit-step estimate accumulates it from lag zero.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:12}}>
 {[r.impulse,r.step].map((values,i)=>{const label=i?'Unit-step response':'Unit-impulse response';
 const low=Math.min(0,...values),high=Math.max(0,...values),pad=Math.max((high-low)*.05,1e-12);
 return <figure key={label} style={{margin:0}}><figcaption>{label}</figcaption><div style={{height:220}}><Chart traces={[{data:values,color:i?'#c39aff':'#38dae0'}]} xMax={r.time[r.time.length-1]} yMin={low-pad} yMax={high+pad} xLabel="Lag (ms)" yLabel="Response / reference"/></div></figure>})}</div>
 <details><summary>Response samples</summary><table aria-label="Estimated response samples"><thead><tr><th>Lag (ms)</th><th>Impulse</th><th>Step</th></tr></thead><tbody>{r.time.map((t,i)=><tr key={i}>{[t,r.impulse[i],r.step[i]].map((v,j)=><td key={j}>{Number(v.toPrecision(9))}</td>)}</tr>)}</tbody></table></details></>:<p>Waiting for reference signal power.</p>}</details>
}
