const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('node:fs'),udp=require('node:dgram'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const sender=udp.createSocket('udp4'),probe=udp.createSocket('udp4');
 try{
 await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
 for(const source of ['esp32','udp']){
  const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
  const open=()=>p.locator('.tabbar').getByRole('button',{name:'Devices',exact:true}).click();
  await open();await p.getByLabel('Transport').selectOption(source);
  if(source==='esp32')await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);
  else await p.getByLabel('UDP port').fill(String(port));
  await p.getByText('Record device',{exact:true}).click();
  await p.getByText('Export device CSV').waitFor();
  const axes=[1,2,3,4,5,6];
  for(const seq of [10,11,13]){
   const line=[seq,seq*10000,...axes].join(',')+'\n';
   if(source==='esp32')fs.writeSync(+process.env.EIE_XYZ_MASTER,line);
   else await new Promise((r,j)=>sender.send(line,port,'127.0.0.1',e=>e?j(e):r()));
  }
  await p.getByRole('cell',{name:'6.000',exact:true}).waitFor();await p.waitForTimeout(100);
  await p.getByText('Stop device',{exact:true}).click();
  const key=await p.getByLabel('Device recording').inputValue();await p.reload();await open();
  await p.getByLabel('Device recording').selectOption(key);await p.getByText('Replay device',{exact:true}).click();
  await p.getByRole('cell',{name:'6.000',exact:true}).waitFor();
  const dl=p.waitForEvent('download');await p.getByText('Export device CSV').click();
  const lines=fs.readFileSync(await (await dl).path(),'utf8').trim().split(/\r?\n/);
  assert.ok(lines.shift().includes('gz_lp [rad/s]'));assert.equal(lines.length,3);
  const rows=lines.map(l=>l.split(',').map(Number));
  const w=2*Math.PI*5/100,b0=(1-Math.cos(w))/(2*(1+Math.sin(w)/Math.sqrt(2)));
  rows.forEach((r,i)=>{assert.deepEqual(r.slice(4,10),axes);assert.ok(r[2]>1e12);assert.equal(r[3],i===2?1:0);if(i!==1)axes.forEach((x,j)=>assert.ok(Math.abs(r[10+j]-x*b0)<1e-10))});
  console.log(source,'six channel recording, filtering, gap reset, replay and CSV passed');await p.close();
 }
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
