const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs'),udp=require('node:dgram');
const ref=JSON.parse(fs.readFileSync(process.env.EIE_FFT_REFERENCE));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 const sender=udp.createSocket('udp4'),probe=udp.createSocket('udp4');
 try{
 await new Promise(r=>probe.bind(0,'127.0.0.1',r));const port=probe.address().port;probe.close();
 for(const source of ['udp','esp32','stm32']){
  const page=await browser.newPage();await page.goto(process.env.EIE_TEST_URL);
  const xyz=()=>page.locator('.tabbar').getByRole('button',{name:'XYZ',exact:true}).click();
  await xyz();await page.getByLabel('XYZ source').selectOption(source);
  if(source==='udp')await page.getByRole('spinbutton').last().fill(String(port));
  else await page.getByLabel('Serial port').selectOption(process.env.EIE_SERIAL_PORT);
  await page.getByText('Live branching pipeline',{exact:true}).click();
  for(const [i,op] of ['lowpass','highpass','notch'].entries()){
   const b='B'+(i+1);await page.getByText('Add branch',{exact:true}).click();
   await page.getByLabel('Operation '+b).selectOption(op);
   await page.getByLabel(b+' input a').selectOption('XYZ'[i]);
   await page.getByLabel('Frequency '+b).fill(String([8,12,24][i]));
   await page.getByLabel('Rate '+b).fill('100');
  }
  const fft=()=>page.getByText('Live FFT analysis',{exact:true}).click();
  const history=async()=>{
   await page.getByText('Cross-spectrum, coherence and phase',{exact:true}).click();
   await page.getByText('Wavelet analysis and scalograms',{exact:true}).click();
   await page.getByText('Spectrogram and waterfall',{exact:true}).click();
  };
  async function images(){
   const output=[];
   await page.getByText(/^13 windows ·/).waitFor();
   for(const view of ['Spectrogram','Waterfall']){
    await page.locator('details').filter({has:page.getByText('Spectrogram and waterfall',{exact:true})}).getByRole('combobox').first().selectOption(view);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    for(const name of ['X','Y','Z','B1','B2','B3']){
     const image=await page.getByLabel(name+' '+view,{exact:true}).evaluate(c=>{
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return {colors:new Set(new Uint32Array(pixels.buffer)).size,url:c.toDataURL()};
     });
     assert.ok(image.colors>3);output.push(image.url);
    }
   }
   for(const [i,name] of ['X','Y','Z','B1','B2','B3'].entries()){
    const result=await page.getByLabel(name+' wavelet scalogram',{exact:true}).evaluate(c=>{
     const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
     return {width:c.width,height:c.height,url:c.toDataURL(),pixels:Array.from(pixels)};
    });
    assert.equal(result.width,256);assert.equal(result.height,6);
    ref.wavelets[i].forEach((expected,j)=>{
     const start=2**(j+1)-1;
     for(let t=0;t<256;t++){
      const offset=4*(j*256+t);
      assert.equal(result.pixels[offset+3],t<start?0:255);
      if(t>=start)assert.ok(Math.abs(result.pixels[offset]-expected[t-start])<=1);
     }
    });
    output.push(result.url);
   }
   await page.getByText('Frequency bins',{exact:true}).click();
   await page.getByText('Transfer function, Bode and group delay',{exact:true}).click();
   await page.locator('summary').filter({hasText:/^Transfer bins$/}).click();
   await page.getByText('Impulse and step response estimates',{exact:true}).click();
   await page.locator('summary').filter({hasText:/^Response samples$/}).click();
   await page.getByText('Pole–zero estimation and stability',{exact:true}).click();
   await page.getByLabel('Reference channel').selectOption('2');
   await page.getByLabel('Response channel').selectOption('2');
   await page.getByText(/Insufficient independent samples/).waitFor();
   await page.getByText('Nyquist plot and stability margins',{exact:true}).click();
   const cols=[2,3,4,6,7,8];
   for(const [pair,reference] of Object.entries(ref.pairs)){
    const [a,b]=pair.split(',').map(Number);
    await page.getByLabel('Reference channel').selectOption(String(cols[a]));
    await page.getByLabel('Response channel').selectOption(String(cols[b]));
    const bins=await page.getByLabel('Pair spectrum bins').locator('tbody tr').evaluateAll(trs=>trs.map(tr=>Array.from(tr.cells,c=>Number(c.textContent))));
    assert.equal(bins.length,reference.length);
    bins.forEach((row,k)=>{
     const expected=reference[k];
     assert.ok(Math.abs(row[0]-expected[0])<1e-7);
     assert.ok(Math.abs(row[1]-expected[1])<1e-8);
     if(expected[1]>1e-12){
      assert.ok(Math.abs(row[2]-expected[2])<1e-6);
      assert.ok(Math.abs((row[3]-expected[3]+540)%360-180)<1e-4);
     }
    });
    const transfer=await page.getByRole('table',{name:'Transfer bins'}).locator('tbody tr').evaluateAll(trs=>trs.map(tr=>Array.from(tr.cells,c=>Number(c.textContent))));
    assert.equal(transfer.length,reference.length);
    for(const [k,row] of transfer.entries()){
     const expected=ref.transfer[pair][k];
     if(reference[k][1]<1e-12)continue;
     for(const j of [1,2,3])assert.ok(Math.abs(row[j]-expected[j])<1e-6*(1+Math.abs(expected[j])));
     assert.ok(Math.abs((row[4]-expected[4]+1800+180)%360-180)<1e-5);
     if(k>0&&k<transfer.length-1&&reference[k-1][1]>1e-12&&reference[k+1][1]>1e-12)
      assert.ok(Math.abs(row[5]-expected[5])<1e-4, pair+' delay '+k);
    }
    for(const label of ['Bode magnitude (dB)','Unwrapped phase (°)','Group delay (ms)']){
     const path=await page.getByRole('img',{name:label,exact:true}).locator('path').getAttribute('d');
     assert.ok(path.includes('L'));output.push(path);
    }
    const samples=await page.getByRole('table',{name:'Estimated response samples'}).locator('tbody tr').evaluateAll(trs=>trs.map(tr=>Array.from(tr.cells,c=>Number(c.textContent))));
    assert.equal(samples.length,64);
    samples.forEach((row,k)=>row.forEach((v,j)=>{
     const expected=ref.responses[pair][k][j];
     assert.ok(Math.abs(v-expected)<1e-7*(1+Math.abs(expected)),pair+' response '+k);
    }));
    const model=ref.models[pair];
    const panel=page.locator('details').filter({has:page.getByRole('table',{name:'Fitted roots'})}).last();
    await panel.getByText(model.status,{exact:true}).waitFor();
    const roots=await page.getByLabel('Fitted roots').locator('tbody tr').evaluateAll(trs=>trs.map(tr=>Array.from(tr.cells).slice(1,3).map(c=>Number(c.textContent))));
    assert.equal(roots.length,model.roots.length);
    for(const start of [0,2]){
     const candidates=roots.slice(start,start+2);
     for(const [re,im] of model.roots.slice(start,start+2)){
      const k=candidates.findIndex(([r,i])=>Math.hypot(re-r,im-i)<1e-5*(1+Math.hypot(re,im)));
      assert.ok(k>=0,pair+' root mismatch');candidates.splice(k,1);
     }
    }
    const summary=page.getByText('Root locus and closed-loop stability',{exact:true});
    if(!await page.getByLabel('Closed-loop gain',{exact:true}).isVisible())await summary.click();
    for(const [gain,expected] of Object.entries(ref.loops[pair])){
     await page.getByLabel('Closed-loop gain',{exact:true}).fill(gain);
     await page.getByText('Closed loop: '+expected.status,{exact:true}).waitFor();
     const selected=await page.getByRole('table',{name:'Closed-loop poles'}).locator('tbody tr').evaluateAll(trs=>trs.map(tr=>Array.from(tr.cells,c=>Number(c.textContent))));
     const remaining=selected.slice();
     for(const [re,im] of expected.roots){
      const idx=remaining.findIndex(([r,i])=>Math.hypot(r-re,i-im)<1e-5*(1+Math.hypot(re,im)));
      assert.ok(idx>=0,pair+' gain '+gain);remaining.splice(idx,1);
     }
     output.push(JSON.stringify(selected));
    }
    const dots=await page.getByRole('img',{name:'Closed-loop root locus'}).locator('circle[fill^="hsl"]').evaluateAll(cs=>cs.map(c=>[c.getAttribute('cx'),c.getAttribute('cy')]));
    assert.equal(dots.length,402);output.push(JSON.stringify(dots));
    const crossings=await page.getByLabel('Measured margin crossovers').locator('tbody tr').evaluateAll(trs=>trs.map(tr=>[tr.cells[0].textContent,Number(tr.cells[1].textContent),parseFloat(tr.cells[2].textContent)]));
    assert.equal(crossings.length,ref.margins[pair].length,pair+' crossover count');
    crossings.forEach(([kind,hz,value],k)=>{
     const [expectedKind,f,v]=ref.margins[pair][k];assert.equal(kind,expectedKind);
     assert.ok(Math.abs(hz-f)<1e-5,JSON.stringify({pair,k,hz,f,value,v}));assert.ok(Math.abs(value-v)<1e-4,JSON.stringify({pair,k,hz,f,value,v}));
    });
    const paths=await page.getByRole('img',{name:'Measured Nyquist locus'}).locator('path').evaluateAll(ps=>ps.map(p=>p.getAttribute('d')));
    output.push(JSON.stringify(paths),JSON.stringify(crossings));
    output.push(JSON.stringify(roots),JSON.stringify(samples));
    output.push(JSON.stringify(transfer),JSON.stringify(bins));
   }
   return output;
  }
  await history();await fft();await page.getByText('Record XYZ',{exact:true}).click();
  const link=page.getByText('Export XYZ CSV');await link.waitFor();
  for(const row of ref.rows){
   const line=row.slice(0,5).join(',')+'\n';
   if(source==='udp')await new Promise((r,j)=>sender.send(line,port,'127.0.0.1',e=>e?j(e):r()));
   else fs.writeSync(+process.env.EIE_XYZ_MASTER,line);
   if(row[0]%16===0)await new Promise(r=>setTimeout(r,10));
  }
  async function checkPeaks(){for(const text of ref.peaks)await page.getByText(text,{exact:true}).waitFor()}
  await checkPeaks();const live=await images();await page.getByRole('button',{name:'Stop',exact:true}).last().click();
  const key=await page.getByLabel('XYZ recording').inputValue();await page.reload();await xyz();
  await page.getByLabel('XYZ recording').selectOption(key);await history();await fft();await page.getByText('Replay XYZ',{exact:true}).click();await checkPeaks();
  assert.deepEqual(await images(),live);
  const dl=page.waitForEvent('download');await link.click();
  const lines=fs.readFileSync(await (await dl).path(),'utf8').trim().split(/\r?\n/);
  assert.equal(lines.shift(),'seq,time_us,x,y,z,missing_before,B1,B2,B3');assert.equal(lines.length,ref.rows.length);
  lines.forEach((l,i)=>l.split(',').forEach((v,j)=>assert.ok(Math.abs(+v-ref.rows[i][j])<1e-10)));
  console.log(source,'eight root loci and closed-loop poles at gains 0, 1 and 5 matched reference and replay; prior analysis checks passed');await page.close();
 }
 }finally{sender.close();await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
