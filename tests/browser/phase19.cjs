const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const {spawn}=require('child_process'),fs=require('fs'),assert=require('assert/strict');
(async()=>{
 const pub=spawn(process.env.EIE_ROS_PYTHON||'python3',['tests/browser/imu_publisher.py'],{stdio:['pipe','pipe','inherit']});
 let browser;
 try{
 await new Promise((resolve,reject)=>{pub.stdout.once('data',resolve);pub.once('exit',()=>reject(Error('ROS publisher exited')))});
 browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=()=>p.locator('.tabbar').getByText('Devices',{exact:true}).click();
 await open();await p.getByLabel('Transport').selectOption('ros2');
 await p.locator('#imu-topics option[value="/phase19/reference"]').waitFor({state:'attached'});
 await p.getByLabel('ROS topic').fill('/phase19/reference');
 await p.getByLabel('Reliability').selectOption('reliable');await p.getByLabel('Durability').selectOption('transient_local');await p.getByLabel('Keep-last depth').fill('12');
 await p.getByText('Record device',{exact:true}).click();await p.getByText(/^1 matched publisher/).waitFor();
 for(let i=0;i<3;i++){pub.stdin.write(i+'\n');await p.getByRole('cell',{name:(6+i).toFixed(3),exact:true}).waitFor()}
 await p.getByText(/Simulation clock 2 s/).waitFor();await p.getByText('Stop device',{exact:true}).click();
 const key=await p.getByLabel('Device recording').inputValue();await p.reload();await open();await p.getByLabel('Device recording').selectOption(key);
 const metadata=await (await p.request.get(process.env.EIE_TEST_URL+'/api/xyz/devices/'+key+'/metadata')).json();
 assert.deepEqual(metadata.ros2,{topic:'/phase19/reference',reliability:'reliable',durability:'transient_local',depth:12});
 await p.getByText('Replay device',{exact:true}).click();await p.getByRole('cell',{name:'8.000',exact:true}).waitFor();
 const dl=p.waitForEvent('download');await p.getByText('Export device CSV').click();
 const lines=fs.readFileSync(await (await dl).path(),'utf8').trim().split(/\r?\n/);
 assert.ok(lines.shift().includes('gz_lp [rad/s]'));assert.equal(lines.length,3);
 const w=Math.PI/10,b0=(1-Math.cos(w))/(2*(1+Math.sin(w)/Math.sqrt(2)));
 lines.forEach((line,i)=>{const r=line.split(',');assert.equal(+r[0],i);assert.equal(+r[16],[1700000000,1700000000,2][i]);assert.equal(+r[17],[123456789,133456789,111222333][i]);assert.equal(r[18],'imu_link');assert.equal(r[22],i===2?'':'1.0');assert.equal(+r[23],+r[16]);
 for(let j=0;j<6;j++){assert.equal(+r[4+j],1+i+j);if(i!==1)assert.ok(Math.abs(+r[10+j]-b0*(1+i+j))<1e-10)}});
 console.log('ROS 2 real DDS discovery, QoS, clock reset, six channels, filter reset, replay and CSV passed.');
 }finally{pub.stdin.end();if(browser)await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
