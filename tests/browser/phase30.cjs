const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
(async()=>{
 const folder=process.env.EIE_RECORDINGS_DIR;
 const check=(...args)=>execFileSync('.venv/bin/python',['tests/browser/phase30_check.py',folder,...args],{encoding:'utf8'});
 check();
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const p=await browser.newPage();p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  let blocks=[];
  p.on('websocket',ws=>{if(ws.url().endsWith('/waveforms/stream'))ws.on('framereceived',e=>{if(Buffer.isBuffer(e.payload))blocks.push(e.payload)})});
  await p.goto(process.env.EIE_TEST_URL);await p.locator('.tabbar').getByRole('button',{name:'Waveforms',exact:true}).click();
  for(let i=0;i<3;i++)await p.getByRole('button',{name:'Add channel'}).click();
  await p.getByLabel('Waveform 2',{exact:true}).selectOption('triangle');
  await p.getByLabel('Waveform 3',{exact:true}).selectOption('pink');
  await p.getByLabel('Block length').fill('41');
  for(const kind of ['generated','wav','csv']){
   if(kind!=='generated'){
    await p.getByLabel('Waveform source').selectOption('file');
    await p.getByLabel('Primary waveform file').setInputFiles(path.join(folder,'input.'+kind));
    await p.getByLabel('CSV sample rate').fill('8000');
    await p.getByLabel('Reference waveform file').setInputFiles(path.join(folder,'reference.csv'));
   }
   for(const method of ['LMS','NLMS','RLS']){
    blocks=[];await p.getByLabel('Adaptive filter').selectOption(method);
    await p.getByRole('button',{name:'Start waveform stream'}).click();
    if(kind==='generated'){
     await p.getByLabel('Displayed channel').selectOption('5');
     const deadline=Date.now()+10000;while(blocks.length<6){if(Date.now()>deadline)throw Error("Waveform blocks stalled");await p.waitForTimeout(40);if(await p.getByRole('alert').count())throw Error(await p.getByRole('alert').first().textContent())}
     await p.getByRole('button',{name:'Stop waveform stream'}).click();
    }else{await p.getByText(/Complete · 259 samples per channel/).waitFor();assert.equal(blocks.length,7)}
    fs.writeFileSync(path.join(folder,'frames.bin'),Buffer.concat(blocks));console.log(check(method,kind).trim());
   }
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
