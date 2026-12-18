import {useEffect,useState} from 'react';
import {Command,SunMoon,Columns2} from 'lucide-react';
export function Commands({go}:{go:(name:string)=>void}){
 const [open,setOpen]=useState(false),[q,search]=useState('');
 const [light,setLight]=useState(()=>localStorage.getItem('eie.theme')==='light');
 const [stack,setStack]=useState(()=>localStorage.getItem('eie.layout')==='stacked');
 useEffect(()=>{document.documentElement.classList.toggle('lightMode',light);localStorage.setItem('eie.theme',light?'light':'dark')},[light]);
 useEffect(()=>{document.documentElement.classList.toggle('stackedLayout',stack);localStorage.setItem('eie.layout',stack?'stacked':'split')},[stack]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search('');setOpen(v=>!v)}if(e.key==='Escape')setOpen(false)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[]);
 const tabs=['Workspace','Analysis','Pipeline','Hardware','Recordings','Experiments','Code','Engines','Labs','Deploy'].filter(k=>k.toLowerCase().includes(q.toLowerCase()));
 function select(k:string){go(k);setOpen(false)}
 return <><button title="Command palette (Ctrl+K)" aria-label="Command palette" onClick={()=>{search('');setOpen(true)}}><Command size={14}/></button>{open&&<div className="overlay" onClick={()=>setOpen(false)}><section className="modal card detail" role="dialog" aria-label="Commands" onClick={e=>e.stopPropagation()}><input autoFocus aria-label="Search commands" placeholder="Find workspace…" value={q} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&tabs[0])select(tabs[0])}}/><div className="palette">{tabs.map(k=><button onClick={()=>select(k)} key={k}>{k}</button>)}</div><div className="codeActions"><button onClick={()=>setLight(!light)}><SunMoon size={14}/>{light?'Dark theme':'Light theme'}</button><button onClick={()=>setStack(!stack)}><Columns2 size={14}/>{stack?'Split plots':'Stack plots'}</button></div></section></div>}</>
}
