const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const p=await browser.newPage(),url=process.env.EIE_TEST_URL;
  p.setDefaultTimeout(10000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const button=name=>p.getByRole('button',{name,exact:true});
  await p.goto(url);
  await p.getByLabel('Board preset').selectOption({label:'ESP32-S3'});
  await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);
  await button('Connect board').click();
  const signal=i=>Math.sin((i-.5)*Math.PI/10)+.1*Math.sin(2*(i-.5)*Math.PI/10);
  const takes=[];
  async function verifyReview(edge){
   await p.getByText(edge+' · level 0 · 10 before + crossing + 89 after · 100 samples').waitFor();
   await p.getByLabel('Cursor A sample').fill('10');
   await p.getByLabel('Cursor B sample').fill('15');
   assert.match(await p.getByLabel('Cursor difference').innerText(),/Δt 5.000 ms/);
   await button('Analyze harmonics').click();await p.getByText('THD 10.000%').waitFor();
   const amplitudes=await p.getByRole('table',{name:'Harmonic amplitudes'}).locator('tbody tr td:last-child').allTextContents();
   assert.equal(+amplitudes[0],1);assert.equal(+amplitudes[1],.1);
  }
  let first=0;
  for(const edge of ['rising','falling']){
   await p.getByLabel('Raw edge').selectOption(edge);
   await p.getByLabel('Pre-trigger samples').fill('10');await p.getByLabel('Post-trigger samples').fill('89');
   await button('Arm single shot').click();await p.getByText('Armed',{exact:true}).waitFor();
   let crossing;
   for(let i=first;i<first+200;i++){
    if(i>=first+10&&crossing===undefined&&(edge==='rising'?signal(i-1)<0&&signal(i)>=0:signal(i-1)>0&&signal(i)<=0))crossing=i;
    fs.writeSync(+process.env.EIE_XYZ_MASTER,[i,i*1000,signal(i)].join(',')+'\n');
   }
   first+=200;
   await verifyReview(edge);
   const entries=await (await p.request.get(url+'/api/recordings')).json();
   assert.equal(entries.length,takes.length+1);
   const id=entries[0].id;takes.push({id,edge});
   const shot=await(await p.request.get(url+'/api/recordings/'+id+'/shot')).json();
   shot.rows.forEach(([seq,time,raw,out,gap],j)=>{
    const expected=crossing-10+j;assert.equal(seq,expected);assert(Math.abs(time-expected/1000)<1e-9);
    assert.equal(raw,signal(expected));assert.equal(raw,out);assert.equal(gap,0);
   });
  }
  await p.reload();await p.getByLabel('Acquisition mode').selectOption('Replay');await p.locator('.tabbar').getByText('Recordings',{exact:true}).click();
  for(const {id,edge} of takes){
   const item=p.locator('.take').filter({has:p.locator('a[href="/api/recordings/'+id+'/csv"]')});
   await item.getByRole('button',{name:'Replay'}).click();await verifyReview(edge);
   await button('Play replay').click();await button('Play replay').waitFor();
  }
  assert.deepEqual(errors,[]);console.log('PASS both edge directions, 200 recorded rows, single-shot rearm, cursors, 10% THD and persisted replay');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
