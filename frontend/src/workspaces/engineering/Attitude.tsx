import {useEffect,useRef,useState} from 'react';
export type Pose={seconds:number[],quaternions:number[][]};
export function Attitude({pose,cursor,onSeek}:{pose:Pose,cursor?:number,onSeek?:(i:number)=>void}){
 const [index,setIndex]=useState(0),ref=useRef<HTMLCanvasElement>(null);
 const i=Math.min(cursor??index,pose.seconds.length-1);
 useEffect(()=>{
  const el=ref.current!;
  const draw=()=>{
   const w=el.clientWidth,h=el.clientHeight,d=window.devicePixelRatio||1;el.width=w*d;el.height=h*d;
   const ctx=el.getContext('2d')!;ctx.scale(d,d);
   const [x,y,z,s]=pose.quaternions[i],scale=Math.min(w/4,h/2.7);
   const project=(a:number,b:number,c:number)=>{
    const u=(1-2*(y*y+z*z))*a+2*(x*y-s*z)*b+2*(x*z+s*y)*c;
    const v=2*(x*y+s*z)*a+(1-2*(x*x+z*z))*b+2*(y*z-s*x)*c;
    const k=2*(x*z-s*y)*a+2*(y*z+s*x)*b+(1-2*(x*x+y*y))*c;
    return [w/2+scale*(u-.65*v),h*.58+scale*(.22*u+.45*v-k)]
   };
   const plate=[[-.7,-.4,-.07],[.7,-.4,-.07],[.7,.4,-.07],[-.7,.4,-.07],[-.7,-.4,.07],[.7,-.4,.07],[.7,.4,.07],[-.7,.4,.07]].map(v=>project(v[0],v[1],v[2]));
   for(const face of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6]]){
    ctx.beginPath();face.forEach((id,k)=>{const [a,b]=plate[id];if(k)ctx.lineTo(a,b);else ctx.moveTo(a,b)});ctx.closePath();ctx.fillStyle='#37778140';ctx.fill();ctx.strokeStyle='#67c4c4';ctx.stroke()
   }
   const origin=project(0,0,0);
   [[1,0,0],[0,1,0],[0,0,1]].forEach((v,k)=>{const p=project(v[0],v[1],v[2]);ctx.strokeStyle=ctx.fillStyle=['#eeaa67','#6cdaca','#b59af3'][k];ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(origin[0],origin[1]);ctx.lineTo(p[0],p[1]);ctx.stroke();ctx.font='12px monospace';ctx.fillText('XYZ'[k],p[0]+4,p[1])})
  };
  draw();const ro=new ResizeObserver(draw);ro.observe(el);return()=>ro.disconnect()
 },[pose,i]);
 return <section className="card labPlot"><div className="cardhead"><h3>Body orientation</h3><small className="end">{pose.seconds[i].toFixed(2)} s</small></div><canvas ref={ref} role="img" aria-label="Quaternion-derived body orientation"/><label className="poseSlider">Time <input aria-label="Orientation time" type="range" min={0} max={pose.seconds.length-1} value={i} onChange={e=>(onSeek??setIndex)(+e.target.value)}/></label></section>
}
