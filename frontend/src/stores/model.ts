export type Block = {kind:'filter'|'gain'|'offset'|'rectify',value:number};
export type Source = 'simulator'|'esp32'|'stm32'|'serial'|'tcp'|'udp';
export const defaults = {engine:"python", phase:0,expression:"sin(2*pi*f*t)",mix_frequency:50,mix_gain:0,drift:0,offset:0,duty:.5,family:"butter",upper:200,ripple:1,attenuation:40,fs:2000, wave:'imu', frequency:6, amplitude:0.48, noise:0.12, seed:42, filter:'lowpass', cutoff:24, q:15, order:4, bypass:false, window:"hann",block_size:32,display_hz:30,fft:1024, source:"simulator" as Source, port:"",port_number:9876,channel:0, baud:460800, blocks:[] as Block[]};
export type Config = typeof defaults;
export type Frame = {times?:number[],time:number,n:number,ms:number,raw:Float32Array,filtered:Float32Array,db:Float32Array,outputDb?:Float32Array};
export type Design = {hz:number[],db:number[],sos:number[][]};
export const names:Record<string,string>={expression:'Custom expression',ecg:'Educational ECG',emg:'Educational EMG',eeg:'Educational EEG',impulsive:'Impulsive noise',cosine:'Cosine',sawtooth:'Sawtooth',pwm:'PWM',pulse:'Pulse',step:'Step',impulse:'Impulse',ramp:'Ramp',chirp:'Linear chirp',logchirp:'Logarithmic chirp',multitone:'Three-tone mix',am:'AM',fm:'FM',pm:'PM',white:'White Gaussian noise',pink:'Pink noise',brown:'Leaky Brownian noise',bandpass:'Band-pass',bandstop:'Band-stop',allpass:'All-pass',smooth:'Exponential smoother',dcblock:'DC blocker',imu:'IMU simulation',sine:'Sine wave',triangle:'Triangle wave',square:'Square wave',lowpass:'Low-pass',highpass:'High-pass',notch:'Notch'};
export function unpack(packet:ArrayBuffer):Frame {
  const view=new DataView(packet), n=view.getUint32(8,true), bins=view.getUint32(12,true);
  const tail=20+4*(2*n+bins);
  const extra=packet.byteLength-tail;
  const outputDb=extra===bins*4||extra===bins*4+n*8?new Float32Array(packet,tail,bins):undefined;
  const offset=tail+(outputDb?.byteLength??0);
  const times=packet.byteLength===offset+n*8?Array.from({length:n},(_,i)=>view.getFloat64(offset+i*8,true)):undefined;
  return {outputDb,times,time:view.getFloat64(0,true),n,ms:view.getFloat32(16,true),raw:new Float32Array(packet,20,n),filtered:new Float32Array(packet,20+n*4,n),db:new Float32Array(packet,20+n*8,bins)};
}
