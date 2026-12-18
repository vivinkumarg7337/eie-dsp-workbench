const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('fs'),udp=require('dgram'),assert=require('assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const sender=udp.createSocket('udp4'),probe=udp.createSocket('udp4');await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
 try{
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=async()=>{await p.locator('.tabbar').getByText('Devices',{exact:true}).click();await p.getByText('Multi-device session',{exact:true}).click()};
 await open();
 await p.getByLabel('Device ID').fill('motor');await p.getByLabel('Transport').selectOption('esp32');await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);await p.getByText('Add configured device').click();
 await p.getByLabel('Device ID').fill('base');await p.getByLabel('Transport').selectOption('udp');await p.getByLabel('UDP port').fill(String(port));await p.getByLabel('Sample rate (Hz)').fill('50');await p.getByText('Add configured device').click();await p.getByText('Record session').click();
 const track=id=>p.getByRole('region',{name:id+' session track'});
 for(const id of ['base','motor'])await track(id).getByText(/^Recording/).waitFor();
 function line(seq,dt){return [seq,(seq*dt)%2**32,...Array.from({length:6},(_,i)=>seq+i)].join(',')+'\n'}
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const send=seq=>new Promise((r,j)=>sender.send(line(seq,20000),port,'127.0.0.1',e=>e?j(e):r()));
 // The fixture emits the same wrapping microsecond clock as the embedded boards.
 const duration=Number(process.env.EIE_SOAK_SECONDS||600);
 assert(Number.isInteger(duration)&&duration>=10&&duration<=86400);
 const stamps={motor:[],base:[]},cpu=[],rss=[],pid=process.env.EIE_SERVER_PID;
 const ticks=Number(require('child_process').execFileSync('getconf',['CLK_TCK']));
 function usage(){const fields=fs.readFileSync('/proc/'+pid+'/stat','utf8').split(') ')[1].split(' ');return (+fields[11]+ +fields[12])/ticks}
 let lastCpu=usage(),lastTime=performance.now();
 await p.evaluate(()=>{window.framesSeen=0;const frame=()=>{window.framesSeen++;requestAnimationFrame(frame)};requestAnimationFrame(frame)});
 const start=performance.now();
 for(let seq=0;seq<duration*100;seq++){
  await pause(Math.max(0,start+seq*10-performance.now()));
  stamps.motor.push(Date.now());fs.writeSync(+process.env.EIE_XYZ_MASTER,line(seq,10000));
  if(seq%2===0){stamps.base.push(Date.now());await send(seq/2)}
  if(seq%100===99){const now=performance.now(),u=usage();cpu.push(100000*(u-lastCpu)/(now-lastTime));lastTime=now;lastCpu=u;
   rss.push(Number(fs.readFileSync('/proc/'+pid+'/status','utf8').match(/VmRSS:\s+(\d+)/)[1])/1024)}
 }
 const fps=await p.evaluate(()=>window.framesSeen)*1000/(performance.now()-start);
 for(const id of ['motor','base'])await track(id).getByText(new RegExp(stamps[id].length+' samples')).waitFor();
 await p.getByText('Stop session',{exact:true}).click();
 const key=await p.getByLabel('Saved session').inputValue();await p.reload();await open();await p.getByLabel('Saved session').selectOption(key);
 await p.getByText('Replay session',{exact:true}).click();await p.getByText(/^Replay complete/).waitFor({timeout:(duration+60)*1000});
 const download=p.waitForEvent('download');await p.getByText('Export session CSV').click();
 const rows=fs.readFileSync(await (await download).path(),'utf8').trim().split(/\r?\n/),header=rows.shift().split(',');
 const latency={motor:[],base:[]};
 for(const line of rows){const row=line.split(','),id=row[0],seq=+row[1];assert.equal(seq,latency[id].length);assert.equal(+row[4],0);
  assert.equal(+row[2],seq*(id==='motor'?10000:20000));
  for(const [i,axis] of ['ax','ay','az','gx','gy','gz'].entries())assert.equal(+row[header.indexOf(id+'.'+axis+' ['+(i<3?'m/s²':'rad/s')+']')],seq+i);
  latency[id].push(+row[3]/1000-stamps[id][seq]);
 }
 function stats(values){values.sort((a,b)=>a-b);return {median:values[Math.floor(values.length*.5)],p95:values[Math.ceil(values.length*.95)-1],max:values.at(-1)}}
 for(const id of ['motor','base']){assert.equal(latency[id].length,stamps[id].length);await track(id).getByText(new RegExp(stamps[id].length+' samples · 0 missing')).waitFor()}
 console.log(JSON.stringify({seconds:duration,serialSamples:stamps.motor.length,udpSamples:stamps.base.length,lost:0,serialLatencyMs:stats(latency.motor),udpLatencyMs:stats(latency.base),serverCpuPercent:stats(cpu),serverRssMiB:stats(rss),browserAnimationFps:fps,platform:require('os').release(),chrome:browser.version()},null,2));
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
