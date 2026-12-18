const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const p=await browser.newPage({baseURL:process.env.EIE_TEST_URL,viewport:{width:1550,height:950}});const errors=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.goto(process.env.EIE_TEST_URL);await p.locator('.state.on').waitFor();
 const tab=s=>p.locator('.tabbar').getByRole('button',{name:s,exact:true});
 await tab('Pipeline').click();
 await p.getByRole('button',{name:'Add block'}).click();
 await p.getByLabel('Block value').fill('2');
 await p.getByLabel('Move block left').click();
 await p.getByRole('button',{name:'Apply pipeline'}).click();
 await p.getByText('Applied chain').waitFor();
 
 await tab('Hardware').click();
 await p.getByRole('combobox',{name:/^Board/}).selectOption('stm32');
 const virtual=await p.getByRole('option',{name:/Configured serial port/}).getAttribute('value');
 await p.getByRole('combobox',{name:/^Serial port/}).selectOption(virtual);
 await p.getByRole('button',{name:'Connect board'}).click();
 await p.waitForFunction(()=>document.querySelector('.telemetry b')?.textContent==='STM32' && document.querySelector('.telemetry')?.textContent.match(/[1-9]\d* received/));
 await p.locator('header').getByLabel('Start recording').click();
 await p.locator('header').getByLabel('Finish recording').waitFor();
 await p.getByLabel('Pause',{exact:true}).click();
 await tab('Recordings').click();
 await p.waitForFunction(()=>document.querySelector('.takeList p')?.textContent.match(/Recording · [1-9]/));
 await p.locator('.takeList a[href$="/csv"]').waitFor();
 const settings=await (await p.request.get(await p.locator('.take a[href$="/settings"]').first().getAttribute('href'))).json();
 assert.equal(settings.source,'stm32');assert.equal(settings.blocks[0].kind,'gain');
 await p.locator('header').getByLabel('Finish recording').click();
 await p.locator('header').getByLabel('Start recording').waitFor();
 const csv=await (await p.request.get(await p.locator('.take a[href$="/csv"]').getAttribute('href'))).text();
 const lines=csv.trim().split('\n');assert(lines.length>1);assert.equal(lines[0],'sequence,time_s,raw,output,missing_before');
 await p.getByLabel('Stop',{exact:true}).click();await p.getByText('Stopped',{exact:true}).waitFor();
 await p.getByLabel('Run',{exact:true}).click();await p.locator('.state.on').waitFor();
 await tab('Hardware').click();await p.getByRole('button',{name:'Use simulator'}).click();await p.waitForFunction(()=>document.querySelector('.telemetry b')?.textContent==='IMU simulation');
 await p.setViewportSize({width:390,height:844});await tab('Pipeline').click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('Passed browser workflow: edit, apply, connect STM32 virtual UART, record through pause, download CSV and settings, reconnect, return to simulator, mobile layout. Rows captured:',lines.length-1);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
