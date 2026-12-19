type Crossing={hz:number,margin:number,kind:'Gain'|'Phase'};

export function measureMargins(bins:number[][],coherence:number[],power:Float64Array|undefined,minCoherence:number){
 const floor=power?Math.max(...power)*1e-8:0;
 const usable=bins.map((row,i)=>(!power||(power[i]>0&&power[i]>=floor))&&coherence[i]>=minCoherence&&Number.isFinite(row[1])&&Number.isFinite(row[2]));
 const crossings:Crossing[]=[];
 const add=(kind:Crossing['kind'],hz:number,margin:number)=>{
  if(!crossings.some(c=>c.kind===kind&&Math.abs(c.hz-hz)<1e-9*Math.max(1,hz)))crossings.push({kind,hz,margin});
 };
 for(let k=0;k<bins.length;k++){
  if(!usable[k])continue;
  const [f,x,y]=bins[k], mag=Math.hypot(x,y);
  const phaseMargin=(re:number,im:number)=>Math.atan2(-im,-re)*180/Math.PI;
  if(Math.abs(mag-1)<1e-12)add('Phase',f,phaseMargin(x,y));
  if(x<0&&Math.abs(y)<=1e-12*mag)add('Gain',f,-20*Math.log10(mag));
  if(!k||!usable[k-1])continue;
  const [f0,x0,y0]=bins[k-1],dx=x-x0,dy=y-y0;
  // Interpolate the measured locus itself. A chord can intersect unity twice.
  const a=dx*dx+dy*dy,b=x0*dx+y0*dy,c=x0*x0+y0*y0-1;
  const disc=b*b-a*c;
  if(a>0&&disc>=0){
   for(const t of [(-b-Math.sqrt(disc))/a,(-b+Math.sqrt(disc))/a]){
    if(t>1e-10&&t<1-1e-10)add('Phase',f0+t*(f-f0),phaseMargin(x0+t*dx,y0+t*dy));
   }
  }
  if(y*y0<0&&Math.abs(y)>1e-12*mag&&Math.abs(y0)>1e-12*Math.hypot(x0,y0)){
   const t=-y0/dy,re=x0+t*dx;
   if(t>1e-10&&t<1-1e-10&&re<0)add('Gain',f0+t*(f-f0),-20*Math.log10(-re));
  }
 }
 crossings.sort((a,b)=>a.hz-b.hz||a.kind.localeCompare(b.kind));
 return {usable,crossings};
}
