import {ShotReview} from '../instruments/SingleShot';
import {useEffect,useState} from 'react';
import {Instrument,Series} from './engineering/Instrument';
type Page={total:number,start:number,rows:number[][],fs:number};
export function Replay({id}:{id:string}){
 const [page,setPage]=useState<Page|null>(null),[start,seek]=useState(0),[speed,rate]=useState(1),[playing,play]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let active=true;fetch('/api/recordings/'+id+'/window?size=512&start='+start).then(async r=>{if(!r.ok)throw Error('Cannot read recording');const data=await r.json();if(active){setPage(data);setError('')}}).catch(e=>{if(active){setError(String(e));play(false)}});return()=>{active=false}},[id,start]);
 useEffect(()=>{if(!playing||!page||page.start!==start)return;const next=start+page.rows.length;if(next>=page.total){play(false);return}const first=page.rows[0][1],last=page.rows[page.rows.length-1][1];const t=setTimeout(()=>seek(next),Math.max(10,(last-first+1/page.fs)*1000/speed));return()=>clearTimeout(t)},[page,playing,speed,start]);
 const segments:Series[]=[];
 if(page)for(const [name,j] of [['Raw',2],['Output',3]] as const){let part:Series={name,x:[],y:[],mode:'line'};for(const row of page.rows){if(row[4]&&part.x.length){segments.push(part);part={name:'',x:[],y:[],mode:'line'}}part.x.push(row[1]);part.y.push(row[j])}if(part.x.length)segments.push(part)}
 return <div className="computeBody"><ShotReview key={id} id={id}/><div className="libraryFields"><button disabled={!page?.total} onClick={()=>{if(!playing&&page&&start+page.rows.length>=page.total)seek(0);play(!playing)}}>{playing?'Pause replay':'Play replay'}</button><label>Replay speed<select value={speed} onChange={e=>rate(+e.target.value)}>{[.25,.5,1,2,4].map(v=><option key={v} value={v}>{v}×</option>)}</select></label><label>Sample offset<input aria-label="Sample offset" type="range" min={0} max={Math.max(0,(page?.total||1)-1)} value={start} onChange={e=>{play(false);seek(+e.target.value)}}/></label></div>{segments.length>0&&<Instrument data={{title:'Recorded window',xlabel:'Recorded time (s)',ylabel:'Amplitude (a.u.)',log:false,series:segments}}/>}{error&&<p role="alert">{error}</p>}</div>
}
