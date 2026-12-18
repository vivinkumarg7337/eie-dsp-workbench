// MATLAB level 4 stores each real double column vector after a 20-byte header.
export async function exportVoiceMat(clips:string[]){
 const buffers=await Promise.all(clips.map(async url=>new DataView(await (await fetch(url)).arrayBuffer())));
 const parts:ArrayBuffer[]=[];
 function column(name:string,length:number,value:(i:number)=>number){
  const offset=20+name.length+1;
  const buffer=new ArrayBuffer(offset+length*8),view=new DataView(buffer);
  view.setInt32(4,length,true);view.setInt32(8,1,true);view.setInt32(16,name.length+1,true);
  for(let i=0;i<name.length;i++)view.setUint8(20+i,name.charCodeAt(i));
  for(let i=0;i<length;i++)view.setFloat64(offset+8*i,value(i),true);
  parts.push(buffer);
 }
 column('Fs',1,()=>buffers[0].getUint32(24,true));
 buffers.forEach((wav,i)=>column(i?'filtered':'raw',wav.getUint32(40,true)/2,j=>wav.getInt16(44+2*j,true)/32768));
 const url=URL.createObjectURL(new Blob(parts)),link=document.createElement('a');
 link.href=url;link.download='voice-take.mat';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
