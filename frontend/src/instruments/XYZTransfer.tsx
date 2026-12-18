type Props={bins:number[][]};

function LogPlot({bins,index,label,color}:{bins:number[][],index:number,label:string,color:string}){
 const positive=bins.slice(1),values=positive.map(b=>b[index]).filter(Number.isFinite);
 const lo=Math.min(0,...values),hi=Math.max(lo+1,0,...values);
 const fx=(hz:number)=>60+330*Math.log(hz/positive[0][0])/Math.log(positive[positive.length-1][0]/positive[0][0]);
 let move=true,path='';
 for(const row of positive){
  if(!Number.isFinite(row[index])){move=true;continue}
  path+=(move?'M':'L')+fx(row[0])+','+(120-100*(row[index]-lo)/(hi-lo))+' ';
  move=false;
 }
 return <figure style={{margin:0}}><figcaption>{label}</figcaption><svg role="img" aria-label={label} viewBox="0 0 410 155" style={{width:'100%',background:'#151d31'}}>
 {[0,.5,1].map(t=><g key={t}><line x1="60" x2="390" y1={120-100*t} y2={120-100*t} stroke="#344058"/><text x="55" y={124-100*t} textAnchor="end" fill="#adbace" fontSize="11">{Number((lo+t*(hi-lo)).toPrecision(3))}</text></g>)}
 {[positive[0],positive[Math.floor(Math.sqrt(positive.length))-1],positive[positive.length-1]].map(row=><text key={row[0]} x={fx(row[0])} y="140" textAnchor="middle" fill="#adbace" fontSize="11">{Number(row[0].toPrecision(3))} Hz</text>)}
 <path d={path} fill="none" stroke={color} strokeWidth="2"/></svg></figure>
}

export function XYZTransfer({bins}:{bins:number[][]}){
 return <details><summary>Transfer function, Bode and group delay</summary>
 <p>H1 estimate · response / reference · logarithmic frequency axis. Use coherence to judge the estimate at each frequency.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,250px),1fr))',gap:12}}>
 {['Bode magnitude (dB)','Unwrapped phase (°)','Group delay (ms)'].map((label,i)=><LogPlot key={label} bins={bins} index={i+3} label={label} color={['#38dae0','#c39aff','#ffba61'][i]}/>)}</div>
 <details><summary>Transfer bins</summary><table aria-label="Transfer bins"><thead><tr>{['Hz','Real H1','Imag H1','dB','Phase (°)','Delay (ms)'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{bins.map(row=><tr key={row[0]}>{row.map((x,i)=><td key={i}>{Number.isFinite(x)?Number(x.toPrecision(9)):'—'}</td>)}</tr>)}</tbody></table></details></details>
}
