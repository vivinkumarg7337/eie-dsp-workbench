import {useEffect,useRef,useState} from 'react';
type Trace={data:ArrayLike<number>,color:string,fill?:boolean};
type Props={times?:number[],traces:Trace[],xMax:number,yMin:number,yMax:number,xLabel:string,yLabel:string,small?:boolean,peak?:number};
const compact=(v:number)=>Math.abs(v)>=1000?(v/1000).toFixed(1)+'k':Number(v.toFixed(2)).toString();
export function Chart({times,traces,xMax,yMin,yMax,xLabel,yLabel,small=false,peak}:Props){
 const [range,setRange]=useState([0,1]),[cursors,setCursors]=useState<number[]>([]),[drag,setDrag]=useState<number|null>(null);
 const [reference,setReference]=useState<Trace|null>(null),[manual,setManual]=useState(0);
 const scale=range[1]-range[0];
 const all=reference?[...traces,reference]:traces;
 function fraction(e:React.PointerEvent<HTMLCanvasElement>){
  const rect=e.currentTarget.getBoundingClientRect();
  return range[0]+scale*Math.max(0,Math.min(1,(e.clientX-rect.left-47)/(rect.width-59)))
 }
 function png(){const a=document.createElement('a');a.download='eie-instrument.png';a.href=ref.current!.toDataURL('image/png');a.click()}
 const ref=useRef<HTMLCanvasElement>(null),[size,setSize]=useState([0,0]);
 useEffect(()=>{const el=ref.current!;const ob=new ResizeObserver(x=>{const r=x[0].contentRect;setSize([r.width,r.height])});ob.observe(el);return ()=>ob.disconnect()},[]);
 useEffect(()=>{
  const el=ref.current!,ctx=el.getContext('2d');if(!ctx||!size[0])return;
  const [w,h]=size,dpr=window.devicePixelRatio||1;
  el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);ctx.scale(dpr,dpr);
  const lo=manual>0?-manual:yMin,hi=manual>0?manual:yMax;
  const l=small?33:47,r=12,t=small?13:22,b=37,pw=w-l-r,ph=h-t-b;if(ph<1||pw<1)return;
  ctx.font='10px monospace';ctx.fillStyle='#bfd6f0';ctx.strokeStyle='#1b3956';ctx.lineWidth=.8;
  for(let i=0;i<=4;i++){
   let y=t+ph*i/4;ctx.beginPath();ctx.moveTo(l,y);ctx.lineTo(w-r,y);ctx.stroke();ctx.textAlign='right';ctx.fillText(compact(hi-(hi-lo)*i/4),l-6,y+3);
   let x=l+pw*i/4;ctx.beginPath();ctx.moveTo(x,t);ctx.lineTo(x,h-b);ctx.stroke();ctx.textAlign=i===4?'right':'center';ctx.fillText(compact(xMax*(range[0]+scale*i/4)),x,h-b+14);
  }
  ctx.textAlign='center';ctx.fillText(xLabel,l+pw/2,h-4);
  if(!small){ctx.save();ctx.translate(10,t+ph/2);ctx.rotate(-Math.PI/2);ctx.fillText(yLabel,0,0);ctx.restore()}
  ctx.save();ctx.beginPath();ctx.rect(l,t,pw,ph);ctx.clip();
  for(const trace of all){
   const d=trace.data;if(!d.length)continue;
   let connected=false;ctx.beginPath();for(let i=0;i<d.length;i++){if(!Number.isFinite(d[i])){connected=false;continue}const fraction=times&&times.length===d.length?(times[i]-times[0])/(times[times.length-1]-times[0]):i/(d.length-1);const x=l+pw*(fraction-range[0])/scale,y=t+(hi-d[i])/(hi-lo)*ph;connected?ctx.lineTo(x,y):ctx.moveTo(x,y);connected=true}
   ctx.strokeStyle=trace.color;ctx.lineWidth=trace.fill?1.6:1.45;ctx.stroke();
   if(trace.fill){ctx.lineTo(w-r,h-b);ctx.lineTo(l,h-b);ctx.closePath();const g=ctx.createLinearGradient(0,t,0,h-b);g.addColorStop(0,trace.color+'77');g.addColorStop(1,trace.color+'08');ctx.fillStyle=g;ctx.fill()}
  }
  for(let i=0;i<cursors.length;i++){const x=l+pw*(cursors[i]-range[0])/scale;
   ctx.beginPath();ctx.strokeStyle='#efc78b';ctx.moveTo(x,t);ctx.lineTo(x,h-b);ctx.stroke();ctx.fillStyle='#efc78b';ctx.fillText(i?'B':'A',x+5,t+10)}
  ctx.restore();
  if(peak!==undefined&&traces[0]&&peak/(traces[0].data.length-1)>=range[0]&&peak/(traces[0].data.length-1)<=range[1]){const x=l+pw*(peak/(traces[0].data.length-1)-range[0])/scale,y=t+(hi-traces[0].data[peak])/(hi-lo)*ph;ctx.fillStyle='#c4acff';ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();ctx.textAlign='left';ctx.fillText(compact(peak*xMax/(traces[0].data.length-1))+' Hz',Math.min(w-65,x+6),Math.max(11,y-6))}
 },[size,times,traces,xMax,yMin,yMax,xLabel,yLabel,small,peak,range,cursors,manual,reference]);
 return <><canvas ref={ref} aria-label={yLabel+' versus '+xLabel} role="img" title="Click to place cursors. Drag horizontally to zoom."
 onPointerDown={e=>{if(!small){e.currentTarget.setPointerCapture(e.pointerId);setDrag(fraction(e))}}}
 onPointerUp={e=>{if(drag===null)return;const v=fraction(e);if(Math.abs(v-drag)>.015*scale)setRange([Math.min(v,drag),Math.max(v,drag)]);else setCursors(a=>a.length===1?[a[0],v]:[v]);setDrag(null)}}/>
 {!small&&<details className="chartControls"><summary>View controls{cursors.length===2?' · Δ '+compact(Math.abs(cursors[1]-cursors[0])*xMax):''}</summary><div>
 <button onClick={()=>{setRange([0,1]);setManual(0);setCursors([])}}>Auto scale</button>
 <button disabled={!traces.length} onClick={()=>setReference(reference?null:{data:Array.from(traces[0].data),color:'#e9dfbd'})}>{reference?'Clear reference':'Hold reference'}</button>
 <button onClick={png}>PNG</button><label>Pan <input aria-label="Pan view" type="range" min="0" max={Math.max(0,1-scale)} step=".001" value={range[0]} disabled={scale>=1} onChange={e=>{const v=+e.target.value;setRange([v,v+scale])}}/></label>
 <label>Y limit ± <input type="number" aria-label="Symmetric Y limit" min="0" step="any" value={manual||''} placeholder="Auto" onChange={e=>setManual(+e.target.value)}/></label>
 {cursors.map((v,i)=><small key={i}>{i?'B':'A'} {compact(v*xMax)}</small>)}</div></details>}</>
}
