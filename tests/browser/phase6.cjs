const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const dgram=require('node:dgram'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME, args:['--no-sandbox']});
 const sender=dgram.createSocket('udp4'), probe=dgram.createSocket('udp4');
 try{
 await new Promise(resolve=>probe.bind(0,'127.0.0.1',resolve));
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=()=>p.locator('.tabbar').getByRole('button',{name:'XYZ',exact:true}).click();
 for(const profile of (process.env.EIE_XYZ_MASTER?['udp','esp32','stm32']:['udp'])){
 await p.reload();await open();await p.getByLabel('XYZ source').selectOption(profile);
 if(profile!=='udp')await p.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);
 if(profile==='udp')await p.getByRole('spinbutton').last().fill(String(port));
 const branching=process.env.EIE_XYZ_GRAPH==='1';
 if(branching){
  await p.getByText('Live branching pipeline',{exact:true}).click();
  for(let i=0;i<3;i++)await p.getByText('Add branch',{exact:true}).click();
  await p.getByLabel('Operation B2').selectOption('subtract');
  await p.getByLabel('B2 input a').selectOption('B1');
  await p.getByLabel('B2 input b').selectOption('Z');
  await p.getByLabel('Operation B3').selectOption('smooth');
  await p.getByLabel('B3 input a').selectOption('B1');
 }
 await p.getByText('Record XYZ',{exact:true}).click();
 const link=p.getByText('Export XYZ CSV');await link.waitFor();
 const expected=[[10,12000,1,-2,3,0],[12,32000,-4,5,-6,1],[13,42000,7,-8,9,0]];
 if(branching){expected[0].push(-1,-4,-1);expected[1].push(1,7,1);expected[2].push(-1,-10,0)}
 if(profile!=='udp'){const bytes=Buffer.from(expected.map(row=>row.slice(0,5).join(',')).join('\r\n')+'\r\n');require('node:fs').writeSync(+process.env.EIE_XYZ_MASTER,bytes.subarray(0,6));await new Promise(r=>setTimeout(r,50));require('node:fs').writeSync(+process.env.EIE_XYZ_MASTER,bytes.subarray(6));}
 else for(const row of expected)await new Promise((resolve,reject)=>sender.send(row.slice(0,5).join(','),port,'127.0.0.1',e=>e?reject(e):resolve()));
 await p.getByText('Z 9.000',{exact:true}).waitFor();
 if(branching)for(const text of ['B1 -1.000','B2 -10.000','B3 0.000'])await p.getByText(text,{exact:true}).waitFor();
 await p.getByRole('button',{name:'Stop',exact:true}).last().click();
 const key=await p.getByLabel('XYZ recording').inputValue();await p.reload();await open();await p.getByLabel('XYZ recording').selectOption(key);
 const played=p.waitForResponse(r=>r.url().includes('/rows?offset=0'));
 await p.getByText('Replay XYZ',{exact:true}).click();assert.deepEqual(await (await played).json(),expected);
 for(const label of ['X 7.000','Y -8.000','Z 9.000'])await p.getByText(label,{exact:true}).waitFor();
 const download=p.waitForEvent('download');await link.click();const csv=await fs.readFile(await (await download).path(),'utf8');
 if(branching)assert.equal(csv.split(/\r?\n/)[0],'seq,time_us,x,y,z,missing_before,B1,B2,B3');
 assert.deepEqual(csv.trim().split(/\r?\n/).slice(1).map(line=>line.split(',').map(Number)),expected);
 console.log(profile,'XYZ recording, persisted replay and CSV download matched all axes, timestamps and gap counts.');
 }
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
