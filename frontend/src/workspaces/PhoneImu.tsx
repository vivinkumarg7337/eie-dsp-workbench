import {useEffect,useRef,useState} from 'react';

export function PhoneImu({port,onImage}:{port:number,onImage:(image:ArrayBuffer)=>void}){
 const socket=useRef<WebSocket|null>(null);
 const [qr,setQr]=useState('');
 const [link,setLink]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>()=>{const ws=socket.current;socket.current=null;ws?.close()},[]);
 function connect(){
  if(socket.current)return;
  const ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/api/devices/phone-imu/'+port);
  ws.binaryType='arraybuffer';socket.current=ws;setStatus('Pairing…');
  ws.onmessage=e=>{
   if(e.data instanceof ArrayBuffer){onImage(e.data);setStatus('Snapshot received');return}
   const msg=JSON.parse(e.data);
   if(msg.url){setLink(msg.url);setQr(msg.qr);setStatus('')}
   if(msg.connected){setStatus('Phone connected');setLink('')}
   if(msg.retry)setStatus('Waiting for phone to reconnect');
   if(msg.error||msg.ended){setStatus(msg.error||'Phone disconnected');ws.close()}
  };
  ws.onclose=()=>{if(socket.current===ws){socket.current=null;setLink('');setStatus(s=>s||'Phone session closed')}};
 }
 return <div><button onClick={connect} disabled={!!socket.current}>Pair phone IMU</button>
 {link&&qr&&<img alt="IMU pairing QR code" width={200} height={200} style={{background:'white'}} src={qr}/>}
 {link&&<label>Open on phone <input aria-label="IMU pairing link" readOnly value={link} onFocus={e=>e.target.select()}/></label>}
 {status&&<small>{status}</small>}</div>
}
