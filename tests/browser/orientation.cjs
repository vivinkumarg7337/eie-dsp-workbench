const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('node:fs'),udp=require('node:dgram'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const sender=udp.createSocket('udp4'),probe=udp.createSocket('udp4');
 try{
 await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
 for(const board of ['ESP32-S3','Raspberry Pi 5','Jetson Nano']){
  const p=await browser.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(process.env.EIE_TEST_URL);
  const open=()=>p.locator('.tabbar').getByText('Devices',{exact:true}).click();
  assert.equal(await p.getByText('Filtered',{exact:true}).count(),0);
  await open();
  await p.getByLabel('Board preset').selectOption({label:board});
  const serial=board==='ESP32-S3';
  assert.equal(await p.getByLabel('Transport').inputValue(),serial?'serial':'udp');
  if(serial)await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);
  else await p.getByLabel('UDP port').fill(String(port));
  await p.getByText('Record device',{exact:true}).click();
  await p.getByText('Export device CSV').waitFor();
  for(let i=0;i<=100;i++){
   const roll=Math.PI/6,pitch=Math.PI/9;
   const gravity=[-Math.sin(pitch),Math.sin(roll)*Math.cos(pitch),Math.cos(roll)*Math.cos(pitch)];
   const line=[i,i*10000,...gravity.map(x=>x*9.80665),...gravity.map(x=>x*Math.PI/2)].join(',')+'\n';
   if(serial)fs.writeSync(+process.env.EIE_XYZ_MASTER,line);
   else await new Promise((r,j)=>sender.send(line,port,'127.0.0.1',e=>e?j(e):r()));
   await p.waitForTimeout(10);
  }
  await p.waitForTimeout(200);
  await p.getByText('Stop device',{exact:true}).click();
  const key=await p.getByLabel('Device recording').inputValue();
  await p.reload();await open();await p.getByLabel('Device recording').selectOption(key);
  await p.getByText('Replay device',{exact:true}).click();
  await p.getByText(/Kalman & EKF/).waitFor();
  await p.getByText(/Kalman & EKF/).click();
  await p.getByRole('combobox',{name:'Estimator',exact:true}).selectOption('orientation');
  await p.getByText('Estimate recording',{exact:true}).click();
  await p.getByText('101 samples processed').waitFor();
  await p.getByText('Replay orientation',{exact:true}).click();
  await p.getByText('Relative yaw 90.00°',{exact:true}).waitFor();
  const save=p.waitForEvent('download');
  await p.getByText('Export orientation CSV').click();
  const lines=fs.readFileSync(await (await save).path(),'utf8').trim().split('\n');
  assert.equal(lines.length,102);
  lines.slice(1).forEach((line,i)=>{
   const [time,roll,pitch,yaw,x,y,z,w,missing,reset]=line.split(',').map(Number);
   assert.equal(time,i*10000);assert.equal(missing,0);assert.equal(reset,Number(!i));
   assert(Math.abs(roll-30)<1e-6&&Math.abs(pitch-20)<1e-6&&Math.abs(yaw-.9*i)<1e-6);
   assert(Math.abs(Math.hypot(x,y,z,w)-1)<1e-9);
  });
  assert.deepEqual(errors,[]);console.log(board,'passed');await p.close();
 }
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
