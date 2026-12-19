const { chromium } = require(process.env.EIE_PLAYWRIGHT_MODULE || 'playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.EIE_CHROME, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({baseURL:process.env.EIE_TEST_URL});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const button = name => page.getByRole('button', {name, exact:true});
    const devices = () => page.locator('.tabbar').getByRole('button', {name:'Devices', exact:true}).click();
    const recordings = page.getByLabel('Device recording');
    const axes = ['ax','ay','az','gx','gy','gz'];
    const shots = [];
    await page.goto(process.env.EIE_TEST_URL);
    await devices();
    await page.getByLabel('Serial port',{exact:true}).selectOption(process.env.EIE_SERIAL_PORT);
    await page.getByLabel('Pre-trigger samples').fill('3');
    await page.getByLabel('Post-trigger samples').fill('2');
    await button('Arm IMU shot').click();
    await page.getByText('Armed',{exact:false}).last().waitFor();
    await button('Stop device').click();
    for (const [index, axis] of axes.entries()) {
      const edge = index % 2 ? 'falling' : 'rising';
      await page.getByLabel('Trigger axis').selectOption(axis);
      await page.getByLabel('Trigger edge').selectOption(edge);
      await button('Arm IMU shot').click();
      await page.getByText('Armed',{exact:false}).last().waitFor();
      const samples = seq => axes.map((_, j) => j === index ? ((seq-12)*(index%2?-1:1) || 0) : 100*j+seq);
      // A gap interrupts the first crossing during post-trigger capture.
      for (const seq of [0,1,2,3,4,8,9,10,11,12,13,14,15]) {
        const values = samples(seq);
        if (seq===4) values[index]=0;
        fs.writeSync(+process.env.EIE_XYZ_MASTER, [seq,seq*10000,...values].join(',')+'\n');
      }
      await page.getByText('Shot saved',{exact:false}).last().waitFor();
      const key = await recordings.inputValue();
      assert.ok(key);
      shots.push({key,axis,edge,samples});
    }
    await page.reload();
    await page.getByLabel('Acquisition mode').selectOption('Replay');
    await devices();
    assert.equal((await (await page.request.get('/api/xyz/devices')).json()).length,6);
    for (const {key,axis,edge,samples} of shots) {
      await recordings.selectOption(key);
      await button('Replay device').click();
      await page.getByText(new RegExp('Trigger · '+axis+' '+edge+'.*sequence 12')).waitFor();
      const cells = page.getByRole('cell');
      await page.waitForFunction(expected=>document.querySelector('tbody td')?.textContent===expected,samples(14)[0].toFixed(3));
      assert.deepEqual((await cells.allTextContents()).slice(0,6),samples(14).map(x=>x.toFixed(3)));
      const rows = await (await page.request.get('/api/xyz/'+key+'/rows')).json();
      assert.equal(rows.length,6);
      rows.forEach((row,i)=>{
        const seq=9+i;
        assert.equal(row[0],seq);
        assert.equal(row[1],seq*10000);
        assert.deepEqual(row.slice(4,10),samples(seq));
        assert.equal(row.length,16);
      });
    }
    assert.deepEqual(errors,[]);
    console.log('PASS all six serial trigger axes, rising/falling, cancellation, gap recovery, persisted six-channel windows and UI replay');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
