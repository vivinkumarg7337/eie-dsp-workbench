import {XYZNyquist} from "./XYZNyquist";
import {XYZPoleZero} from "./XYZPoleZero";
import {useMemo,useState} from 'react';
import {Chart} from '../plots/Chart';
import {hannFFT} from './XYZSpectrum';

import {XYZResponses} from "./XYZResponses";
import {XYZTransfer} from "./XYZTransfer";

export function welch(rows:number[][],a:number,b:number,size:number){
 const last=rows.length-1;
 if(last<1)return null;
 const dt=rows[last][1]-rows[last-1][1],hop=size/2;
 if(dt<=0)return null;
 let start=last;
 while(start>0&&!rows[start][5]&&Math.abs(rows[start][1]-rows[start-1][1]-dt)<=dt*.1)start--;
 const count=Math.floor((last-start+1-size)/hop)+1;
 if(count<2)return null;
 start=last+1-size-(count-1)*hop;
 const fs=1e6*(last-start)/(rows[last][1]-rows[start][1]);
 const bins=size/2+1;
 const xx=new Float64Array(bins),yy=new Float64Array(bins),real=new Float64Array(bins),imag=new Float64Array(bins);
 for(let i=start;i+size<=rows.length;i+=hop){
  const frame=rows.slice(i,i+size);
  const x=hannFFT(frame.map(r=>r[a])),y=hannFFT(frame.map(r=>r[b]));
  for(let k=0;k<bins;k++){
   xx[k]+=x.re[k]**2+x.im[k]**2;
   yy[k]+=y.re[k]**2+y.im[k]**2;
   real[k]+=x.re[k]*y.re[k]+x.im[k]*y.im[k];
   imag[k]+=x.re[k]*y.im[k]-x.im[k]*y.re[k];
  }
 }
 const powerFloorX=Math.max(...xx)*1e-24,powerFloorY=Math.max(...yy)*1e-24;
 const data=Array.from(real,(r,k)=>{
  const mag=Math.hypot(r,imag[k]),defined=xx[k]>powerFloorX&&yy[k]>powerFloorY;
  return [fs*k/size,mag*(k===0||k===bins-1?1:2)/(count*fs*size*3/8),
   defined?Math.min(1,(mag/Math.sqrt(xx[k])/Math.sqrt(yy[k]))**2):NaN,
   defined&&mag>0?Math.atan2(imag[k],r)*180/Math.PI:NaN];
 });
 let previous=NaN,unwrapped=0;
 const transfer=data.map(([hz,,,phase],k)=>{
  const excited=xx[k]>powerFloorX;
  const re=excited?real[k]/xx[k]:NaN,im=excited?imag[k]/xx[k]:NaN;
  let delta=phase-previous;
  if(delta>180)delta-=360;
  if(delta< -180)delta+=360;
  unwrapped=Number.isFinite(previous)?unwrapped+delta:phase;
  previous=phase;
  return [hz,re,im,20*Math.log10(Math.hypot(re,im)),unwrapped,NaN];
 });
 transfer.forEach((row,k)=>{
  if(!Number.isFinite(row[4]))return;
  const before=transfer[k-1],after=transfer[k+1];
  const left=before&&Number.isFinite(before[4])?before:row;
  const right=after&&Number.isFinite(after[4])?after:row;
  if(left!==right)row[5]=-1000*(right[4]-left[4])/(360*(right[0]-left[0]));
 });
 return {data,count,fs,transfer,referencePower:xx};
}

export function XYZCross({rows}:{rows:number[][]}){
 const [open,show]=useState(false),[size,setSize]=useState(64),[a,setA]=useState(2),[b,setB]=useState(3);
 const cols=[2,3,4,...(rows[rows.length-1]?.slice(6)||[]).map((_,i)=>i+6)];
 const first=cols.includes(a)?a:2,second=cols.includes(b)?b:3;
 const result=useMemo(()=>open?welch(rows,first,second,size):null,[open,rows,first,second,size]);
 const options=cols.map(c=><option key={c} value={c}>{c<5?'XYZ'[c-2]:'B'+(c-5)}</option>);
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Cross-spectrum, coherence and phase</summary>
 <label>Reference <select aria-label="Reference channel" value={first} onChange={e=>setA(+e.target.value)}>{options}</select></label>
 <label>Response <select aria-label="Response channel" value={second} onChange={e=>setB(+e.target.value)}>{options}</select></label>
 <label> Welch window <select aria-label="Welch window" value={size} onChange={e=>setSize(+e.target.value)}>{[32,64,128,256].map(n=><option key={n}>{n}</option>)}</select> samples</label>
 {result?<><p>{result.count} Hann windows · 50% overlap · Positive phase indicates the response leads the reference.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,250px),1fr))',gap:12}}>
 {['Cross-spectrum (units²/Hz)','Coherence','Phase (degrees)'].map((label,i)=><div key={label} style={{height:220}}><Chart traces={[{data:result.data.map(row=>row[i+1]),color:['#38dae0','#c39aff','#ffba61'][i]}]} xMax={result.fs/2} yMin={i===2?-180:0} yMax={i===0?Math.max(1e-15,...result.data.map(r=>r[1]))*1.05:i===1?1:180} xLabel="Frequency (Hz)" yLabel={label}/></div>)}</div>
 <XYZNyquist bins={result.transfer} coherence={result.data.map(r=>r[2])} power={result.referencePower}/>
 <XYZPoleZero rows={rows} a={first} b={second}/>
 <XYZTransfer bins={result.transfer}/>
 <XYZResponses bins={result.transfer} power={result.referencePower} fs={result.fs}/>
 <details><summary>Frequency bins</summary><table aria-label="Pair spectrum bins"><thead><tr>{['Hz','Cross-spectrum magnitude','Coherence','Phase (°)'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{result.data.map((row,k)=><tr key={k}>{row.map((v,i)=><td key={i}>{Number.isFinite(v)?Number(v.toPrecision(8)):'—'}</td>)}</tr>)}</tbody></table></details></>:<p>Waiting for two overlapping windows of contiguous, evenly spaced samples.</p>}</details>
}
