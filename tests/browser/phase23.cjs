const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const {spawn}=require('child_process'),net=require('net'),assert=require('assert/strict');
(async()=>{
 const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const broker=spawn(process.env.EIE_BROKER||'mosquitto',['-p',String(port)],{stdio:'ignore'});let browser,pub;
 try{
 await new Promise(r=>setTimeout(r,300));
 pub=spawn(process.env.EIE_ROS_PYTHON||'python3',['tests/browser/robotics_publisher.py',String(port)],{stdio:['pipe','pipe','inherit']});
 await new Promise((r,j)=>{pub.stdout.once('data',r);pub.once('exit',()=>j(Error('Publisher exited')))});
 browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=async()=>{await p.locator('.tabbar').getByText('Devices',{exact:true}).click();await p.getByText('Multi-device session',{exact:true}).click()};
 await open();await p.getByLabel('Device ID').fill('robot');await p.getByLabel('Transport').selectOption('ros2');
 await p.locator('#imu-topics option[value="/robot/imu"]').waitFor({state:'attached'});await p.getByLabel('ROS topic').fill('/robot/imu');await p.getByText('Add configured device').click();
 await p.getByLabel('Device ID').fill('motor');await p.getByLabel('Transport').selectOption('mqtt');await p.getByLabel('Broker host').fill('127.0.0.1');await p.getByLabel('Broker port').fill(String(port));await p.getByLabel('Topic',{exact:true}).fill('sensors/motor');await p.getByLabel('Sample rate (Hz)').fill('50');await p.getByText('Add configured device').click();
 await p.getByText('Record session',{exact:true}).click();await p.getByText(/^1 matched ROS publisher/).waitFor();await p.getByText(/^Subscribed ·/).waitFor();
 pub.stdin.write('capture\n');
 await p.getByText(/192 samples · 0 missing/).waitFor();await p.getByText(/96 samples · 0 missing/).waitFor();
 await p.getByText('Robotics and IoT lab',{exact:true}).click();await p.getByText(/Relative timing unverified/).waitFor();
 await p.getByText('Stop session',{exact:true}).click();const key=await p.getByLabel('Saved session').inputValue();await p.reload();await open();await p.getByLabel('Saved session').selectOption(key);
 await p.getByText('Clock alignment',{exact:true}).click();await p.getByLabel('Reference clock').selectOption('robot');await p.getByLabel('Matched events').fill('motor,0,0,fit\nmotor,128,64,fit\nmotor,64,32,check');await p.getByText('Calibrate clocks').click();await p.getByRole('table',{name:'Clock alignment report'}).waitFor();
 await p.getByText('Replay session',{exact:true}).click();await p.getByText(/^Replay complete/).waitFor();
 await p.getByText('Robotics and IoT lab',{exact:true}).click();await p.getByLabel('Lab reference device').selectOption('robot');await p.getByLabel('Lab response device').selectOption('motor');await p.getByLabel('Pair frequency').selectOption('3');
 await p.getByText(/Held-out event residuals.*0.9999 µs/).waitFor();
 const measurement=p.getByLabel('Pair measurement');
 function numbers(s){return s.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number)}
 const [coh,phase,gain]=numbers(await measurement.innerText());assert.ok(coh>.999);assert.ok(Math.abs(phase)<.05);assert.ok(Math.abs(gain-6.0206)<.01);
 await p.getByLabel('Lab response channel').selectOption('ax_lp');
 const filtered=numbers(await measurement.innerText());assert.ok(filtered[1]<-40);assert.ok(filtered[2]<gain-1);
 const paths=await p.getByRole('img',{name:'Cross-device time overlay'}).locator('path').evaluateAll(ps=>ps.map(s=>s.getAttribute('d')));
 assert.equal(paths.length,3);assert.ok(paths.slice(1).every(s=>s.includes('L')));
 console.log('192 DDS and 96 MQTT samples; aligned replay, raw 2x gain, coherence, phase, filtered attenuation and timing quality passed',filtered)
 }finally{if(pub)pub.stdin.end();if(browser)await browser.close();broker.kill()}
})().catch(e=>{console.error(e);process.exit(1)});
