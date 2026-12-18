import {useRef,useState} from 'react';

type Inventory={variables:Record<string,number[]>,channels:string[],units:string[]};
type Field={name:string,unit:string,choice:string};
const six=['ax','ay','az','gx','gy','gz'];
function columns(shape:number[]){return shape.length===1||shape.includes(1)?1:shape[1]}
function options(inventory:Inventory){
 return Object.entries(inventory.variables).flatMap(([name,shape])=>Array.from({length:columns(shape)},(_,i)=>({
  value:JSON.stringify([name,i]),label:columns(shape)===1?name:`${name}(:, ${i+1})`
 })));
}
async function send(path:string,file:File,mapping?:unknown){
 const headers:Record<string,string>={'Content-Type':'application/octet-stream'};
 if(mapping)headers['x-imu-mapping']=JSON.stringify(mapping).replace(/[^\x20-\x7E]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 const response=await fetch('/api/mat/'+path,{method:'POST',headers,body:file});
 const result=await response.json();if(!response.ok)throw Error(result.detail||'MAT operation failed');return result;
}
export function MatExchange({take,busy,onImport}:{take:string,busy:boolean,onImport:(key:string)=>void}){
 const [file,setFile]=useState<File|null>(null),[inv,inventory]=useState<Inventory|null>(null);
 const [fields,setFields]=useState<Field[]>([]),[time,setTime]=useState(''),[timeUnit,setTimeUnit]=useState('us');
 const [message,report]=useState(''),[working,work]=useState(false);
 const version=useRef(0);
 async function inspect(f:File|undefined){
  const id=++version.current;setFile(f??null);inventory(null);report('');if(!f)return;
  work(true);
  try{
   const data:Inventory=await send('inspect',f);if(version.current!==id)return;
   const choices=options(data);
   const names=data.channels.length?data.channels:six;
   const grid=Object.entries(data.variables).find(([,s])=>columns(s)===names.length);
   setFields(names.map((name,i)=>({name,unit:data.units[i]??(name.startsWith('a')?'m/s²':'rad/s'),
    choice:data.variables[name]?JSON.stringify([name,0]):grid?JSON.stringify([grid[0],i]):''})));
   const clock=choices.find(c=>c.label==='device_time_us')??choices.find(c=>/^time(_s)?$/.test(c.label));
   setTime(clock?.value??'');setTimeUnit(clock&&clock.label!=='device_time_us'?'s':'us');inventory(data);
  }catch(e){if(id===version.current)report(String(e))}finally{if(id===version.current)work(false)}
 }
 function edit(i:number,patch:Partial<Field>){setFields(old=>old.map((f,k)=>k===i?{...f,...patch}:f))}
 async function save(){
  if(!file)return;work(true);report('');
  try{
   const result=await send('import',file,{time:JSON.parse(time),timeUnit,channels:fields.map(f=>({name:f.name,unit:f.unit,ref:JSON.parse(f.choice)}))});
   onImport(result.key);report(`Imported ${result.samples} samples`);
  }catch(e){report(String(e))}finally{work(false)}
 }
 const choices=inv?options(inv):[];
 const menu=<><option value="">Choose variable</option>{choices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</>;
 return <section className="card insbody"><h3>MATLAB data exchange</h3>
 {take&&<a href={'/api/mat/device/'+take} download>Export device MAT</a>}
 <fieldset disabled={busy||working}><label>Import MAT file <input type="file" accept=".mat" onChange={e=>void inspect(e.target.files?.[0])}/></label>
 {inv&&<><label>Device timestamp variable <select value={time} onChange={e=>setTime(e.target.value)}>{menu}</select></label>
 <label>Timestamp unit <select value={timeUnit} onChange={e=>setTimeUnit(e.target.value)}><option value="us">µs</option><option value="ms">ms</option><option value="s">s</option></select></label>
 <table><thead><tr><th>Channel</th><th>MAT variable or column</th><th>Unit</th></tr></thead><tbody>
 {fields.map((f,i)=><tr key={f.name}><th>{f.name}</th><td><select aria-label={f.name+' variable'} value={f.choice} onChange={e=>edit(i,{choice:e.target.value})}>{menu}</select></td>
 <td><input aria-label={f.name+' unit'} value={f.unit} maxLength={32} onChange={e=>edit(i,{unit:e.target.value})}/></td></tr>)}</tbody></table>
 <button disabled={!time||fields.some(f=>!f.choice||!f.unit.trim())} onClick={save}>Import as device recording</button></>}
 </fieldset>{message&&<p role="status">{message}</p>}</section>
}
