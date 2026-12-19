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
  // H(z) = (z^-1 + z^-2)/sqrt(2). At 1 kHz the gain and phase
  // crossovers occur at 250 Hz and 1000/3 Hz, respectively.
  const pulse=(n,j)=>(n-128-j)%256===0?j+1:0;
  const samples=Array.from({length:1160},(_,n)=>axes.map((_,j)=>j<3?pulse(n,j):
   (pulse(n-1,j-3)+pulse(n-2,j-3))/Math.sqrt(2)));
  await page.goto(process.env.EIE_TEST_URL);
  await devices();
  await page.getByLabel('Serial port',{exact:true}).selectOption(process.env.EIE_SERIAL_PORT);
  await page.getByLabel('Sample rate (Hz)').fill('1000');
  await page.getByLabel('Trigger axis').selectOption('ax');
  await page.getByLabel('Trigger level').fill('0.01');
  await page.getByLabel('Pre-trigger samples').fill('128');
  await page.getByLabel('Post-trigger samples').fill('895');
  await button('Arm IMU shot').click();
  await page.getByText('Armed',{exact:false}).last().waitFor();
  for(let start=0;start<1160;start+=10){
   const lines=Array.from({length:10},(_,i)=>[start+i,(start+i)*1000,...samples[start+i]].join(',')).join('\n')+'\n';
   fs.writeSync(+process.env.EIE_XYZ_MASTER,lines);
   await new Promise(r=>setTimeout(r,3));
  }
  await page.getByText('Shot saved',{exact:false}).last().waitFor();
  const key=await page.getByLabel('Device recording').inputValue();
  for(const replay of [false,true]){
   if(replay){
    await page.reload();
    await page.getByLabel('Acquisition mode').selectOption('Replay');
    await devices();
    await page.getByLabel('Device recording').selectOption(key);
    await button('Replay device').click();
   }
   await page.getByText('IMU cross-spectrum, coherence and phase',{exact:true}).click();
   for(let j=0;j<3;j++){
    await page.getByLabel('Reference axis',{exact:true}).selectOption(axes[j]);
    await page.getByLabel('Response axis',{exact:true}).selectOption(axes[j+3]);
    await page.getByText(new RegExp('Positive phase means '+axes[j+3]+' leads '+axes[j])).waitFor();
    await page.getByText('Nyquist plot and stability margins',{exact:true}).click();
    await page.getByRole('img',{name:'Measured Nyquist locus'}).waitFor();
    const table=page.getByRole('table',{name:'Measured margin crossovers'});
    const rows=await table.locator('tbody tr').evaluateAll(rs=>rs.map(r=>[r.cells[0].textContent,Number(r.cells[1].textContent),parseFloat(r.cells[2].textContent)]));
    assert(rows.some(([kind,f,m])=>kind==='Unity gain'&&Math.abs(f-250)<1&&Math.abs(m-45)<0.5),JSON.stringify(rows));
    assert(rows.some(([kind,f,m])=>kind==='Negative real axis'&&Math.abs(f-1000/3)<1&&Math.abs(m-3.0103)<0.1),JSON.stringify(rows));
    await page.getByText('Nyquist plot and stability margins',{exact:true}).click();
   }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS six-axis serial capture and persisted replay: three pairs, Nyquist plot, 45 degree phase and 3.0103 dB gain margin with crossover frequencies verified');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
