const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1500,height:1000}});
  p.setDefaultTimeout(8000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(process.env.EIE_TEST_URL);
  await p.getByText('Scope and FFT idle').waitFor();
  assert.equal(await p.locator('.plotrow').count(),0);
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await p.getByLabel('Board preset').selectOption({label:'ESP32-S3'});
  await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);
  await click('Connect board');
  let seq=0;
  const timer=setInterval(()=>{
   let lines='';
   for(let j=0;j<20;j++,seq++)lines+=[seq,seq*1000,Math.sin(2*Math.PI*seq/5)].join(',')+'\n';
   fs.writeSync(+process.env.EIE_XYZ_MASTER,lines);
  },20);
  try{
   await p.locator('.deviceReadout').getByText(/[1-9]\d* received/).waitFor();
   await p.locator('.plotrow').waitFor();
   await click('Add block');await click('Apply pipeline');
   await p.getByText('Output FFT',{exact:true}).waitFor();
   await p.waitForTimeout(1200);
   await click('Pause');
   const download=p.waitForEvent('download');
   await click('Export CSV');
   const rows=fs.readFileSync(await (await download).path(),'utf8').trim().split('\n').slice(1).map(line=>line.split(',').map(Number));
   assert(rows.length>=512);
   assert(Math.max(...rows.map(row=>Math.abs(row[1])))>.9);
   assert(Math.max(...rows.slice(-256).map(row=>Math.abs(row[2])))<.01);
   await p.screenshot({path:'/tmp/board-workspace.png'});
   await click('Remove selected block');await click('Apply pipeline');
   await p.getByText('Output FFT',{exact:true}).waitFor({state:'hidden'});
   await click('Stop');
   await p.getByText('Scope and FFT idle').waitFor();
   await p.reload();
   await p.getByLabel('Acquisition mode').selectOption('Simulation');
   await click('Start simulation');
   await p.locator('.plotrow').waitFor();
   assert.deepEqual(errors,[]);
   console.log('Serial input, optional low-pass, dual FFT, CSV and filter removal passed');
  }finally{clearInterval(timer)}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
