class WorkbenchMicrophone extends AudioWorkletProcessor {
  constructor(){super();this.samples=new Float32Array(512);this.used=0;this.first=0}
  process(inputs){
    const mono=inputs[0]?.[0];if(!mono)return true;
    for(let i=0;i<mono.length;i++){
      if(!this.used)this.first=currentFrame+i;
      this.samples[this.used++]=mono[i];
      if(this.used===this.samples.length){
        const data=new ArrayBuffer(8+4*this.used),view=new DataView(data);
        view.setBigUint64(0,BigInt(this.first),true);
        for(let k=0;k<this.used;k++)view.setFloat32(8+4*k,this.samples[k],true);
        this.port.postMessage(data,[data]);this.used=0
      }
    }
    return true
  }
}
registerProcessor('workbench-microphone',WorkbenchMicrophone)
