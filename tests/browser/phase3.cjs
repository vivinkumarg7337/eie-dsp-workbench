const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const p=await browser.newPage({viewport:{width:1550,height:950}});
  const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(process.env.EIE_TEST_URL);await p.locator('.state.on').waitFor();
  await p.getByLabel('Live pipeline engine',{exact:true}).selectOption('cpp');
  await p.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('C++17') && document.querySelector('.stats b')?.textContent.includes('0.'));
  await p.locator('.tabbar').getByRole('button',{name:'Engines',exact:true}).click();
  await p.getByRole('button',{name:'Run benchmark'}).click();await p.locator('.benchResult tbody tr').nth(1).waitFor();
  assert.equal(await p.locator('.benchResult .error').count(),0); console.log('Benchmark:',await p.locator('.benchResult').innerText());
  
  await p.locator('.tabbar').getByRole('button',{name:'Code',exact:true}).click();
  await p.getByLabel('Export language').selectOption('cpp');await p.waitForFunction(()=>document.querySelector('.sourcePreview')?.textContent.includes('class Pipeline'));
  const d=p.waitForEvent('download');await p.getByRole('button',{name:'Export bundle'}).click();assert.equal((await d).suggestedFilename(),'eie-cpp.zip');
  for(const lang of ['matlab','octave','python']){await p.getByLabel('Export language').selectOption(lang);await p.waitForFunction(()=>document.querySelector('.sourcePreview')?.textContent.length>100)}
  await p.setViewportSize({width:390,height:844});await p.locator('.tabbar').getByRole('button',{name:'Engines',exact:true}).click();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);console.log('Passed native live stream, comparison, four previews, download and mobile layout.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
