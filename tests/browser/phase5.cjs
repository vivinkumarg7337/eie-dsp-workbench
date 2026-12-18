const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const p=await browser.newPage({viewport:{width:1560,height:960}});p.setDefaultTimeout(12000);const errors=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.goto(process.env.EIE_TEST_URL);await p.locator('.state.on').waitFor();
 await p.locator('.tabbar').getByRole('button',{name:'Deploy',exact:true}).click();
 await p.getByRole('button',{name:'Capture window',exact:true}).click();
 await p.getByRole('button',{name:'Compare',exact:true}).click();await p.getByRole('heading',{name:'Pipeline output'}).waitFor();
 await p.getByLabel('Sample format').selectOption('q31');await p.getByRole('button',{name:'Compare',exact:true}).click();await p.getByRole('heading',{name:'Pipeline output'}).waitFor();
 console.log('Fixed report:',await p.locator('.deploy .labMetrics').innerText());
 
 const d=p.waitForEvent('download');await p.getByRole('button',{name:'Download firmware'}).click();assert.equal((await d).suggestedFilename(),'eie-esp32-q31.zip');
 const tab=s=>p.locator('.deploy .labTabs').getByRole('button',{name:s,exact:true});
 await tab('Plugins').click();await p.getByRole('button',{name:'Run plugin'}).click();await p.getByText('RMS bandwidth',{exact:true}).waitFor();
 await tab('Assistant').click();await p.getByRole('button',{name:'Inspect signal'}).click();await p.getByText('Compare input and output level',{exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:'Ask local model'}).isDisabled(),true);
 await p.setViewportSize({width:390,height:844});await tab('Embedded').click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('Passed live capture, Q15/Q31 plots, firmware download, extension worker, offline assistant and mobile layout.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
