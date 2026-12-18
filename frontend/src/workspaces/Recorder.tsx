import {useEffect,useState} from 'react';
import {Replay} from './Replay';
import {Disc,Download} from 'lucide-react';
type Item={id:string,started:string,samples:number,source:string};
export function Recorder({recording,count,ready,toggle}:{recording:string|null,count:number,ready:boolean,toggle:()=>void}){
 const [replay,setReplay]=useState('');
 const [items,setItems]=useState<Item[]>([]),[error,setError]=useState('');
 useEffect(()=>{let active=true;async function load(){try{const r=await fetch('/api/recordings');if(!r.ok)throw Error('Recording library unavailable');const data=await r.json();if(active){setItems(data);setError('')}}catch(e){if(active)setError(String(e))}}load();const id=setInterval(load,2000);return()=>{active=false;clearInterval(id)}},[recording]);
 return <section className="card"><div className="cardhead"><span className="iconbox"><Disc size={16}/></span><h3>Live recorder</h3><button className={'end capture '+(recording?'capturing':'')} disabled={!ready} onClick={toggle}><i/>{recording?'Finish recording':'Start recording'}</button></div><div className="takeList">
 {recording&&<p>Recording · {count.toLocaleString()} samples saved</p>}
 {!items.length&&!error&&<p>Start a recording to save raw samples and pipeline output.</p>}
 {items.map(t=><div className="take" key={t.id}><div><strong>{t.source==='simulator'?'Simulator':t.source.toUpperCase()}</strong><small>{new Date(t.started).toLocaleString()} · {t.samples.toLocaleString()} samples</small></div><button onClick={()=>setReplay(t.id)}>Replay</button>{['npy','mat','h5'].map(k=><a key={k} href={'/api/recordings/'+t.id+'/array/'+k} download>{k.toUpperCase()}</a>)}<a href={'/api/recordings/'+t.id+'/settings'} target="_blank" rel="noreferrer">Settings</a><a href={'/api/recordings/'+t.id+'/csv'} download><Download size={14}/>CSV</a></div>)}
 {error&&<p role="alert">{error}</p>}</div>{replay&&<Replay key={replay} id={replay}/>}</section>
}
