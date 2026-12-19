// Fit y[t] + a1*y[t-1] + a2*y[t-2] = b0*x[t] + b1*x[t-1] + b2*x[t-2].
const dot=(a:number[],b:number[])=>a.reduce((sum,v,i)=>sum+v*b[i],0);
export function roots(a:number,b:number,c:number,trim=true):number[][]{
 const scale=Math.max(Math.abs(a),Math.abs(b),Math.abs(c));
 if(!scale)return [];
 if(trim&&Math.abs(a)<1e-12*scale)return Math.abs(b)<1e-12*scale?[]:[[-c/b,0]];
 const d=b*b-4*a*c;
 if(d<0)return [[-b/(2*a),Math.sqrt(-d)/(2*Math.abs(a))],[-b/(2*a),-Math.sqrt(-d)/(2*Math.abs(a))]];
 const q=-.5*(b+(b>=0?1:-1)*Math.sqrt(d));
 return q===0?[[0,0],[0,0]]:[[q/a,0],[c/q,0]];
}

export function identify(rows:number[][],x:number,y:number,fullShot=false){
 if(rows.length<16)return null;
 const last=rows.length-1,time=fullShot?0:1,dt=fullShot?(rows[last][time]-rows[0][time])/last:rows[last][time]-rows[last-1][time];
 if(dt<=0)return null;
 let start=last;
 while(start>0&&!rows[start][5]&&Math.abs(rows[start][time]-rows[start-1][time]-dt)<=dt*.1)start--;
 if((fullShot&&start!==0)||last-start<15)return null;
 const cols:number[][]=[[],[],[],[],[]],target:number[]=[];
 for(let i=start+2;i<=last;i++){
  const features=[-rows[i-1][y],-rows[i-2][y],rows[i][x],rows[i-1][x],rows[i-2][x]];
  features.forEach((v,j)=>cols[j].push(v));target.push(rows[i][y]);
 }
 // Scaled modified Gram-Schmidt QR. Reject dependent columns before back substitution.
 const scales=cols.map(c=>Math.sqrt(dot(c,c)));
 if(scales.some(s=>!Number.isFinite(s)||s===0))return null;
 const q:number[][]=[],r=cols.map(()=>Array<number>(5).fill(0));
 for(let j=0;j<5;j++){
  const v=cols[j].map(n=>n/scales[j]);
  for(let pass=0;pass<2;pass++)for(let k=0;k<j;k++){
   const proj=dot(q[k],v);r[k][j]+=proj;
   for(let i=0;i<v.length;i++)v[i]-=proj*q[k][i];
  }
  r[j][j]=Math.sqrt(dot(v,v));
  if(r[j][j]<1e-8)return null;
  q.push(v.map(n=>n/r[j][j]));
 }
 const coef=q.map(v=>dot(v,target));
 for(let j=4;j>=0;j--){
  for(let k=j+1;k<5;k++)coef[j]-=r[j][k]*coef[k];
  coef[j]/=r[j][j];
 }
 const [a1,a2,b0,b1,b2]=coef.map((v,i)=>v/scales[i]);
 const poles=roots(1,a1,a2),zeros=roots(b0,b1,b2);
 const radius=Math.max(...poles.map(([re,im])=>Math.hypot(re,im)));
 const residual=Math.sqrt(target.reduce((s,v,i)=>s+(v-cols.reduce((pred,c,j)=>pred+c[i]*coef[j]/scales[j],0))**2,0)/target.length);
 return {denominator:[1,a1,a2],numerator:[b0,b1,b2],poles,zeros,radius,residual,count:target.length,status:radius>1+1e-6?'Unstable':radius<1-1e-6?'Stable':'On unit-circle boundary'};
}
