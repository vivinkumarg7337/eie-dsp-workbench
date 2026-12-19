const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
(async()=>{
 const board=spawn(process.env.EIE_FIXTURE_PYTHON,['tests/browser/replug.py']);
 async function boardCommand(command){const ack=once(board.stdout,'data');board.stdin.write(command+'\n');await ack}
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const p=await browser.newPage();p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const button=name=>p.getByRole('button',{name,exact:true});
  await p.goto(process.env.EIE_TEST_URL);
  const mode=p.getByLabel('Acquisition mode');
  assert.equal(await mode.inputValue(),'Hardware');assert(await button('Run').isDisabled());
  await p.keyboard.press('Space');assert.equal(await p.locator('.plotrow').count(),0);
  await mode.selectOption('Simulation');await button('Start simulation').click();await p.locator('.plotrow').waitFor();
  await mode.selectOption('Hardware');assert.equal(await p.locator('.plotrow').count(),0);
  await p.locator('.tabbar').getByText('Devices',{exact:true}).click();
  const port=p.getByLabel('Serial port',{exact:true});assert.equal(await port.inputValue(),'');
  await boardCommand('plug');await p.waitForFunction(path=>Array.from(document.querySelectorAll('option')).some(s=>s.value===path),process.env.EIE_SERIAL_PORT);
  await port.selectOption(process.env.EIE_SERIAL_PORT);
  await button('Record device').click();
  const key=p.getByLabel('Device recording');
  await p.getByText('Export device CSV').waitFor();
  const first=await key.inputValue(),takes=[];
  for(const base of [10,100]){
   for(let seq=0;seq<12;seq++){
    const axes=Array.from({length:6},(_,i)=>base+seq+i);
    await boardCommand([seq,seq*10000,...axes].join(','));
   }
   await p.getByRole('cell',{name:(base+16).toFixed(3),exact:true}).first().waitFor();
   takes.push([await key.inputValue(),base]);
   if(base===10){
    await boardCommand('unplug');await p.getByText(/Waiting for the same serial board/).waitFor();
    await boardCommand('plug');await p.waitForFunction(old=>document.querySelector('[aria-label="Device recording"]').value!==old,first);
   }
  }
  await button('Stop device').click();await mode.selectOption('Replay');assert.equal(await button('Record device').count(),0);
  for(const [id,base] of takes){
   await key.selectOption(id);await button('Replay device').click();
   await p.getByRole('cell',{name:(base+16).toFixed(3),exact:true}).first().waitFor();
   const saving=p.waitForEvent('download');await p.getByText('Export device CSV').click();
   const rows=fs.readFileSync(await (await saving).path(),'utf8').trim().split('\n').slice(1).map(l=>l.split(',').map(Number));
   assert.equal(rows.length,12);
   rows.forEach((row,i)=>{assert.equal(row[0],i);assert.equal(row[1],i*10000);assert.deepEqual(row.slice(4,10),Array.from({length:6},(_,j)=>base+i+j))});
  }
  assert.deepEqual(errors,[]);console.log('PASS hardware idle, explicit simulation, USB hot-plug and reconnect, replay mode and two six-axis CSV takes');
 }finally{board.kill();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
