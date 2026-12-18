const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{
 const ctx=await browser.newContext({viewport:{width:1540,height:960},permissions:['microphone']});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(12000);
 await p.goto(process.env.EIE_TEST_URL);await p.locator('.state.on').waitFor();
 const tab=s=>p.locator('.tabbar').getByRole('button',{name:s,exact:true});
 await tab('Experiments').click();await p.getByRole('button',{name:'Save revision'}).click();await p.getByText('Saved revision 1').waitFor();
 await p.getByRole('button',{name:'Compare',exact:true}).first().click();await p.getByText('Identical settings').waitFor();
 await p.getByText('Example experiments',{exact:true}).click();await p.getByRole('button',{name:'50 Hz interference removal'}).click();assert.equal(await p.getByLabel('Notch frequency').inputValue(),'50');
 await tab('Experiments').click();await p.getByRole('button',{name:'Load',exact:true}).first().click();await p.getByText(/Loaded Filter trial/).waitFor();
 await tab('Analysis').click();await p.getByRole('button',{name:'Analyze window'}).click();await p.getByRole('heading',{name:'Power spectral density'}).waitFor();
 await p.getByRole('combobox',{name:/Instrument/}).selectOption({label:'Pole-zero diagram'});await p.getByRole('heading',{name:'Pole-zero diagram'}).waitFor();
 await tab('Pipeline').click();await p.getByRole('button',{name:'Evaluate capture'}).click();await p.getByRole('heading',{name:'Selected node output'}).waitFor();
 await tab('Code').click();await p.getByLabel('Export language').selectOption('c');await p.getByRole('button',{name:'Edit local draft'}).click();await p.locator('.monaco-editor').waitFor();const edited=p.waitForEvent('download');await p.getByRole('button',{name:'Download edited source'}).click();assert.equal((await edited).suggestedFilename(),'pipeline.h');
 await tab('Hardware').click();await p.getByRole('combobox',{name:/Board/}).selectOption('microphone');await p.getByRole('button',{name:'Start microphone'}).click();
 await p.waitForFunction(()=>document.querySelector('.telemetry')?.textContent.match(/MICROPHONE.*[1-9]\d* received/));
 await p.locator('header').getByLabel('Start recording').click();await p.locator('header').getByLabel('Finish recording').waitFor();
 await p.waitForTimeout(450);await p.locator('header').getByLabel('Finish recording').click();await p.locator('header').getByLabel('Start recording').waitFor();
 await tab('Recordings').click();await p.getByRole('button',{name:'Replay',exact:true}).first().click();await p.getByRole('heading',{name:'Recorded window'}).waitFor();await p.getByRole('button',{name:'Play replay'}).click();
 const download=p.waitForEvent('download');await p.getByText('H5',{exact:true}).first().click();assert.match((await download).suggestedFilename(),/\.h5$/);
 await tab('Labs').click();await p.locator('.labTabs').getByRole('button',{name:'Mathematics'}).click();await p.getByRole('heading',{name:'Sampling theorem'}).waitFor();await p.locator('.katex').waitFor();
 await p.locator('.labTabs').getByRole('button',{name:'Filter comparison'}).click();await p.locator('.labPlot h3').filter({hasText:'Filter comparison'}).waitFor();
 assert.deepEqual(errors,[]);console.log('Experiment revisions, restored preset, capture analysis, graph, Monaco, microphone recording, replay, HDF5, mathematics and filters passed.')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
