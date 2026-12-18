const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('fs'),assert=require('assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try{
 const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
 const open=()=>p.locator('.tabbar').getByText('Devices',{exact:true}).click();
 await open();await p.getByLabel('Transport').selectOption('ble');await p.getByText('Scan BLE devices').click();
 await p.getByLabel('Peripheral').selectOption('12:34:56:78:9A:BC');
 await p.getByLabel('Notification characteristic').selectOption({index:1});
 await p.getByText('Record device',{exact:true}).click();
 await p.getByRole('cell',{name:'6.000',exact:true}).waitFor();
 await p.getByText(/^Reconnecting ·/).waitFor();
 await p.getByText(/^Subscribed · Connections 2/).waitFor();
 await p.getByRole('cell',{name:'7.000',exact:true}).waitFor();await p.getByText('Stop device').click();
 const key=await p.getByLabel('Device recording').inputValue();
 await p.reload();await open();await p.getByLabel('Device recording').selectOption(key);await p.getByText('Replay device').click();
 await p.getByRole('cell',{name:'6.000',exact:true}).waitFor();await p.getByRole('cell',{name:'7.000',exact:true}).waitFor();
 const meta=await (await p.request.get(process.env.EIE_TEST_URL+'/api/xyz/devices/'+key+'/metadata')).json();
 assert.equal(meta.ble.address,'12:34:56:78:9A:BC');assert.equal(meta.ble.decoder,'imu20');
 const dl=p.waitForEvent('download');await p.getByText('Export device CSV').click();
 const lines=fs.readFileSync(await (await dl).path(),'utf8').trim().split(/\r?\n/);
 assert.ok(lines.shift().includes('gz_lp [rad/s]'));assert.equal(lines.length,2);
 const w=Math.PI/10,b0=(1-Math.cos(w))/(2*(1+Math.sin(w)/Math.sqrt(2)));
 lines.forEach((l,i)=>{const r=l.split(',').map(Number);assert.equal(r[0],[10,13][i]);assert.equal(r[1],r[0]*10000);assert.equal(r[3],2*i);
 for(let j=0;j<6;j++){assert.equal(r[4+j],1+i+j);assert.ok(Math.abs(r[10+j]-b0*(1+i+j))<1e-10)}});
 console.log('Virtual BLE peripheral: scan, characteristic selection, reconnect, six raw/filtered channels, replay and CSV passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
