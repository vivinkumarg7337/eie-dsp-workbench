const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1560,height:1100}});p.setDefaultTimeout(10000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const button=name=>p.getByRole('button',{name,exact:true});
  await p.goto(process.env.EIE_TEST_URL);await button('Devices').click();
  await p.getByLabel('Serial port',{exact:true}).selectOption(process.env.EIE_SERIAL_PORT);
  await button('Record device').click();await p.getByText('Export device CSV').waitFor();
  for(let seq=0;seq<16;seq++)fs.writeSync(+process.env.EIE_XYZ_MASTER,[seq,seq*10000,...Array.from({length:6},(_,i)=>seq*6+i)].join(',')+'\n');
  await p.getByRole('cell',{name:'95.000',exact:true}).first().waitFor();
  await button('Stop device').click();const take=await p.getByLabel('Device recording').inputValue();
  await p.getByLabel('Acquisition mode').selectOption('Replay');
  await button('Model Studio').click();
  const canvas=p.locator('.react-flow');
  await canvas.waitFor();await p.locator('[data-id="scale"]').click();await p.getByLabel('Parameter').fill('3');
  await button('scope').dragTo(canvas,{targetPosition:{x:650,y:195}});
  const added=p.locator('.react-flow__node-output').last();
  const from=p.locator('[data-id="gy"] .source'),to=added.locator('.target');
  await from.dragTo(to);
  const save=async()=>{const wait=p.waitForEvent('download');await button('Save model').click();return JSON.parse(fs.readFileSync(await (await wait).path(),'utf8'))};
  let data=await save();
  assert.equal(data.nodes.length,15);assert.equal(data.edges.length,9);
  await button('Undo').click();assert.equal((await save()).edges.length,8);
  await button('Redo').click();data=await save();assert.equal(data.edges.length,9);
  await p.reload();await button('Model Studio').click();
  await p.getByLabel('Load model').setInputFiles({name:'saved.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await p.getByLabel('IMU recording').selectOption(take);await button('Run model replay').click();
  await p.getByText('Sample 16 of 16 · 150000 µs').waitFor();
  const range=p.getByLabel('Model sample');
  for(let seq=15;seq>=0;seq--){
   const values=await p.getByRole('table',{name:'Model outputs'}).locator('td').allTextContents();
   assert.deepEqual(values.map(Number),[...Array.from({length:6},(_,i)=>seq*6+i),seq*18,seq*6+4]);
   if(seq)await range.press('ArrowLeft');
  }
  assert.deepEqual(errors,[]);console.log('PASS six-axis serial capture, palette drop, branched wire, undo/redo, model file reload and all 128 replay output values');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
