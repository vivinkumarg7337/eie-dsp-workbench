const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1560,height:1000}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(process.env.EIE_TEST_URL);
  await p.getByLabel('Acquisition mode').selectOption('Simulation');
  await p.getByText('Start simulation',{exact:true}).click();
  const scope=p.locator('.dockPlot').first(),fft=p.locator('.dockPlot').last();
  await p.getByLabel('Move Frequency spectrum').dragTo(p.getByLabel('Move Time-domain oscilloscope'));
  await p.locator('.workspace.spectrumFirst').waitFor({timeout:5000});
  assert.equal(await fft.evaluate(el=>getComputedStyle(el).order),'-1');
  await p.getByLabel('Time-domain oscilloscope height').fill('410');
  await p.getByText('Workspace layout',{exact:true}).click();
  await p.getByLabel('Left plot width (%)').fill('65');
  await p.getByText('Save layout',{exact:true}).click();
  await p.getByLabel('Time-domain oscilloscope height').fill('200');
  await p.getByText('Load layout',{exact:true}).click();
  assert.equal(await scope.locator('canvas').evaluate(el=>el.clientHeight),410);
  const popupPromise=p.waitForEvent('popup');
  await p.getByLabel('Detach Time-domain oscilloscope').click();
  const popup=await popupPromise;
  const canvas=popup.locator('canvas');await canvas.waitFor();
  const first=await canvas.evaluate(c=>c.toDataURL());
  await popup.waitForFunction(first=>document.querySelector('canvas').toDataURL()!==first,first);
  await popup.close();await scope.locator('canvas').waitFor();
  const second=p.waitForEvent('popup');await p.getByLabel('Detach Frequency spectrum').click();const win=await second;
  await p.getByLabel('Dock Frequency spectrum').click();await fft.locator('canvas').waitFor();
  assert(win.isClosed());await p.reload();
  await p.getByText('Workspace layout',{exact:true}).click();
  assert.equal(await p.getByLabel('Left plot width (%)').inputValue(),'65');
  assert(await p.getByLabel('Spectrum first').isChecked());
  assert.deepEqual(errors,[]);console.log('PASS drag, resize, save/load, reload, live popup redraw, close and redock');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
