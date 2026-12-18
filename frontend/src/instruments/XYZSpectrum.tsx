import {useMemo,useState} from 'react';
import {Chart} from '../plots/Chart';

// In-place radix-2 FFT with a periodic Hann window and single-sided amplitude scaling.
export function hannFFT(samples:number[]){
 const n=samples.length, re=samples.map((x,i)=>x*(0.5-0.5*Math.cos(2*Math.PI*i/n))),im=new Float64Array(n);
 return complexFFT(re,im);
}

export function complexFFT(re:number[],im:Float64Array){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){
  let bit=n>>1;
  while(j&bit){j^=bit;bit>>=1}
  j^=bit;
  if(i<j){
   [re[i],re[j]]=[re[j],re[i]];
   [im[i],im[j]]=[im[j],im[i]];
  }
 }
 for(let size=2;size<=n;size*=2){
  for(let k=0;k<size/2;k++){
   const angle=-2*Math.PI*k/size,c=Math.cos(angle),s=Math.sin(angle);
   for(let a=k;a<n;a+=size){
    const b=a+size/2,r=c*re[b]-s*im[b],v=s*re[b]+c*im[b];
    re[b]=re[a]-r;im[b]=im[a]-v;re[a]+=r;im[a]+=v;
   }
  }
 }
 return {re,im};
}

export function spectrum(samples:number[]){
 const {re,im}=hannFFT(samples),n=samples.length;
 return re.slice(0,n/2+1).map((r,k)=>Math.hypot(r,im[k])*(k===0||k===n/2?2:4)/n);
}

export function XYZSpectrum({rows}:{rows:number[][]}){
 const [size,setSize]=useState(128),[enabled,show]=useState(false);
 const result=useMemo(()=>{
  if(!enabled||rows.length<size)return null;
  const frame=rows.slice(-size);
  if(frame.slice(1).some(r=>r[5]>0))return null;
  const period=(frame[size-1][1]-frame[0][1])/(size-1);
  if(period<=0||frame.slice(1).some((r,i)=>Math.abs(r[1]-frame[i][1]-period)>period*.1))return null;
  const fs=1e6/period;
  const channels=[2,3,4,...frame[0].slice(6).map((_,i)=>6+i)];
  return {fs,traces:channels.map((col,i)=>{
   const data=spectrum(frame.map(r=>r[col])),peak=data.indexOf(Math.max(...data));
   return {data,color:['#38dae0','#c39aff','#ffba61'][i]||'hsl('+((i*67+204)%360)+' 80% 65%)',name:i<3?'XYZ'[i]:'B'+(i-2),hz:fs*peak/size,amplitude:data[peak]};
  })};
 },[enabled,rows,size]);
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Live FFT analysis</summary><label>Hann window <select value={size} onChange={e=>setSize(Number(e.target.value))}>{[64,128,256,512].map(n=><option key={n}>{n}</option>)}</select> samples</label>
 {result?<><p>{result.traces.map(t=><span key={t.name} style={{color:t.color,marginRight:16}}>{t.name} peak {t.hz.toFixed(2)} Hz · {t.amplitude.toFixed(3)}</span>)}</p><div style={{height:260}}><Chart traces={result.traces} xMax={result.fs/2} yMin={0} yMax={Math.max(1e-12,...result.traces.map(t=>t.amplitude))*1.1} xLabel="Frequency (Hz)" yLabel="Peak amplitude"/></div></>:<p>Waiting for {size} contiguous, evenly spaced samples.</p>}</details>
}
