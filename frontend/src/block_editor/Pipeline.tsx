import {useState} from 'react';
import {Activity,ArrowLeft,ArrowRight,Check,GripVertical,ListFilter,Plus,Radio,Trash2,Waypoints} from 'lucide-react';
import {Block,Config} from '../stores/model';
const labels={filter:'Filter',gain:'Gain',offset:'Offset',rectify:'Rectifier'};
type Props={sourceName?:string,config:Config,locked:boolean,apply:(blocks:Block[])=>void};
export function Pipeline({sourceName,config,locked,apply}:Props){
 const [blocks,setBlocks]=useState(config.blocks),[selected,select]=useState(0),[kind,setKind]=useState<Block['kind']>('filter');
 const [drag,setDrag]=useState<number|null>(null);
 const block=blocks[selected];
 function move(from:number,to:number){
  if(from===to||to<0||to>=blocks.length)return;
  const next=[...blocks];next.splice(to,0,next.splice(from,1)[0]);setBlocks(next);select(to);
 }
 const valid=blocks.every(b=>Number.isFinite(b.value)&&Math.abs(b.value)<=1000);
 const changed=JSON.stringify(blocks)!==JSON.stringify(config.blocks);
 return <section className="card editor"><div className="cardhead"><span className="iconbox"><Waypoints size={16}/></span><h3>Pipeline editor</h3><small className="end">{changed?'Unapplied edits':'Applied chain'}</small></div>
 <div className="palette"><select aria-label="Block type" value={kind} onChange={e=>setKind(e.target.value as Block['kind'])}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button disabled={blocks.length>=12||(kind==='filter'&&blocks.some(b=>b.kind==='filter'))} onClick={()=>{select(blocks.length);setBlocks([...blocks,{kind,value:kind==='offset'?0:1}])}}><Plus size={14}/>Add block</button></div>
 <div className="graph"><div className="endpoint"><Radio size={19}/><b>{sourceName||config.source.toUpperCase()}</b></div>
 {blocks.map((b,i)=><div className="stage" key={i}><ArrowRight size={15}/><button draggable onDragStart={()=>setDrag(i)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag!==null)move(drag,i);setDrag(null)}} onDragEnd={()=>setDrag(null)} className={selected===i?'chosen':''} onClick={()=>select(i)} aria-label={'Select '+labels[b.kind]+' block '+(i+1)}><GripVertical size={12}/><b>{labels[b.kind]}</b><small>{b.kind==='filter'?config.bypass?'Bypassed':config.filter:b.kind==='rectify'?'abs(x)':b.value}</small></button></div>)}
 <ArrowRight size={15}/><div className="endpoint"><Activity size={19}/><b>Output</b><small>Scope + FFT</small></div></div>
 <div className="editstrip">{block&&<><strong>{labels[block.kind]}</strong>{['gain','offset'].includes(block.kind)&&<label>Value <input aria-label="Block value" type="number" step="any" value={Number.isFinite(block.value)?block.value:''} onChange={e=>setBlocks(blocks.map((b,i)=>i===selected?{...b,value:e.target.valueAsNumber}:b))}/></label>}{block.kind==='filter'&&<small>Uses inspector settings</small>}<button aria-label="Move block left" disabled={!selected} onClick={()=>move(selected,selected-1)}><ArrowLeft size={14}/></button><button aria-label="Move block right" disabled={selected===blocks.length-1} onClick={()=>move(selected,selected+1)}><ArrowRight size={14}/></button><button aria-label="Remove selected block" onClick={()=>{setBlocks(blocks.filter((_,i)=>i!==selected));select(Math.max(0,selected-1))}}><Trash2 size={14}/></button></>}<button className="applyChain" disabled={locked||!changed||!valid} onClick={()=>apply(blocks)}><Check size={14}/>Apply pipeline</button></div>
 {!valid&&<p className="error">Use a block value from −1000 to 1000.</p>}
 </section>
}
