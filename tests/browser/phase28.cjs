const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('node:fs');
const udp=require('node:dgram');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const python=(code,...args)=>execFileSync(process.env.EIE_TEST_PYTHON||'.venv/bin/python',['-c',code,...args]);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const source=udp.createSocket('udp4'),probe=udp.createSocket('udp4');
 try{
  await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
  const p=await browser.newPage();await p.goto(process.env.EIE_TEST_URL);
  const devices=()=>p.locator('.tabbar').getByRole('button',{name:'Devices',exact:true}).click();
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await devices();await p.getByLabel('Transport').selectOption('udp');await p.getByLabel('UDP port').fill(String(port));
  await click('Record device');await p.getByText('Export device CSV',{exact:true}).waitFor();
  for(const [i,t] of [[7,1000010],[8,1011999],[10,1030543]]){
   await new Promise((r,j)=>source.send([i,t,1,2,3,4,5,i+.125].join(','),port,'127.0.0.1',e=>e?j(e):r()));
  }
  await p.getByRole('cell',{name:'10.125',exact:true}).waitFor();await click('Stop device');
  async function download(){
   const event=p.waitForEvent('download');await p.getByText('Export device MAT',{exact:true}).click();return (await event).path();
  }
  const original=await download();
  const csv=async()=> (await p.request.get(process.env.EIE_TEST_URL+await p.getByText('Export device CSV').getAttribute('href'))).text();
  const reference=await csv(),oldKey=await p.getByLabel('Device recording').inputValue();
  await p.getByLabel('Import MAT file').setInputFiles({name:'captured.mat',mimeType:'application/octet-stream',buffer:fs.readFileSync(original)});
  await click('Import as device recording');await p.getByText('Imported 3 samples').waitFor();
  const key=await p.getByLabel('Device recording').inputValue();assert.notEqual(key,oldKey);
  await p.reload();await devices();await p.getByLabel('Device recording').selectOption(key);await click('Replay device');
  await p.getByRole('cell',{name:'10.125',exact:true}).waitFor();assert.equal(await csv(),reference);
  const second=await download();
  python(`from scipy.io import loadmat
import sys,numpy as n
a,b=[loadmat(f) for f in sys.argv[1:]]
for k in a:
 if not k.startswith('_'): n.testing.assert_array_equal(a[k],b[k])
for k in ['ax','ay','az','gx','gy','gz']: assert a[k].shape==a[k+'_lp'].shape==(3,1)
assert a['device_time_us'].dtype==n.int64 and a['host_arrival_us'].dtype==n.int64
assert a['device_time_us'].ravel().tolist()==[1000010,1011999,1030543]
assert a['missing_before'].ravel().tolist()==[0,0,1]
assert [x.item() for x in a['channel_units'].flat]==(['m/s²']*3+['rad/s']*3)*2`,original,second);
  const external=python(`import io,sys,numpy as n,h5py
buf=io.BytesIO()
with h5py.File(buf,'w') as f:
 for name,a,cls in [('M',n.arange(18,dtype=float).reshape(6,3),'double'),('ticks',n.array([[2**53+17,2**53+200,2**53+333]],dtype='int64'),'int64')]:
  f.create_dataset(name,data=a).attrs['MATLAB_class']=cls.encode()
sys.stdout.buffer.write(buf.getvalue())`);
  await p.getByLabel('Import MAT file').setInputFiles({name:'external.mat',mimeType:'application/octet-stream',buffer:external});
  await p.getByLabel('Device timestamp variable').selectOption({label:'ticks'});
  await p.getByLabel('ax variable',{exact:true}).selectOption({label:'M(:, 2)'});
  await p.getByLabel('ay variable',{exact:true}).selectOption({label:'M(:, 1)'});
  for(const axis of ['ax','ay','az'])await p.getByLabel(axis+' unit',{exact:true}).fill('g');
  for(const axis of ['gx','gy','gz'])await p.getByLabel(axis+' unit',{exact:true}).fill('deg/s');
  await click('Import as device recording');await p.getByText('Imported 3 samples').waitFor();
  const mapped=await download();
  python(`import sys,numpy as n
from scipy.io import loadmat
d=loadmat(sys.argv[1]);assert d['ax'].ravel().tolist()==[3,4,5] and d['ay'].ravel().tolist()==[0,1,2]
assert d['device_time_us'].ravel().tolist()==[2**53+17,2**53+200,2**53+333]
assert [x.item() for x in d['channel_units'].flat]==['g']*3+['deg/s']*3
assert d['host_arrival_us'].size==0`,mapped);
  console.log('Six raw and six filtered channels, both clocks, units, gaps, persistent replay, CSV and MAT re-export matched. External HDF5 column selection, units and int64 precision passed.');
 }finally{source.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
