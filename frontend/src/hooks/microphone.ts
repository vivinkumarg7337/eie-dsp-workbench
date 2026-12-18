export async function microphone(ws:WebSocket,fs:number,signal:AbortSignal){
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
 if(signal.aborted){stream.getTracks().forEach(t=>t.stop());return}
 let ctx:AudioContext|undefined;
 function stop(){stream.getTracks().forEach(t=>t.stop());if(ctx&&ctx.state!=='closed')void ctx.close()}
 signal.addEventListener('abort',stop,{once:true});
 try{
  ctx=new AudioContext({sampleRate:fs});
  if(ctx.sampleRate!==fs)throw Error('Requested microphone rate unavailable');
  await ctx.audioWorklet.addModule('/microphone.js');
  if(signal.aborted)return;
  const source=ctx.createMediaStreamSource(stream),node=new AudioWorkletNode(ctx,'workbench-microphone'),mute=ctx.createGain();
  mute.gain.value=0;source.connect(node);node.connect(mute);mute.connect(ctx.destination);
  node.port.onmessage=e=>{if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<65536)ws.send(e.data)};
  stream.getAudioTracks()[0].onended=()=>{if(!signal.aborted)ws.close(1000,'Microphone ended')};
  await ctx.resume()
 }catch(e){stop();throw e}
}
