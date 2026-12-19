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
  let seed=44;
  const samples=[];
  for(let n=0;n<1160;n++){
   const row=[];
   for(let j=0;j<3;j++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    row[j]=seed/2**31-1;
   }
   for(let j=0;j<3;j++){
    const prev=samples[n-1]||Array(6).fill(0),older=samples[n-2]||Array(6).fill(0);
    row[j+3]=1.1*prev[j+3]-.28*older[j+3]+row[j]-.9*prev[j]-.36*older[j];
   }
   samples.push(row);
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
   await page.getByText('Pole–zero estimation and stability',{exact:true}).click();
   async function verify(input,output,inverse){
    await page.getByLabel('Reference axis',{exact:true}).selectOption(input);
    await page.getByLabel('Response axis',{exact:true}).selectOption(output);
    await page.getByText(inverse?'Unstable':'Stable',{exact:true}).waitFor();
    const table=page.getByRole('table',{name:'Fitted roots'});
    const values=await table.locator('tbody tr').evaluateAll(rows=>rows.map(r=>[r.cells[0].textContent,Number(r.cells[1].textContent),Number(r.cells[2].textContent)]));
    const expected=inverse?{Pole:[-.3,1.2],Zero:[.4,.7]}:{Pole:[.4,.7],Zero:[-.3,1.2]};
    for(const [kind,want] of Object.entries(expected)){
     const roots=values.filter(v=>v[0]===kind).sort((a,b)=>a[1]-b[1]);
     assert.equal(roots.length,2);
     roots.forEach((v,i)=>{assert(Math.abs(v[1]-want[i])<1e-7);assert(Math.abs(v[2])<1e-7)});
    }
    if(process.env.EIE_TEST_ROOT_LOCUS){
     await page.getByText('Root locus and closed-loop stability',{exact:true}).click();
     await page.getByRole('img',{name:'Closed-loop root locus'}).waitFor();
     const gain=page.getByLabel('Closed-loop gain',{exact:true});
     const poles=page.getByRole('table',{name:'Closed-loop poles'});
     for(const k of [0,inverse?13/9:9/13,2]){
      await gain.fill(String(k));
      const a=1+k,b=inverse?-.9-1.1*k:-1.1-.9*k,c=inverse?-.36+.28*k:.28-.36*k;
      const disc=Math.sqrt(b*b-4*a*c);
      const expected=[(-b-disc)/(2*a),(-b+disc)/(2*a)];
      const radius=Math.max(...expected.map(Math.abs));
      const status=Math.abs(radius-1)<1e-6?'On unit-circle boundary':radius>1?'Unstable':'Stable';
      assert.equal(await page.getByLabel('Closed-loop classification').innerText(),'Closed loop: '+status);
      const actual=await poles.locator('tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.cells,c=>Number(c.textContent))).sort((a,b)=>a[0]-b[0]));
      assert.equal(actual.length,2);
      actual.forEach(([re,im,r],i)=>{assert(Math.abs(re-expected[i])<1e-7);assert(Math.abs(im)<1e-7);assert(Math.abs(r-Math.abs(expected[i]))<1e-7)});
     }
     await page.getByText('Root locus and closed-loop stability',{exact:true}).click();
    }
   }
   for(let j=0;j<3;j++){
    await verify(axes[j],axes[j+3],false);
    await verify(axes[j+3],axes[j],true);
   }
  }
  assert.deepEqual(errors,[]);
  if(process.env.EIE_TEST_ROOT_LOCUS)console.log("PASS root locus for six directed models at three gains including the unit-circle transition, after capture and replay");
  console.log('PASS 1024-row six-axis capture and replay: three stable forward models and three unstable inverse models, all known poles and zeros within 1e-7');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
