// Multiplicative attitude EKF. The local error is a three-axis rotation vector.
type Matrix = number[][];
const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const transpose=(a:Matrix)=>a[0].map((_,j)=>a.map(row=>row[j]));
function multiply(a:Matrix,b:Matrix){
 const columns=transpose(b);
 return a.map(row=>columns.map(column=>dot(row,column)));
}
function rotate([x,y,z,w]:number[],delta:number[]){
 const angle=Math.hypot(...delta);
 const scale=angle?Math.sin(angle/2)/angle:.5;
 const [a,b,c]=delta.map(v=>v*scale),d=Math.cos(angle/2);
 const next=[w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
 const norm=Math.hypot(...next);
 return next.map(v=>v/norm);
}
function skew([x,y,z]:number[]){return [[0,-z,y],[z,0,-x],[-y,x,0]]}
export class Orientation {
 private quat=[0,0,0,1];
 private covariance:Matrix=[];
 update(acc:number[],gyro:number[],dt:number,reset:boolean,q:number,r:number){
  const norm=Math.hypot(...acc);
  if(reset){
   if(norm<1e-6)throw Error('Start each segment with a valid gravity measurement.');
   const roll=Math.atan2(acc[1],acc[2]);
   const pitch=Math.atan2(-acc[0],Math.hypot(acc[1],acc[2]));
   this.quat=rotate(rotate([0,0,0,1],[0,pitch,0]),[roll,0,0]);
   this.covariance=[[r,0,0],[0,r,0],[0,0,r]];
  }else{
   const delta=gyro.map(v=>v*dt);
   this.quat=rotate(this.quat,delta);
   const f=skew(delta).map((row,i)=>row.map((v,j)=>Number(i===j)-v));
   const p=multiply(multiply(f,this.covariance),transpose(f));
   for(let i=0;i<3;i++)p[i][i]+=q*dt;
   this.covariance=p;
   // Gate strong linear acceleration. Gravity constrains tilt, leaving heading free.
   if(Math.abs(norm-9.80665)<1.96){
    const [x,y,z,w]=this.quat;
    const gravity=[2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];
    const correction=[0,0,0];
    for(const [i,h] of skew(gravity).entries()){
     const ph=p.map(row=>dot(row,h));
     const innovation=acc[i]/norm-gravity[i]-dot(h,correction);
     const variance=r+dot(h,ph);
     for(let j=0;j<3;j++){
      correction[j]+=ph[j]*innovation/variance;
      for(let k=0;k<3;k++)p[j][k]-=ph[j]*ph[k]/variance;
     }
    }
    this.quat=rotate(this.quat,correction);
   }
  }
  const [x,y,z,w]=this.quat;
  const angles=[Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y)),
   Math.asin(Math.max(-1,Math.min(1,2*(w*y-z*x)))),
   Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))];
  return [...angles.map(v=>v*180/Math.PI),...this.quat];
 }
}
