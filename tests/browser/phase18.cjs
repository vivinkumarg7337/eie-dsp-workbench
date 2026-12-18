const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const {spawn,execFileSync}=require('child_process'),net=require('net'),fs=require('fs'),assert=require('assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 let broker,browser;
 const args=['-h','127.0.0.1','-p',String(port),'-t','sensors/imu-1','-q','1'];
 function publish(payload,retain=false){execFileSync(process.env.EIE_MQTT_PUB||'mosquitto_pub',[...args,'-m',payload,...(retain?['-r']:[])])}
 async function start(){broker=spawn(process.env.EIE_BROKER||'mosquitto',['-p',String(port)],{stdio:'ignore'});await sleep(300);assert.equal(broker.exitCode,null)}
 async function stop(){const done=new Promise(r=>broker.once('exit',r));broker.kill();await done;broker=null}
 try{
 await start();publish('9,90000,0,0,0,0,0,0',true);
 browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=()=>p.locator('.tabbar').getByText('Devices',{exact:true}).click();
 await open();await p.getByLabel('Transport').selectOption('mqtt');await p.getByLabel('Broker host').fill('127.0.0.1');await p.getByLabel('Broker port').fill(String(port));
 await p.getByLabel('JSON field order').fill('s,t,a,b,c,d,e,f');
 await p.getByText('Record device',{exact:true}).click();const subscribed=()=>p.getByText('Subscribed',{exact:true}).waitFor();await subscribed();
 await p.getByText(/Retained skipped 1/).last().waitFor();
 publish('10,100000,1,2,3,4,5,6');publish('10,100000,1,2,3,4,5,6');
 await p.getByText(/Duplicates 1/).last().waitFor();
 await stop();await p.getByText('Reconnecting',{exact:true}).waitFor();await start();await subscribed();
 publish(JSON.stringify({s:13,t:130000,a:2,b:3,c:4,d:5,e:6,f:7}));
 await p.getByRole('cell',{name:'7.000',exact:true}).waitFor();await p.getByText('Stop device',{exact:true}).click();
 const key=await p.getByLabel('Device recording').inputValue();
 await p.reload();await open();await p.getByLabel('Device recording').selectOption(key);await p.getByText('Replay device',{exact:true}).click();
 await p.getByRole('cell',{name:'7.000',exact:true}).waitFor();
 const download=p.waitForEvent('download');await p.getByText('Export device CSV').click();
 const lines=fs.readFileSync(await (await download).path(),'utf8').trim().split(/\r?\n/);
 assert.ok(lines.shift().includes('gz_lp [rad/s]'));assert.equal(lines.length,2);
 const w=Math.PI/10,b0=(1-Math.cos(w))/(2*(1+Math.sin(w)/Math.sqrt(2)));
 lines.forEach((line,i)=>{const row=line.split(',').map(Number);assert.equal(row[0],[10,13][i]);assert.equal(row[1],row[0]*10000);assert.equal(row[3],2*i);
 for(let j=0;j<6;j++){assert.equal(row[4+j],1+i+j);assert.ok(Math.abs(row[10+j]-b0*(1+i+j))<1e-10)}});
 console.log('Mosquitto restart, resubscription, retained/duplicate exclusion, gap, six filtered channels, persisted replay and CSV passed');
 }finally{if(browser)await browser.close();if(broker&&broker.exitCode===null)await stop()}
})().catch(e=>{console.error(e);process.exit(1)});
