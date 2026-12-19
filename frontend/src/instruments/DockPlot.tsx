import {ReactNode,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {GripVertical,ExternalLink} from 'lucide-react';
import type {Layout} from '../workspaces/ProjectTools';

export function DockPlot({name,scope,layout,set,children}:{name:string,scope:boolean,layout:Layout,set:(l:Layout)=>void,children:ReactNode}){
 const [host]=useState(()=>document.createElement('div'));
 const slot=useRef<HTMLDivElement>(null),popup=useRef<Window|null>(null);
 const [floating,float]=useState(false),[message,notify]=useState('');
 const sizeKey=scope?'scopeHeight':'fftHeight';
 useLayoutEffect(()=>{slot.current?.append(host);return ()=>host.remove()},[host]);
 useEffect(()=>()=>{popup.current?.close()},[]);
 function dock(){
  slot.current?.append(host);const win=popup.current;popup.current=null;
  if(win&&!win.closed)win.close();
  float(false);
 }
 function detach(){
  const win=window.open('','','popup,width=800,height=520');
  if(!win){notify('Allow pop-ups to detach this plot.');return}
  popup.current=win;notify('');win.document.title=name+' · EIE DSP';
  document.querySelectorAll('style,link[rel="stylesheet"]').forEach(el=>win.document.head.append(el.cloneNode(true)));
  win.document.documentElement.className=document.documentElement.className;
  win.document.body.className='app detachedPlot';
  win.document.body.append(host);float(true);
  win.addEventListener('pagehide',()=>{if(popup.current===win){popup.current=null;slot.current?.append(host);float(false)}},{once:true});
 }
 return <section className="dockPlot" style={{'--instrument-height':layout[sizeKey]?layout[sizeKey]+'px':undefined} as React.CSSProperties}
 onDragOver={e=>{if(e.dataTransfer.types.includes('application/eie-plot'))e.preventDefault()}}
 onDrop={e=>{const from=e.dataTransfer.getData('application/eie-plot');if(from&&from!==name){e.preventDefault();set({...layout,spectrumFirst:!layout.spectrumFirst})}}}>
 <div className="dockBar"><button draggable aria-label={'Move '+name} title="Drag onto the other plot to swap positions" onDragStart={e=>e.dataTransfer.setData('application/eie-plot',name)}><GripVertical size={14}/>Move</button>
 <button aria-label={(floating?'Dock ':'Detach ')+name} onClick={floating?dock:detach}><ExternalLink size={14}/>{floating?'Dock':'Detach'}</button></div>
 <div ref={slot}/>{createPortal(children,host)}{floating&&<p>{name} is open in a separate window.</p>}{message&&<p role="status">{message}</p>}
 <label className="plotHeight">Height<input aria-label={name+' height'} type="range" min="160" max="640" step="10" value={layout[sizeKey]??260} onChange={e=>set({...layout,[sizeKey]:+e.target.value})}/></label></section>
}
