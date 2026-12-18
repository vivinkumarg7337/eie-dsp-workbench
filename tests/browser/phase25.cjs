const assert = require('node:assert/strict');
const {chromium} = require(process.env.EIE_PLAYWRIGHT_MODULE || 'playwright-core');
const {execFileSync} = require('node:child_process');

(async () => {
  const options = {executablePath:process.env.EIE_CHROME,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']};
  const sender = await chromium.launch({...options,args:[...options.args,'--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+process.env.EIE_VOICE_WAV]});
  let client;
  try {
    const page = await sender.newPage({permissions:['microphone']});
    await page.goto(process.env.EIE_TEST_URL);
    await page.locator('.tabbar').getByRole('button',{name:'Labs',exact:true}).click();
    await page.locator('.labTabs').getByRole('button',{name:'Audio DSP'}).click();
    await page.getByLabel('Voice low-pass').selectOption('1000');
    const click = name => page.getByRole('button',{name,exact:true}).click();
    let phone,jointKey;
    if(process.env.EIE_PHONE_TEST){
      await page.getByLabel('Voice microphone').selectOption('phone');
      await page.getByLabel('Record six-axis IMU with voice').check();
      await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(Error('Desktop microphone disabled for phone test'))});
    }
    await click('Start voice microphone');
    if(process.env.EIE_PHONE_TEST){
      await page.getByLabel('Phone pairing link').waitFor();
      phone=await sender.newPage({permissions:['microphone','accelerometer','gyroscope'],ignoreHTTPSErrors:true,isMobile:true});
      const qr=await page.getByAltText('Phone pairing QR code').screenshot();
      const link=execFileSync('.venv/bin/python',['-c',"import cv2,numpy as n,sys;im=cv2.imdecode(n.frombuffer(sys.stdin.buffer.read(),n.uint8),1);print(cv2.wechat_qrcode_WeChatQRCode().detectAndDecode(im)[0][0])"],{input:qr,encoding:'utf8'}).trim();
      assert.equal(link,await page.getByLabel('Phone pairing link').inputValue());
      await phone.goto(link);
      await phone.getByText('Send microphone',{exact:true}).click();
      await phone.getByText('Sending voice',{exact:true}).waitFor();
    }
    await click('Start call microphone');
    await page.getByText(/Select EIE_Filtered_Voice/).waitFor({timeout:10000}).catch(async e=>{throw Error((await page.locator('[role=alert]').allTextContents()).join(' ')||e.message)});
    client = await chromium.launch(options);
    const call = await client.newPage({permissions:['microphone']});
    await call.goto(process.env.EIE_TEST_URL+'/voice-recorder.js');
    await call.evaluate(async () => {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mic = devices.find(d=>d.kind==='audioinput' && /EIE[ _]Filtered[ _]Voice/i.test(d.label) && d.deviceId!=='default');
      if(!mic)throw Error('Call device missing: '+devices.map(d=>d.label).join(', '));
      const audio = await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:mic.deviceId},echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      const tx=new RTCPeerConnection(),rx=new RTCPeerConnection();
      window.peers=[tx,rx];
      const received = new Promise(resolve=>rx.ontrack=e=>resolve(new MediaStream([e.track])));
      async function description(peer,desc){
        await peer.setLocalDescription(desc);
        if(peer.iceGatheringState!=='complete')await new Promise(resolve=>peer.onicegatheringstatechange=()=>{if(peer.iceGatheringState==='complete')resolve()});
        return peer.localDescription;
      }
      tx.addTrack(audio.getAudioTracks()[0],audio);
      await rx.setRemoteDescription(await description(tx,await tx.createOffer()));
      await tx.setRemoteDescription(await description(rx,await rx.createAnswer()));
      const ctx=new AudioContext();
      await ctx.resume();
      const remote=await received;
      const playout=document.createElement('audio');playout.srcObject=remote;
      document.body.append(playout);await playout.play();
      const src=ctx.createMediaStreamSource(remote);
      const localTap=ctx.createAnalyser();ctx.createMediaStreamSource(audio).connect(localTap);
      window.localTap=localTap;
      const tap=ctx.createAnalyser();tap.fftSize=8192;tap.smoothingTimeConstant=0;
      src.connect(tap);window.callTap=tap;
    });
    async function spectrum(){
      return call.evaluate(()=>{
        const tap=window.callTap,bins=new Float32Array(tap.frequencyBinCount);
        tap.getFloatFrequencyData(bins);
        return [500,6000].map(f=>{
          const i=Math.round(f*tap.fftSize/tap.context.sampleRate);
          return Math.max(...bins.slice(i-2,i+3));
        });
      });
    }
    async function measure(predicate){
      let values;
      for(let i=0;i<60;i++){
        await call.waitForTimeout(150); values=await spectrum();
        if(values.every(Number.isFinite)&&predicate(...values))return values;
      }
      const debug=await call.evaluate(async ()=>{
        const bins=new Float32Array(window.localTap.frequencyBinCount);
        window.localTap.getFloatFrequencyData(bins);
        return [Math.max(...bins),window.callTap.context.state,window.peers[0].connectionState,
          [...(await window.peers[1].getStats()).values()].filter(s=>s.type==='inbound-rtp').map(s=>[s.packetsReceived,s.totalAudioEnergy])];
      });
      throw Error('Unexpected far-end spectrum: '+values+' input diagnostics '+JSON.stringify(debug));
    }
    const filtered=await measure((lo,hi)=>lo>-55 && lo-hi>20);
    if(phone){
      await click('Record voice take');
      await phone.evaluate(()=>{window.fakeMotion=setInterval(()=>window.dispatchEvent(new DeviceMotionEvent('devicemotion',{
        accelerationIncludingGravity:{x:1,y:2,z:3},rotationRate:{beta:90,gamma:180,alpha:-90}
      })),20)});
      await page.getByText(/Link RTT [0-9.]+ ms · Audio jitter [0-9.]+ ms/).waitFor();
      const href=await page.getByText('Export phone IMU CSV').getAttribute('href');jointKey=href.split('/').at(-2);
      await page.waitForTimeout(600);
      // Drop the live signaling connection without sending the explicit user disconnect message.
      await phone.evaluate(()=>socket.close(4000,'test interruption'));
      await page.getByText(/Waiting for phone to reconnect/).waitFor();
      await phone.getByText('Sending voice',{exact:true}).waitFor();
      await page.getByText(/Phone connected/).waitFor();
      await page.waitForTimeout(700);
      await measure((lo,hi)=>lo>-55&&lo-hi>20);
      await click('Finish voice take');
      assert.equal(href,await page.getByText('Export phone IMU CSV').getAttribute('href'));
      const result=await page.request.get(process.env.EIE_TEST_URL+href);
      const data=(await result.text()).trim().split(/\r?\n/).slice(1).map(l=>l.split(',').map(Number));
      assert(data.length>=32);
      assert(data.some(row=>row[3]>0),'missing samples across disconnect');
      for(const row of data)assert.deepEqual(row.slice(4),[1,2,3,Math.PI/2,Math.PI,-Math.PI/2]);
      console.log('QR decoded; filtered call and joint voice/IMU capture resumed with the same take.',{rows:data.length,metrics:await page.getByText(/Link RTT/).textContent()});
    }
    await page.getByLabel('Bypass voice filters').check();
    const bypass=await measure((lo,hi)=>lo>-55 && Math.abs(lo-hi)<6);
    await click('Stop call microphone');
    for(let i=0;i<30 && execFileSync('pactl',['list','short','sources'],{encoding:'utf8'}).includes('eie_voice_');i++)await page.waitForTimeout(100);
    assert(!execFileSync('pactl',['list','short','sources'],{encoding:'utf8'}).includes('eie_voice_'));
    await click('Start call microphone');await page.getByText(/Select EIE_Filtered_Voice/).waitFor();
    if(phone){

      const download=page.waitForEvent('download');await click('Download MATLAB take');
      const path=await (await download).path();
      execFileSync(process.env.EIE_TEST_PYTHON||'.venv/bin/python',['-c',
        "from scipy.io import loadmat;import sys,numpy as n;m=loadmat(sys.argv[1]);a=m['raw'];b=m['filtered'];assert m['Fs'].item()>8000 and len(a)>8000 and a.shape==b.shape and n.std(a)>.01",path]);
      await phone.getByText('Disconnect',{exact:true}).click();
      await page.getByText('Phone disconnected.',{exact:true}).waitFor();
      await page.locator('.tabbar').getByRole('button',{name:'Devices',exact:true}).click();
      await page.getByLabel('Device recording').selectOption(jointKey);await click('Replay device');
      await page.getByRole('cell',{name:'3.142',exact:true}).waitFor();await page.getByLabel('Transport').selectOption('udp');await click('Record device');await click('Pair phone IMU');
      const pairing=page.getByLabel('IMU pairing link');await pairing.waitFor();await phone.goto(await pairing.inputValue());
      await phone.getByText('Send motion',{exact:true}).click();
      await phone.getByText('Sending motion',{exact:true}).waitFor();
      await phone.evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new DeviceMotionEvent('devicemotion',{accelerationIncludingGravity:{x:1,y:2,z:3},rotationRate:{beta:90,gamma:180,alpha:-90}}))});
      await page.getByRole('cell',{name:'3.142',exact:true}).waitFor();await click('Stop device');
      await click('Replay device');await page.getByRole('cell',{name:'3.142',exact:true}).waitFor();
      const csv=await page.request.get(await page.getByText('Export device CSV').getAttribute('href').then(path=>process.env.EIE_TEST_URL+path));
      const row=(await csv.text()).trim().split(/\r?\n/).pop().split(',').map(Number);
      assert.deepEqual(row.slice(4,10),[1,2,3,Math.PI/2,Math.PI,-Math.PI/2]);
      console.log('Phone disconnect, MAT export and phone six-axis motion capture/replay/CSV passed.');
    }else await click('Stop microphone');
    console.log('Virtual microphone to WebRTC receiver passed; received 500 Hz and 6000 Hz in dBFS',{filtered,bypass});
  } finally {await client?.close();await sender.close();}
})().catch(e=>{console.error(e);process.exit(1)});
