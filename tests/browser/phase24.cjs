const {chromium} = require(process.env.EIE_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.EIE_CHROME, args:[
    '--no-sandbox', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture='+process.env.EIE_VOICE_WAV
  ]});
  try {
    const page = await browser.newPage({permissions:['microphone'],viewport:{width:1600,height:950}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function(...args) {
        const result = connect.apply(this,args);
        if (this instanceof GainNode && args[0] instanceof AudioDestinationNode) {
          const tap = this.context.createAnalyser();
          tap.fftSize = 4096;
          tap.smoothingTimeConstant = 0;
          connect.call(this,tap);
          window.monitorTap = tap;
        }
        return result;
      };
    });
    await page.goto(process.env.EIE_TEST_URL);
    await page.locator('.tabbar').getByRole('button',{name:'Labs',exact:true}).click();
    await page.locator('.labTabs').getByRole('button',{name:'Audio DSP'}).click();
    await page.getByLabel('Voice low-pass').selectOption('1000');
    const button = name => page.getByRole('button',{name,exact:true});
    await button('Start voice microphone').click();
    await page.getByText(/Raw peak 0\.[1-9]/).waitFor();
    async function tones() {
      await page.waitForTimeout(350);
      return page.evaluate(() => {
        const tap = window.monitorTap;
        const bins = new Float32Array(tap.frequencyBinCount);
        tap.getFloatFrequencyData(bins);
        return [500,6000].map(hz => bins[Math.round(hz*tap.fftSize/tap.context.sampleRate)]);
      });
    }
    assert((await tones()).every(x => x < -100));
    await page.getByLabel('Monitor in headphones').check();
    const filtered = await tones();
    assert(filtered[0] > -60 && filtered[0]-filtered[1] > 22, String(filtered));
    await page.getByLabel('Bypass voice filters').check();
    const bypass = await tones();
    assert(Math.abs(bypass[0]-bypass[1]) < 5, String(bypass));
    await page.getByLabel('Bypass voice filters').uncheck();
    await page.getByLabel('Monitor in headphones').uncheck();
    assert((await tones()).every(x => x < -100));
    await button('Record voice take').click();
    await page.waitForTimeout(1300);
    await button('Finish voice take').click();
    await page.getByLabel('Filtered voice playback',{exact:true}).waitFor();
    await button('Stop microphone').click();
    const stats = [];
    for (const name of ['Raw','Filtered']) {
      const player = page.getByLabel(name+' voice playback',{exact:true});
      stats.push(await player.evaluate(async el => {
        const v = new DataView(await (await fetch(el.src)).arrayBuffer());
        const fs=v.getUint32(24,true), frames=v.getUint32(40,true)/2;
        const amps=[500,6000].map(hz => {
          let re=0, im=0;
          for (let i=0;i<fs/2;i++) {
            const x=v.getInt16(44+2*(i+2048),true)/32768, a=2*Math.PI*hz*i/fs;
            re+=x*Math.cos(a); im+=x*Math.sin(a);
          }
          return 4*Math.hypot(re,im)/fs;
        });
        await el.play();
        return {fs,frames,amps};
      }));
      await page.waitForFunction(label => document.querySelector('audio[aria-label="'+label+'"]').currentTime > .1,name+' voice playback');
      await player.evaluate(el => el.pause());
    }
    const [a,b]=stats;
    assert.equal(a.frames,b.frames); assert.equal(a.fs,b.fs); assert(a.frames>a.fs*.8);
    assert(a.amps.every(x => x>.04)); assert(b.amps[0]/a.amps[0]>.75 && b.amps[0]/a.amps[0]<1.25);
    const attenuation=20*Math.log10(a.amps[1]/b.amps[1]); assert(attenuation>22);
    assert.deepEqual(errors,[]);
    console.log('Voice capture, headphone monitor mute/filter/bypass, and both WAV players passed.',{frames:a.frames,rate:a.fs,attenuationDb:attenuation});
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exit(1);});
