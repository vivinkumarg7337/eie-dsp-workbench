const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('fs'),udp=require('dgram'),assert=require('assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const align=process.env.EIE_TEST_ALIGNMENT==='1';
 const tick=(seq,dt)=>seq*dt+(align&&dt===20000?500000+seq*2+(seq===1?1:0):0);
 const sender=udp.createSocket('udp4'),probe=udp.createSocket('udp4');await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
 try{
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=async()=>{await p.locator('.tabbar').getByText('Devices',{exact:true}).click();await p.getByText('Multi-device session',{exact:true}).click()};
 await open();
 await p.getByLabel('Device ID').fill('motor');await p.getByLabel('Transport').selectOption('esp32');await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);await p.getByText('Add configured device').click();
 await p.getByLabel('Device ID').fill('base');await p.getByLabel('Transport').selectOption('udp');await p.getByLabel('UDP port').fill(String(port));await p.getByLabel('Sample rate (Hz)').fill('50');await p.getByText('Add configured device').click();await p.getByText('Record session').click();
 const track=id=>p.getByRole('region',{name:id+' session track'});
 for(const id of ['base','motor'])await track(id).getByText(/^Recording/).waitFor();
 function line(seq,dt){return [seq,tick(seq,dt),...Array.from({length:6},(_,i)=>seq+i)].join(',')+'\n'}
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const send=seq=>new Promise((r,j)=>sender.send(line(seq,20000),port,'127.0.0.1',e=>e?j(e):r()));
 for(let seq=0;seq<6;seq++){fs.writeSync(+process.env.EIE_XYZ_MASTER,line(seq,10000));if(seq%2===0)await send(seq/2);await pause(10)}
 await track('motor').getByText(/6 samples/).waitFor();fs.closeSync(+process.env.EIE_XYZ_MASTER);
 await track('motor').getByText(/^Disconnected/).waitFor();
 for(const seq of [3,5,6]){await send(seq);await pause(20)}
 await track('base').getByText(/6 samples · 1 missing/).waitFor();
 await p.getByText('Stop session',{exact:true}).click();const key=await p.getByLabel('Saved session').inputValue();
 await p.reload();await open();await p.getByLabel('Saved session').selectOption(key);
 const original=await (await p.request.get(process.env.EIE_TEST_URL+'/api/device-sessions/'+key+'/csv')).text();
 if(align){
  await p.getByText('Clock alignment',{exact:true}).click();await p.getByLabel('Reference clock').selectOption('motor');
  await p.getByLabel('Matched events').fill('base,0,0,fit\nbase,4,2,fit\nbase,2,1,check');
  await p.getByText('Calibrate clocks',{exact:true}).click();await p.getByRole('table',{name:'Clock alignment report'}).waitFor();
  const result=await (await p.request.get(process.env.EIE_TEST_URL+'/api/device-sessions/'+key+'/alignment')).json();
  const model=result.fit.models.base;assert.ok(Math.abs(model.drift_ppm-100)<1e-6);assert.equal(model.offset_us,-500000);assert.ok(model.fit.rms_us<1e-7);assert.ok(Math.abs(model.check.rms_us-1/1.0001)<1e-7);
  const persisted=await (await p.request.get(process.env.EIE_TEST_URL+'/api/device-sessions/'+key+'/replay?aligned=true')).text();
  const events=persisted.trim().split('\n').slice(1).map(l=>JSON.parse(l));
  assert.equal(events.length,12);events.forEach((e,i)=>{assert.ok(i===0||e.timeline_us>=events[i-1].timeline_us);assert.equal(e.row[1],tick(e.row[0],e.device==='base'?20000:10000))});
 }
 await p.getByText('Replay session',{exact:true}).click();
 await p.getByText(/^Replay complete/).waitFor();
 await track('motor').getByText(/Disconnected.*6 samples · 0 missing/).waitFor();
 await track('base').getByText(/6 samples · 1 missing/).waitFor();
 const download=p.waitForEvent('download');await p.getByText('Export session CSV').click();
 const lines=fs.readFileSync(await (await download).path(),'utf8').trim().split(/\r?\n/),header=lines.shift().split(',');
 assert.equal(lines.length,12);const seqs={motor:[],base:[]};let previous=0;const rawRows=original.trim().split(/\r?\n/).slice(1).map(l=>l.split(','));
 for(const line of lines){const row=line.split(','),id=row[0],seq=+row[1];seqs[id].push(seq);assert.equal(+row[2],tick(seq,id==='motor'?10000:20000));const clock=align?+row[5]:+row[3];assert.ok(clock>=previous);previous=clock;
 if(align){const raw=rawRows.find(r=>r[0]===id&&+r[1]===seq);assert.deepEqual([...row.slice(0,5),...row.slice(6)],raw);assert.ok(Math.abs(clock-seq*(id==='base'?20000:10000))<=1.001)}assert.equal(+row[4],id==='base'&&seq===5?1:0);
 for(const [j,c] of ['ax','ay','az','gx','gy','gz'].entries()){const col=header.indexOf(id+'.'+c+' ['+(j<3?'m/s²':'rad/s')+']');assert.equal(+row[col],seq+j);assert.equal(row[header.indexOf((id==='base'?'motor':'base')+'.'+c+' ['+(j<3?'m/s²':'rad/s')+']')],'')}}
 assert.deepEqual(seqs,{motor:[0,1,2,3,4,5],base:[0,1,2,3,5,6]});
 if(align)console.log('Recovered +500000 us device offset and +100 ppm drift; held-out error 0.99990001 us; aligned replay and CSV preserved all original fields');
 console.log('100 Hz virtual UART disconnected; 50 Hz UDP continued; replay after reload and 12 native-rate CSV rows verified')
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
