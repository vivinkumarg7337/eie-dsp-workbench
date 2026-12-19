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
   const phase=2*Math.PI*(j+1)*10*n/1000;
   return (j+1)*(Math.sin(phase)+.1*Math.sin(2*phase));
  }
  await page.goto(process.env.EIE_TEST_URL);
  await devices();
  await page.getByLabel('Serial port',{exact:true}).selectOption(process.env.EIE_SERIAL_PORT);
  await page.getByLabel('Sample rate (Hz)').fill('1000');
  await page.getByLabel('Trigger axis').selectOption('gz');
  await page.getByLabel('Trigger level').fill('0.01');
  await page.getByLabel('Pre-trigger samples').fill('99');
  await page.getByLabel('Post-trigger samples').fill('900');
  await button('Arm IMU shot').click();
  await page.getByText('Armed',{exact:false}).last().waitFor();
  for(let start=0;start<1120;start+=10){
   const lines=Array.from({length:10},(_,i)=>[start+i,(start+i)*1000,...axes.map((_,j)=>sample(start+i,j))].join(',')).join('\n')+'\n';
   fs.writeSync(+process.env.EIE_XYZ_MASTER,lines);
   await new Promise(r=>setTimeout(r,3));
  }
  await page.getByText('Shot saved',{exact:false}).last().waitFor();
  const key=await page.getByLabel('Device recording').inputValue();
  const trigger=101;
  for(const replay of [false,true]){
   if(replay){
    await page.reload();
    await page.getByLabel('Acquisition mode').selectOption('Replay');
    await devices();
    await page.getByLabel('Device recording').selectOption(key);
    await button('Replay device').click();
   }
   await page.getByText(/Trigger · gz rising.*sequence 101/).waitFor();
   await page.getByText('Trigger · 0 ms',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('IMU cursor A sample').inputValue(),'99');
   await page.getByLabel('IMU cursor B sample').fill('104');
   for(const [j,axis] of axes.entries()){
    await page.getByLabel('Measurement axis').selectOption(axis);
    await page.getByRole('img',{name:axis+' FFT',exact:true}).waitFor();
    await page.getByText('Fundamental '+((j+1)*10).toFixed(3)+' Hz · THD 10.000%',{exact:true}).waitFor();
    const delta=sample(trigger+5,j)-sample(trigger,j);
    assert((await page.getByLabel('IMU cursor difference').innerText()).includes('Δt 5.000 ms · Δ '+axis+' '+delta.toPrecision(6)));
    const table=page.getByRole('table',{name:'IMU harmonic amplitudes'});
    assert.equal(Number(await table.locator('tbody tr').nth(1).locator('td').last().innerText()),(j+1)/10);
    const result=await (await page.request.get('/api/xyz/devices/'+key+'/shot-analysis?axis='+axis)).json();
    assert.equal(result.values.length,1000);
    assert.equal(result.time_ms[result.crossing],0);
    assert.equal(result.peak,(j+1)*10);
    assert(Math.abs(result.amplitude[(j+1)*10]-(j+1))<1e-8);
    result.values.forEach((v,i)=>assert.equal(v,sample(trigger-99+i,j)));
   }
   await page.getByLabel('IMU fundamental (Hz)').fill('600');
   await button('Analyze IMU harmonics').click();
   await page.getByText(/enough samples below Nyquist/).waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS 1000 six-axis samples, trigger at 0 ms, 5 ms cursors, six FFT peaks and amplitudes, 10% THD, Nyquist check, persisted replay');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
