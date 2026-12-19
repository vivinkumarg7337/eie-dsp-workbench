const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict'), fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox','--use-fake-device-for-media-stream']});
 try{
  const ctx=await browser.newContext({permissions:['camera'],ignoreHTTPSErrors:true});
  const p=await ctx.newPage(),phone=await ctx.newPage(),errors=[];
  for(const page of [p,phone]){
   page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  }
  await p.goto(process.env.EIE_TEST_URL);
  const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
  await p.locator('.tabbar').getByText('Devices',{exact:true}).click();
  await click(p,'Phone sensors');await click(p,'Record device');await click(p,'Pair phone IMU');
  await phone.addInitScript(()=>{window.DeviceMotionEvent=class extends Event {static async requestPermission(){return 'granted'}}});
  await phone.goto(await p.getByLabel('IMU pairing link').inputValue());
  await click(phone,'Send motion');
  await phone.getByText('Phone connected').waitFor();
  await phone.evaluate(()=>{
   for(let i=0;i<30;i++){
    const event=new Event('devicemotion');
    Object.defineProperties(event,{timeStamp:{value:100+i*10},accelerationIncludingGravity:{value:{x:i===15?10:0,y:1,z:9.8}},rotationRate:{value:{beta:90,gamma:0,alpha:0}}});
    dispatchEvent(event);
   }
  });
  await click(phone,'Open camera');await click(phone,'Send snapshot');
  await p.getByText('Snapshot received').waitFor();
  await p.getByLabel('Image filter').selectOption('Edges');
  await p.getByText('Download PNG').waitFor();
  const png=p.waitForEvent('download');await p.getByText('Download PNG').click();
  const data=fs.readFileSync(await (await png).path());assert.equal(data.readUInt32BE(16),320);assert.equal(data.readUInt32BE(20),240);
  await click(phone,'Disconnect');await click(p,'Stop device');
  await p.getByText('OpenCV · sensor smoothing').click();
  await p.getByLabel('Sensor filter').selectOption('Moving average');
  await click(p,'Smooth recording');
  const csv=p.waitForEvent('download');await click(p,'Export smoothed CSV');
  const rows=fs.readFileSync(await (await csv).path(),'utf8').trim().split('\n').slice(1).map(line=>line.split(',').map(Number));
  assert.equal(rows.length,30);assert.equal(rows[15][1],10);assert.equal(rows[15][2],2);
  assert.deepEqual(errors,[]);console.log('PASS paired IMU, camera, OpenCV PNG and 30 sensor rows with impulse smoothing');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
