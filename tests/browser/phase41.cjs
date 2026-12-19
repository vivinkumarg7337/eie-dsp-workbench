const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({baseURL:process.env.EIE_TEST_URL});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const devices=()=>page.locator('.tabbar').getByRole('button',{name:'Devices',exact:true}).click();
  const axes=['ax','ay','az','gx','gy','gz'];
  function sample(n,j){
   return (j+1)*Math.sin(2*Math.PI*n/16 + j*12*Math.PI/180);
  }
  await page.goto(process.env.EIE_TEST_URL);
  await devices();
  await page.getByLabel('Serial port',{exact:true}).selectOption(process.env.EIE_SERIAL_PORT);
  await page.getByLabel('Sample rate (Hz)').fill('1000');
  await page.getByLabel('Trigger axis').selectOption('gz');
  await page.getByLabel('Trigger level').fill('0.01');
  await page.getByLabel('Pre-trigger samples').fill('99');
  await page.getByLabel('Post-trigger samples').fill('924');
  await button('Arm IMU shot').click();
  await page.getByText('Armed',{exact:false}).last().waitFor();
  for(let start=0;start<1160;start+=10){
   const lines=Array.from({length:10},(_,i)=>[start+i,(start+i)*1000,...axes.map((_,j)=>sample(start+i,j))].join(',')).join('\n')+'\n';
   fs.writeSync(+process.env.EIE_XYZ_MASTER,lines);
   await new Promise(r=>setTimeout(r,3));
  }
  await page.getByText('Shot saved',{exact:false}).last().waitFor();
  const key=await page.getByLabel('Device recording').inputValue();
  const getPair=async (ref,res)=>{
   const r=await page.request.get('/api/xyz/devices/'+key+'/shot-pair?reference='+ref+'&response='+res);
   assert.equal(r.status(),200);
   return r.json();
  };
  let captured;
  for(const replay of [false,true]){
   if(replay){
    await page.reload();
    await page.getByLabel('Acquisition mode').selectOption('Replay');
    await devices();
    await page.getByLabel('Device recording').selectOption(key);
    await button('Replay device').click();
   }
   await page.getByText('IMU cross-spectrum, coherence and phase',{exact:true}).click();
   await page.getByLabel('Response axis',{exact:true}).selectOption('gz');
   const readout=page.getByLabel('IMU pair measurement');
   await page.getByText(/Coherence 1.0000 · Phase 60.00°/).waitFor();
   assert.match(await readout.innerText(),/Cross-spectrum 0.512000/);
   assert.equal(await page.getByLabel('Inspect frequency (Hz)').inputValue(),'16');
   await page.getByLabel('Reference axis',{exact:true}).selectOption('gz');
   await page.getByText(/Coherence 1.0000 · Phase -60.00°/).waitFor();
   await page.getByLabel('Pair window (samples)').selectOption('1024');
   await page.getByText(/require 1536 samples. This shot has 1024/).waitFor();
   const pairs=[];
   for(const [i,ref] of axes.entries())for(const [j,res] of axes.entries()){
    if(i===j)continue;
    const pair=await getPair(ref,res),bin=16;
    assert.equal(pair.windows,7);
    assert(Math.abs(pair.frequency[bin]-62.5)<1e-10);
    assert(Math.abs(pair.phase[bin]-(j-i)*12)<1e-8);
    assert(Math.abs(pair.coherence[bin]-1)<1e-10);
    assert(Math.abs(pair.magnitude[bin]-(i+1)*(j+1)*256/3000)<1e-10);
    assert.equal(pair.phase[40],null);
    pairs.push(pair);
   }
   if(replay)assert.deepEqual(pairs,captured);
   else captured=pairs;
  }
  assert.deepEqual(errors,[]);
  console.log('PASS serial shot and reload/replay, 30 directed pairs, 62.5 Hz coherent tone, cross-density scaling, +60/-60 degree UI readout and short-window guard');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
