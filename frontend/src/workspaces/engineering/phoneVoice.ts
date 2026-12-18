type PhoneUpdate={url?:string,qr?:string,status?:string,rtt?:number,jitter?:number,take?:string,samples?:number};

export function pairPhone(ctx:AudioContext,combined:boolean,update:(state:PhoneUpdate)=>void,onLost:(reason:string)=>void){
 const socket=new WebSocket(location.origin.replace(/^http/,'ws')+'/api/voice/phone?imu='+(combined?'1':'0'));
 const output=ctx.createMediaStreamDestination(),playback=document.createElement('audio');
 playback.muted=true;
 let pc:RTCPeerConnection|null=null,source:MediaStreamAudioSourceNode|null=null,closed=false;
 let resolveStream:(s:MediaStream)=>void,rejectStream:(err:Error)=>void;
 const stream=new Promise<MediaStream>((res,rej)=>{resolveStream=res;rejectStream=rej});
 let early:RTCIceCandidateInit[]=[];
 function reset(){
  source?.disconnect();source=null;playback.pause();playback.srcObject=null;
  if(pc){pc.ontrack=null;pc.onicecandidate=null;pc.close();pc=null}
  early=[];
 }
 const timer=window.setInterval(async()=>{
  const current=pc;
  if(!current||current.connectionState!=='connected'||socket.readyState!==1)return;
  socket.send(JSON.stringify({ping:performance.now()}));
  try{const stats=await current.getStats();
   if(pc===current)stats.forEach(s=>{if(s.type==='inbound-rtp'&&s.kind==='audio'&&Number.isFinite(s.jitter))update({jitter:1000*s.jitter})});
  }catch{/* A reconnect can close the peer during the stats request. */}
 },1000);
 function close(){
  if(closed)return;
  closed=true;clearInterval(timer);socket.onclose=null;socket.close();reset();
  output.stream.getTracks().forEach(t=>t.stop());rejectStream(new Error('Phone pairing closed.'));
 }
 function fail(reason:unknown){
  if(closed)return;
  const message=reason instanceof Error?reason.message:String(reason);
  rejectStream(new Error(message));close();onLost(message);
 }
 function makePeer(){
  const peer=new RTCPeerConnection();pc=peer;
  peer.ontrack=async e=>{try{
   const remote=new MediaStream([e.track]);playback.srcObject=remote;await playback.play();
   if(pc!==peer)return;
   source=ctx.createMediaStreamSource(remote);source.connect(output);
   resolveStream(output.stream);update({status:'Phone connected'});
  }catch(e){if(pc===peer)fail(e)}};
  peer.onicecandidate=e=>{if(pc===peer&&e.candidate&&socket.readyState===1)socket.send(JSON.stringify({ice:e.candidate}))};
  return peer;
 }
 let queue=Promise.resolve();
 socket.onmessage=e=>{queue=queue.then(async()=>{
  if(closed)return;
  const msg=JSON.parse(e.data);
  if(msg.error||msg.ended)throw Error(msg.error||'Phone disconnected.');
  if(msg.retry){reset();update({status:'Waiting for phone to reconnect',rtt:undefined,jitter:undefined});return}
  if(msg.url)update({url:msg.url,qr:msg.qr});
  if(msg.take)update({take:msg.take,samples:msg.samples});
  if(typeof msg.pong==='number')update({rtt:Math.max(0,performance.now()-msg.pong)});
  if(msg.sdp){
   const peer=makePeer();await peer.setRemoteDescription(msg.sdp);
   for(const ice of early)await peer.addIceCandidate(ice);early=[];
   await peer.setLocalDescription(await peer.createAnswer());
   socket.send(JSON.stringify({sdp:peer.localDescription}));
  }
  if(msg.ice){if(pc?.remoteDescription)await pc.addIceCandidate(msg.ice);else early.push(msg.ice)}
 }).catch(fail)};
 socket.onclose=()=>fail('Phone session closed. Pair again.');
 return {stream,close};
}
