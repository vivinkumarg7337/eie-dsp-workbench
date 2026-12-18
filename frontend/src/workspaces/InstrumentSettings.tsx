import {useState} from 'react';

type Cal={gain:number,offset:number,unit:string};
export type InstrumentConfig={host:string,port:number,calibration:Cal[],rf_rate:number,frequency:number,address:number,slave:number,register:string,signed:boolean};
export function instrumentDefaults(kind:string):InstrumentConfig{
 const sdr=kind==='sdr';
 return {host:'127.0.0.1',port:sdr?1234:502,rf_rate:1024000,frequency:100000000,address:0,slave:1,register:'input',signed:false,
  calibration:Array.from({length:2},()=>sdr?{gain:1/128,offset:-127.5/128,unit:'FS'}:{gain:1,offset:0,unit:'counts'})};
}
export function InstrumentSettings({kind,value,change}:{kind:string,value:InstrumentConfig,change:(v:InstrumentConfig)=>void}){
 const sdr=kind==='sdr', names=value.calibration.map((_,i)=>sdr?['I','Q'][i]:'ai'+i);
 const [index,select]=useState(0),[points,setPoints]=useState(['0','0','1','1']),[error,report]=useState('');
 const update=(patch:Partial<InstrumentConfig>)=>change({...value,...patch});
 function calibration(i:number,patch:Partial<Cal>){update({calibration:value.calibration.map((c,j)=>j===i?{...c,...patch}:c)})}
 function fit(){
  const [a,b,c,d]=points.map(Number),gain=(d-b)/(c-a),offset=b-a*gain;
  if(points.some(v=>!v.trim())||!Number.isFinite(gain)||!Number.isFinite(offset)){report('Enter two distinct raw readings and finite reference values.');return}
  calibration(index,{gain,offset});report('');
 }
 return <div><label>Instrument host <input value={value.host} onChange={e=>update({host:e.target.value})}/></label>
 <label>Instrument port <input type="number" value={value.port} onChange={e=>update({port:+e.target.value})}/></label>
 {sdr?<><label>RF sample rate (Hz) <input type="number" value={value.rf_rate} onChange={e=>update({rf_rate:+e.target.value})}/></label>
 <label>Centre frequency (Hz) <input type="number" value={value.frequency} onChange={e=>update({frequency:+e.target.value})}/></label>
 <small>I and Q are averaged over each output interval. Choose an output rate that divides the RF rate.</small></>:
 <><label>Modbus unit ID <input type="number" value={value.slave} onChange={e=>update({slave:+e.target.value})}/></label>
 <label>Register table <select value={value.register} onChange={e=>update({register:e.target.value})}><option value="input">Input registers</option><option value="holding">Holding registers</option></select></label>
 <label>First register (zero-based) <input type="number" value={value.address} onChange={e=>update({address:+e.target.value})}/></label>
 <label>DAQ channels <select value={value.calibration.length} onChange={e=>{const n=+e.target.value;select(0);update({calibration:Array.from({length:n},(_,i)=>value.calibration[i]??{gain:1,offset:0,unit:'counts'})})}}>{Array.from({length:8},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
 <label><input type="checkbox" checked={value.signed} onChange={e=>update({signed:e.target.checked})}/>Signed 16-bit registers</label></>}
 <h3>Sensor calibration</h3><table><thead><tr><th>Channel</th><th>Gain</th><th>Offset</th><th>Output unit</th></tr></thead><tbody>{value.calibration.map((c,i)=><tr key={i}><th>{names[i]}</th>
 {(['gain','offset'] as const).map(k=><td key={k}><input aria-label={names[i]+' '+k} type="number" step="any" value={c[k]} onChange={e=>calibration(i,{[k]:+e.target.value})}/></td>)}
 <td><input aria-label={names[i]+' unit'} value={c.unit} maxLength={24} onChange={e=>calibration(i,{unit:e.target.value})}/></td></tr>)}</tbody></table>
 <details><summary>Two-point calibration</summary><label>Calibration channel <select value={index} onChange={e=>select(+e.target.value)}>{names.map((name,i)=><option key={name} value={i}>{name}</option>)}</select></label>
 {['Raw reading 1','Reference value 1','Raw reading 2','Reference value 2'].map((n,i)=><label key={n}>{n}<input type="number" step="any" value={points[i]} onChange={e=>setPoints(points.map((v,j)=>j===i?e.target.value:v))}/></label>)}
 <button onClick={fit}>Calculate gain and offset</button>{error&&<p role="alert">{error}</p>}</details></div>
}
