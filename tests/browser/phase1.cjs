const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
(async()=>{const browser=await chromium.launch({executablePath:process.env.EIE_CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:1600,height:900}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(process.env.EIE_TEST_URL);await page.locator('.state.on').waitFor();await page.waitForFunction(()=>document.querySelector('.stats b')?.textContent?.includes('0.'));
 
 await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByText('Paused',{exact:true}).waitFor();
 await page.getByLabel('Project preset').selectOption('MAINS_60HZ');await page.getByLabel('Notch frequency').fill('5000');await page.getByRole('alert').waitFor();
 await page.getByLabel('Notch frequency').fill('50');await page.getByRole('button',{name:'Apply settings'}).click();
 await page.getByRole('button',{name:'Stop',exact:true}).click();await page.getByText('Stopped',{exact:true}).waitFor();await page.getByRole('button',{name:'Run',exact:true}).click();await page.locator('.state.on').waitFor();
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV',exact:true}).click();console.log((await download).suggestedFilename());
 await page.setViewportSize({width:390,height:844});console.log('mobile overflow',await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth));if(errors.length)throw Error(errors.join(';'));console.log('Browser checks passed');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
