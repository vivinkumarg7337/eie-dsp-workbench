const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const net=require('node:net'),fs=require('node:fs'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const listen=async handler=>{const srv=net.createServer(handler);await new Promise(r=>srv.listen(0,'127.0.0.1',r));return srv};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const sockets=[],faults=[],observations=new Map();
 const scans=720,stride=256,rf=256000,rate=1000;
 const sdr=await listen(s=>{
  sockets.push(s);s.on('error',()=>{});s.write(Buffer.from('RTL0'));s.write(Buffer.alloc(8));
  let commands=Buffer.alloc(0),started=false;
  s.on('data',async b=>{commands=Buffer.concat([commands,b]);if(started||commands.length<10)return;started=true;
   try{
    assert.deepEqual([commands[0],commands.readUInt32BE(1),commands[5],commands.readUInt32BE(6)],[2,rf,1,91500000]);
    const data=Buffer.alloc(2*scans*stride);
    for(let i=0;i<scans*stride;i++){const k=Math.floor(i/stride);data[2*i]=20+(k%160)+(i%2);data[2*i+1]=200-(k%160)-(i%2)}
    for(let j=0;j<data.length;j+=8191){s.write(data.subarray(j,j+8191));await delay(1)}
    s.end();
   }catch(e){faults.push(String(e));s.destroy()}
  })
 });
 const daq=await listen(s=>{
  sockets.push(s);s.on('error',()=>{});let buf=Buffer.alloc(0),n=0;
  s.on('data',async b=>{buf=Buffer.concat([buf,b]);if(buf.length<12)return;
   try{const q=buf.subarray(0,12);buf=buf.subarray(12);
    assert.deepEqual([q.readUInt16BE(2),q.readUInt16BE(4),q[6],q[7],q.readUInt16BE(8),q.readUInt16BE(10)],[0,6,3,3,16,3]);
    const seq=q.readUInt16BE(0),values=[-300+n,1000+n*3,25000-n];n++;
    if(n===5)await delay(110);
    const res=Buffer.alloc(15);q.copy(res,0,0,7);res.writeUInt16BE(9,4);res[7]=3;res[8]=6;
    values.forEach((v,j)=>res.writeInt16BE(v,9+2*j));
    observations.set(seq,{values,ns:process.hrtime.bigint()});s.write(res);
   }catch(e){faults.push(String(e));s.destroy()}
  })
 });
 try{
  const p=await browser.newPage();p.setDefaultTimeout(10000);
  const open=()=>p.locator('.tabbar').getByRole('button',{name:'Devices',exact:true}).click();
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await p.goto(process.env.EIE_TEST_URL);await open();
  for(const kind of ['sdr','daq']){
   const radio=kind==='sdr',srv=radio?sdr:daq;
   await p.getByLabel('Transport').selectOption(kind);
   await p.getByLabel('Instrument port').fill(String(srv.address().port));
   await p.getByLabel('Device ID').fill(kind+'-fixture');
   await p.getByLabel('Sample rate (Hz)',{exact:true}).fill(radio?'1000':'40');
   if(radio){
    await p.getByLabel('RF sample rate').fill(String(rf));await p.getByLabel('Centre frequency').fill('91500000');
    await p.getByText('Two-point calibration',{exact:true}).click();
    for(const [name,value] of [['Raw reading 1','20'],['Reference value 1','0'],['Raw reading 2','40'],['Reference value 2','5']])await p.getByLabel(name).fill(value);
    await click('Calculate gain and offset');assert.equal(await p.getByLabel('I gain',{exact:true}).inputValue(),'0.25');
    await p.getByLabel('I unit',{exact:true}).fill('V');
   }else{
    await p.getByLabel('DAQ channels').selectOption('3');await p.getByLabel('Signed 16-bit registers').check();
    await p.getByLabel('Modbus unit ID').fill('3');await p.getByLabel('Register table').selectOption('holding');await p.getByLabel('First register').fill('16');
    await p.getByLabel('ai0 gain').fill('0.125');await p.getByLabel('ai0 offset').fill('10');await p.getByLabel('ai0 unit').fill('kPa');
   }
   if(radio)await p.evaluate(()=>{
    const send=WebSocket.prototype.send;
    WebSocket.prototype.send=function(data){
     if(this.url.includes('source=sdr')&&data==='next'){setTimeout(()=>{if(this.readyState===1)send.call(this,data)},400);return}
     return send.call(this,data);
    };
   });
   await click('Record device');await p.getByText('Export device CSV',{exact:true}).waitFor();
   if(radio){await p.getByText(/SDR stream ended/).waitFor()}else{
    await p.waitForFunction(()=>{const m=document.body.innerText.match(/(\d+) scans recorded/);return m&&+m[1]>=12});
    await click('Stop device');
   }
   const key=await p.getByLabel('Device recording').inputValue();
   const fetchCsv=async()=>{const dl=p.waitForEvent('download');await p.getByText('Export device CSV',{exact:true}).click();return fs.readFileSync(await (await dl).path(),'utf8')};
   const original=await fetchCsv();
   const lines=original.trim().split(/\r?\n/),header=lines.shift();
   const rows=lines.map(l=>l.split(',').map(Number));
   const meta=await (await p.request.get(process.env.EIE_TEST_URL+'/api/xyz/devices/'+key+'/metadata')).json();
   assert.equal(meta.source,kind);assert(header.includes(radio?'I [V]':'ai0 [kPa]'));
   let timing=0,valueError=0;
   if(radio)assert.equal(rows.length,scans);else{assert(rows.length>=12);assert(rows.some(r=>r[3]>0))}
   for(const [i,row] of rows.entries()){
    const [seq,t,arrival,gap]=row;
    assert(arrival>1e12);
    const raw=radio?[20.5+i%160,199.5-i%160]:observations.get(seq).values;
    if(radio){assert.equal(seq,i);assert.equal(gap,0);assert.equal(t,Math.floor((i*stride+(stride-1)/2)*1e6/rf))}
    else{
     if(i)assert.equal(gap,seq-rows[i-1][0]-1);
     const expected=Number(observations.get(seq).ns-observations.get(rows[0][0]).ns)/1000;
     timing=Math.max(timing,Math.abs((t-rows[0][1])-expected));
    }
    raw.forEach((v,j)=>{
     assert.equal(row[4+raw.length+j],v);
     const want=radio?(j===0?.25*v-5:(v-127.5)/128):(j===0?.125*v+10:v);
     valueError=Math.max(valueError,Math.abs(row[4+j]-want));
    });
   }
   assert(valueError<1e-10);assert(timing<25000);
   await p.reload();await open();await p.getByLabel('Device recording').selectOption(key);await click('Replay device');
   await p.locator('button:enabled').filter({hasText:/^Replay device$/}).waitFor();
   await p.getByRole('cell',{name:rows.at(-1)[4].toFixed(3),exact:true}).first().waitFor();
   assert.equal(await fetchCsv(),original);
   const dl=p.waitForEvent('download');await p.getByText('Export device MAT',{exact:true}).click();
   const matPath=await (await dl).path();
   execFileSync('.venv/bin/python',['-c',`import sys,io,json,numpy as np
from scipy.io import loadmat
from scipy.signal import butter,sosfilt
m=loadmat(sys.argv[1]); table=np.loadtxt(io.StringIO(sys.stdin.read()),delimiter=',',skiprows=1,ndmin=2)
info=json.loads(m['workbench_info'].item()); names=info['channels']; n=len(info['instrument']['calibration'])
for i,k in enumerate(['seq','device_time_us','host_arrival_us','missing_before']+names): np.testing.assert_allclose(m[k].ravel(),table[:,i],rtol=1e-14,atol=1e-12)
for k in ['seq','device_time_us','host_arrival_us','missing_before']: assert m[k].dtype==np.int64
for k in names[:n]:
 spans=np.split(m[k].ravel(),np.flatnonzero(m['missing_before'].ravel()[1:])+1)
 expected=np.concatenate([sosfilt(butter(2,5,fs=info['sample_rate'],output='sos'),x) for x in spans])
 np.testing.assert_allclose(expected,m[k+'_lp'].ravel(),rtol=1e-11,atol=1e-11)
assert [x.item() for x in m['channel_units'].flat]==info['units']`,matPath],{input:original});
   console.log(kind,{rows:rows.length,maxCalibrationError:valueError,maxRelativeTimingErrorUs:timing,missed:rows.reduce((a,r)=>a+r[3],0)});
  }
  assert.deepEqual(faults,[]);
 }finally{for(const s of sockets)s.destroy();sdr.close();daq.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
