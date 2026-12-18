// Capture both mono taps in the same rendering quantum.
class PairedRecorder extends AudioWorkletProcessor {
 constructor(){
  super();
  this.active=false;
  this.port.onmessage=({data})=>{
   if(data==='call-on'){this.call=new Float32Array(1024);this.offset=0}
   if(data==='call-off')this.call=null;
   if(data==='record'){this.active=true;this.frames=0;this.reset()}
   if(data==='finish'&&this.active)this.finish();
  };
 }
 reset(){this.raw=new Float32Array(4096);this.filtered=new Float32Array(4096);this.used=0}
 flush(){
  if(this.used)this.port.postMessage({raw:this.raw.slice(0,this.used),filtered:this.filtered.slice(0,this.used)});
  this.reset();
 }
 finish(){this.flush();this.active=false;this.port.postMessage({done:true})}
 process(inputs){
  const voice=inputs[1][0];
  if(this.call && voice){
   for(const sample of voice){
    this.call[this.offset++]=sample;
    if(this.offset===this.call.length){
     this.port.postMessage({call:this.call.buffer},[this.call.buffer]);
     this.call=new Float32Array(1024);
     this.offset=0;
    }
   }
  }
  if(this.active){
   const a=inputs[0][0],b=inputs[1][0];
   if(a&&b){for(let i=0;i<a.length;i++){
    this.raw[this.used]=a[i];this.filtered[this.used++]=b[i];this.frames++;
    if(this.used===4096)this.flush();
   }}
   if(this.frames>=sampleRate*60)this.finish();
  }
  return true;
 }
}
registerProcessor('paired-voice-recorder',PairedRecorder);
