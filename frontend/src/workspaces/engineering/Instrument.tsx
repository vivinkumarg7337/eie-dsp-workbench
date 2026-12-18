import {memo,useEffect,useRef,useState} from 'react';
export type Series={name:string,x:number[],y:number[],mode:string};
export type Plot={title:string,xlabel:string,ylabel:string,series:Series[],log:boolean};
export type Heat={values:number[][],end:number,nyquist:number};
const colors=['#60e0d0','#eab361','#ac90ed','#71aff3'];
const number=(n:number)=>Math.abs(n)>=1000?(n/1000).toPrecision(3)+'k':Number(n.toPrecision(3)).toString();
function useSize(){
 const ref=useRef<HTMLCanvasElement>(null),[size,setSize]=useState([0,0]);
 useEffect(()=>{const obs=new ResizeObserver(e=>setSize([e[0].contentRect.width,e[0].contentRect.height]));obs.observe(ref.current!);return()=>obs.disconnect()},[]);
 return {ref,size};
}
function surface(el:HTMLCanvasElement,w:number,h:number){
 const d=window.devicePixelRatio||1;el.width=Math.round(w*d);el.height=Math.round(h*d);
 const ctx=el.getContext('2d')!;ctx.scale(d,d);ctx.font='10px monospace';return ctx;
}
export const Instrument=memo(function Instrument({data}:{data:Plot}){
 const {ref,size}=useSize();
 useEffect(()=>{
  const [w,h]=size;if(!w||!h)return;
  const ctx=surface(ref.current!,w,h),l=62,r=w-17,t=12,b=h-39;
  const tx=(x:number)=>data.log?Math.log10(x):x;
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  for(const s of data.series)for(let i=0;i<s.x.length;i++){const x=tx(s.x[i]),y=s.y[i];xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y)}
  if(xmin===xmax){xmin-=.5;xmax+=.5}const pad=(ymax-ymin||1)*.08;ymax+=pad;ymin-=pad;
  ctx.strokeStyle='#2a3445';ctx.fillStyle='#a1b0c4';ctx.lineWidth=.7;
  for(let i=0;i<=4;i++){
   const x=l+i*(r-l)/4,y=t+i*(b-t)/4;
   ctx.beginPath();ctx.moveTo(x,t);ctx.lineTo(x,b);ctx.moveTo(l,y);ctx.lineTo(r,y);ctx.stroke();
   ctx.textAlign='right';ctx.fillText(number(ymax-i*(ymax-ymin)/4),l-6,y+3);
   ctx.textAlign=i===4?'right':'center';const label=xmin+i*(xmax-xmin)/4;ctx.fillText(number(data.log?10**label:label),x,b+14);
  }
  ctx.textAlign='center';ctx.fillText(data.xlabel,(r+l)/2,h-5);ctx.save();ctx.translate(10,(t+b)/2);ctx.rotate(-Math.PI/2);ctx.fillText(data.ylabel,0,0);ctx.restore();
  ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
  data.series.forEach((s,j)=>{
   ctx.strokeStyle=ctx.fillStyle=s.name?colors[j%4]:colors[0];ctx.globalAlpha=s.name?1:.34;ctx.lineWidth=1.4;ctx.beginPath();
   for(let i=0;i<s.x.length;i++){
    const x=l+(tx(s.x[i])-xmin)/(xmax-xmin)*(r-l),y=b-(s.y[i]-ymin)/(ymax-ymin)*(b-t);
    if(s.mode==='dots'){ctx.fillRect(x-1.3,y-1.3,2.6,2.6)}else if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)
   }
   if(s.mode!=='dots')ctx.stroke()
  });ctx.restore()
 },[size,data]);
 return <section className="card labPlot"><div className="cardhead"><h3>{data.title}</h3></div><div className="legend">{data.series.map((s,i)=>s.name&&<span key={i}><i style={{background:colors[i%4]}}/>{s.name}</span>)}</div><canvas ref={ref} role="img" aria-label={data.title}/></section>
});
export const Spectrogram=memo(function Spectrogram({heat}:{heat:Heat}){
 const {ref,size}=useSize();
 useEffect(()=>{
  const [w,h]=size;if(!w||!h)return;
  const ctx=surface(ref.current!,w,h),rows=heat.values.length,cols=heat.values[0].length;
  const raster=document.createElement('canvas');raster.width=cols;raster.height=rows;const paint=raster.getContext('2d')!;const pixels=paint.createImageData(cols,rows);
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   const a=(heat.values[y][x]+100)/100,k=((rows-1-y)*cols+x)*4;
   pixels.data[k]=18+220*a*a;pixels.data[k+1]=22+190*a**3;pixels.data[k+2]=40+130*Math.sin(a*Math.PI*.8);pixels.data[k+3]=255
  }
  paint.putImageData(pixels,0,0);ctx.drawImage(raster,52,8,w-67,h-41);ctx.fillStyle='#a3b3cb';ctx.fillText(number(heat.nyquist)+' Hz',2,16);ctx.fillText('0 Hz',9,h-32);ctx.fillText('0 s',52,h-12);ctx.textAlign='right';ctx.fillText(number(heat.end)+' s',w-15,h-12)
 },[size,heat]);
 return <section className="card labPlot"><div className="cardhead"><h3>Output spectrogram</h3><small className="end">−100 to 0 dB · STFT</small></div><canvas ref={ref} role="img" aria-label="Output spectrogram"/></section>
});
