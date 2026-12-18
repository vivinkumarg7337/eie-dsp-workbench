import {useEffect,useMemo,useRef,useState} from 'react';

const scales=[2,4,8,16,32,64,128];

function Scalogram({name,column,rows,levels}:{name:string,column:number,rows:number[][],levels:number}){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const ctx=canvas.current?.getContext('2d');
  if(!ctx||!rows.length)return;
  const sums=[0];
  for(const row of rows)sums.push(sums[sums.length-1]+row[column]);
  const image=ctx.createImageData(rows.length,levels);
  for(let level=0;level<levels;level++){
   const width=scales[level];
   for(let end=width;end<=rows.length;end++){
    // Undecimated Haar detail: difference of adjacent half-window sums, unit L2 norm.
    const detail=(sums[end]-2*sums[end-width/2]+sums[end-width])/Math.sqrt(width);
    const db=20*Math.log10(Math.max(1e-4,Math.abs(detail)));
    const intensity=Math.min(1,Math.max(0,(db+80)/100));
    const offset=4*(level*rows.length+end-1);
    image.data[offset]=Math.round(255*intensity);
    image.data[offset+1]=Math.round(205*intensity*intensity);
    image.data[offset+2]=Math.round(45+125*Math.sin(Math.PI*intensity));
    image.data[offset+3]=255;
   }
  }
  ctx.putImageData(image,0,0);
 },[rows,column,levels]);
 return <figure style={{margin:0}}><figcaption>{name}</figcaption><canvas ref={canvas} aria-label={name+' wavelet scalogram'} width={rows.length} height={levels} style={{width:'100%',height:140,background:'#101725',imageRendering:'pixelated',display:'block'}}/></figure>
}

export function XYZWavelet({rows}:{rows:number[][]}){
 const [open,setOpen]=useState(false),[levels,setLevels]=useState(6);
 const segment=useMemo(()=>{
  if(!open||rows.length<2)return [];
  const end=rows.length-1,dt=rows[end][1]-rows[end-1][1];
  if(dt<=0)return [];
  let start=end;
  while(start>0&&!rows[start][5]&&Math.abs(rows[start][1]-rows[start-1][1]-dt)<=dt*.1)start--;
  return rows.slice(start);
 },[open,rows]);
 const columns=segment.length?[2,3,4,...segment[0].slice(6).map((_,i)=>6+i)]:[];
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Wavelet analysis and scalograms</summary>
 <label>Largest Haar scale <select aria-label="Largest Haar scale" value={levels} onChange={e=>setLevels(Number(e.target.value))}>{[4,5,6,7].map(n=><option key={n} value={n}>{scales[n-1]} samples</option>)}</select></label>
 {segment.length>=2?<><p>Time → {(segment[0][1]/1e6).toFixed(3)}–{(segment[segment.length-1][1]/1e6).toFixed(3)} s · Scale ↓ {scales.slice(0,levels).join(', ')} samples · Haar detail power, −80 to +20 dB re 1 unit²</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:12}}>{columns.map((col,i)=><Scalogram key={col} column={col} rows={segment} levels={levels} name={i<3?'XYZ'[i]:'B'+(i-2)}/>)}</div></>:<p>Waiting for contiguous samples at a stable rate.</p>}</details>
}
