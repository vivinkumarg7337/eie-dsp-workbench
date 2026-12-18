const assert=require('node:assert/strict');
const dgram=require('node:dgram');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const sender=dgram.createSocket('udp4'),probe=dgram.createSocket('udp4');
 try{
  await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
  const p=await browser.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>console.error(e));await p.goto(process.env.EIE_TEST_URL);
  await p.locator('.tabbar').getByRole('button',{name:'Devices',exact:true}).click();
  await p.getByLabel('Transport').selectOption('udp');await p.getByLabel('UDP port').fill(String(port));
  await p.getByRole('button',{name:'Record device',exact:true}).click();
  await p.getByText('Export device CSV',{exact:true}).waitFor();
  for(let i=0;i<512;i++){
   const seq=i+(i>=256?3:0);
   const x=Array.from({length:6},(_,j)=>Math.sin(seq*(j+1)*.07)+(j+1)*.2);
   if(i===511)x[5]=9.125;
   await new Promise((r,j)=>sender.send([seq,10000*seq,...x].join(','),port,'127.0.0.1',e=>e?j(e):r()));
   if(i%32===0)await p.waitForTimeout(25);
  }
  await p.getByRole('cell',{name:'9.125',exact:true}).waitFor();
  await p.getByRole('button',{name:'Stop device',exact:true}).click();
  await p.getByText('Six-axis engine comparison',{exact:true}).click();
  await p.getByLabel('gx node engine').selectOption('scipy');
  async function compare(){
   const pending=p.waitForResponse(r=>r.url().includes('/api/matlab/device/'));
   await p.getByRole('button',{name:'Compare recording with SciPy'}).click();
   const r=await pending;assert.equal(r.status(),200);return r.json();
  }
  const initial=await (await p.request.get(process.env.EIE_TEST_URL+'/api/matlab/session')).json();
  const result=await compare();assert.equal(result.samples,512);assert.equal(result.resets,1);
  assert(result.rows.every(r=>r.scipy_ms>0&&r.scipy_p95>=r.scipy_ms));
  if(initial.available){
   assert(!result.failure,result.failure);assert(result.session_id);
   for(const r of result.rows.filter(r=>r.engine==='matlab'))assert(r.max_error<1e-10&&r.rms_error<1e-10&&r.ms>0);
   await p.getByLabel('gx node engine').selectOption('matlab');const again=await compare();assert.equal(again.session_id,result.session_id);assert(again.rows.every(r=>r.max_error<1e-10));
   await p.request.delete(process.env.EIE_TEST_URL+'/api/matlab/session');
  }else{
   assert(result.failure.includes('licensed MATLAB'));assert(!result.session_id);
   assert(result.rows.filter(r=>r.engine==='matlab').every(r=>r.ms===undefined&&r.max_error===undefined));
   assert.equal((await p.request.post(process.env.EIE_TEST_URL+'/api/matlab/session')).status(),503);
  }
  console.log('Recorded comparison',JSON.stringify(result));
  const download=p.waitForEvent('download');await p.getByText('Export device MAT',{exact:true}).click();
  const path=await (await download).path();
  console.log(execFileSync('.venv/bin/python',['tests/browser/imu_kernel_check.py',path],{encoding:'utf8'}));
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
