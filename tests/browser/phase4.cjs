const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{
 const ctx=await browser.newContext({viewport:{width:1600,height:950},permissions:['microphone']});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(10000);
 await p.goto(process.env.EIE_TEST_URL);await p.locator('.tabbar').getByRole('button',{name:'Labs',exact:true}).click();
 const tab=s=>p.locator('.labTabs').getByRole('button',{name:s,exact:true});
 async function run(route){
   const res=p.waitForResponse(r=>r.url().includes('/api/labs/'+route)&&r.request().method()==='POST');
   await p.getByRole('button',{name:'Run experiment'}).click();const r=await res;assert.equal(r.status(),200,await r.text().then(s=>s.slice(0,150)));
   await p.getByRole('button',{name:'Run experiment'}).waitFor()
 }
 await p.getByLabel('Orientation time').fill('70');
 const data='time_s,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps\n'+Array.from({length:151},(_,i)=>[i/100,0,0,1,0,0,0].join(',')).join('\n');
 await p.getByLabel('Six-axis CSV').setInputFiles({name:'stationary.csv',mimeType:'text/csv',buffer:Buffer.from(data)});
 await run('imu/csv');await p.getByRole('heading',{name:'Fused angles'}).waitFor();
 await tab('Control systems').click();await p.getByRole('heading',{name:'Root locus'}).waitFor();await p.getByLabel('Proportional gain').fill('3');await run('control');
 await tab('Communications').click();await p.getByRole('heading',{name:'Eye diagram'}).waitFor();await p.getByRole('combobox',{name:/Modulation/}).selectOption('FM');await run('comms');await p.getByRole('heading',{name:'Message recovery'}).waitFor();
 await tab('Motor vibration').click();await p.getByRole('heading',{name:'Shaft orders'}).waitFor();await p.getByLabel('Simulated speed ramp (%)').fill('0');await run('vibration');
 await tab('Audio DSP').click();await p.getByRole('heading',{name:'Output spectrogram'}).waitFor();
 await p.getByLabel('WAV clip').setInputFiles(process.env.EIE_TEST_WAV);await p.getByRole('status').filter({hasText:require('node:path').basename(process.env.EIE_TEST_WAV)}).waitFor();await run('audio/clip');
 const download=p.waitForEvent('download');await p.getByText('Download WAV',{exact:true}).click();assert.equal((await download).suggestedFilename(),'workbench-audio.wav');
 await p.getByRole('button',{name:'Capture mic · 5 s'}).click();await p.getByText('Microphone clip',{exact:true}).waitFor();await run('audio/clip');
 await p.setViewportSize({width:390,height:844});await tab('Motor vibration').click();await p.getByRole('heading',{name:'Shaft orders'}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('Five labs, imported IMU, quaternion scrubber, PID and modulation edits, WAV input/export, virtual microphone capture and mobile layout passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
