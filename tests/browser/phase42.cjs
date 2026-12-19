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
   return (n-128-j)%256===0 ? j+1 : 0;
  }
  await page.goto(process.env.EIE_TEST_URL);
  await devices();
  await page.getByLabel('Serial port',{exact:true}).selectOption(process.env.EIE_SERIAL_PORT);
  await page.getByLabel('Sample rate (Hz)').fill('1000');
  await page.getByLabel('Trigger axis').selectOption('ax');
  await page.getByLabel('Trigger level').fill('0.01');
  await page.getByLabel('Pre-trigger samples').fill('125');
  await page.getByLabel('Post-trigger samples').fill('898');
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
   const inspect=page.getByLabel('Inspect frequency (Hz)');
   const transfer=page.getByText('Transfer function, Bode and group delay',{exact:true});
   async function inspectDelay(delay,expectedGain){
    await inspect.selectOption('16');
    await transfer.click();
    for(const title of ['Bode magnitude (dB)','Unwrapped phase (°)','Group delay (ms)']){
     await page.getByRole('img',{name:title,exact:true}).waitFor();
    }
    const output=page.getByLabel('IMU transfer measurement');
    const value=await output.innerText();
    assert(value.includes('62.500 Hz'));
    assert(value.includes('Group delay '+delay.toFixed(3)+' ms'));
    assert(value.includes('Phase '+(-22.5*delay).toFixed(2)+'°'));
    assert(Math.abs(Number(value.match(/Gain ([\d.]+)/)[1])/expectedGain-1)<0.002);
   }
   await inspectDelay(5,6);
   await page.getByText('Impulse and step response estimates',{exact:true}).click();
   await page.getByText('Response samples',{exact:true}).click();
   const responseRows=await page.getByRole('table',{name:'Estimated response samples'}).locator('tbody tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells,c=>Number(c.textContent))));
   assert.equal(responseRows.length,256);
   const peak=responseRows.reduce((best,row)=>Math.abs(row[1])>Math.abs(best[1])?row:best);
   assert.equal(peak[0],5);
   assert(Math.abs(peak[1]-6)<0.1);
   assert(Math.abs(responseRows[4][2])<0.2);
   assert(Math.abs(responseRows[5][2]-6)<0.2);
   await page.getByLabel('Reference axis',{exact:true}).selectOption('gz');
   await page.getByText(/Positive phase means ax leads gz/).waitFor();
   await inspectDelay(-5,1/6);
   const pairs=[];
   for(const [i,ref] of axes.entries())for(const [j,res] of axes.entries()){
    if(i===j)continue;
    const pair=await getPair(ref,res),bin=16;
    assert.equal(pair.windows,7);
    assert(Math.abs(pair.frequency[bin]-62.5)<1e-10);
    for(const k of [8,16,24,48,72,100]){
     const [hz,re,im,db,phase,delay]=pair.transfer[k],gain=(j+1)/(i+1);
     assert(Math.abs(Math.hypot(re,im)/gain-1)<0.002);
     assert(Math.abs(db-20*Math.log10(gain))<0.02);
     assert(Math.abs(phase+360*hz*(j-i)/1000)<1e-7);
     assert(Math.abs(delay-(j-i))<1e-7);
    }
    pairs.push(pair);
   }
   if(replay)assert.deepEqual(pairs,captured);
   else captured=pairs;
  }
  assert.deepEqual(errors,[]);
  console.log('PASS serial shot and reload/replay, 30 directed pairs, known gains and sample delays across six frequencies, Bode plots, +5/-5 ms group delay, impulse peak and step transition at 5 ms');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
