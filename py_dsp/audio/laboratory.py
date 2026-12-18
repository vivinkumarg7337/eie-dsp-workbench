import base64
import io
import numpy as np
from scipy import signal
from scipy.io.wavfile import write
from pydantic import Field
from py_dsp.analysis.lab import Parameters, metric, plot, result, trace


class Audio(Parameters):
    center: float = Field(800,ge=50,le=3500,title="EQ center (Hz)")
    gain: float = Field(4,ge=-18,le=18,title="EQ gain (dB)")
    reduction: float = Field(.3,ge=0,le=1,title="Noise reduction")


def run(c, samples=None, fs=16000):
    if samples is None:
        t=np.arange(2*fs)/fs
        x=.32*np.sin(2*np.pi*440*t)+.17*np.sin(2*np.pi*880*t)+np.random.default_rng(42).normal(0,.04,len(t))
    else:
        x=np.asarray(samples,dtype=float)
    if not 8000<=fs<=96000 or not 512<=len(x)<=fs*10 or not np.isfinite(x).all() or np.max(abs(x))>2:
        raise ValueError("Use 512 samples to 10 seconds of normalized mono audio at 8–96 kHz.")
    # Peaking EQ, Q=1. One stationary noise estimate per STFT bin.
    A=10**(c.gain/40)
    w=2*np.pi*c.center/fs
    alpha=np.sin(w)/2
    y=signal.lfilter([1+alpha*A,-2*np.cos(w),1-alpha*A],[1+alpha/A,-2*np.cos(w),1-alpha/A],x)
    f,t,z=signal.stft(y,fs=fs,nperseg=512,noverlap=384)
    mag=abs(z)
    floor=np.percentile(mag,15,axis=1,keepdims=True)
    z*=np.maximum(.1,1-c.reduction*floor/np.maximum(mag,1e-12))
    _,clean=signal.istft(z,fs=fs,nperseg=512,noverlap=384)
    clean=clean[:len(x)]
    clipped=np.count_nonzero(abs(clean)>1)
    out=np.clip(clean,-1,1)
    wav=io.BytesIO()
    write(wav,fs,np.rint(out*32767).astype("<i2"))
    n=min(len(x),8192)
    freq=np.fft.rfftfreq(n,1/fs)
    def db(a):
        return 20*np.log10(np.maximum(a,1e-6))
    def spectrum(a):
        win=signal.windows.hann(n,sym=False)
        a=abs(np.fft.rfft(a[:n]*win))/win.sum()
        a[1:(None if n%2 else -1)]*=2
        return db(a)
    _,ht,hz=signal.stft(out,fs=fs,nperseg=512,noverlap=384)
    cols=np.linspace(0,len(ht)-1,min(180,len(ht)),dtype=int)
    preview=min(800,len(x))
    return result("Mono audio. A Q=1 peaking equalizer precedes STFT noise reduction. Spectral subtraction uses a per-bin 15th percentile noise estimate. Playback and WAV export are peak-clipped to full scale.",
        [metric("Sample rate",fs,"Hz"),metric("Duration",len(x)/fs,"s"),metric("Output RMS",float(db(np.sqrt(np.mean(out*out)))),"dBFS"),metric("Clipped samples",int(clipped))],
        [plot("Waveform detail","Time (ms)","Full scale",trace("Input",1000*np.arange(preview)/fs,x[:preview]),trace("Output",1000*np.arange(preview)/fs,out[:preview])),
         plot("Audio spectrum","Frequency (Hz)","Magnitude (dBFS)",trace("Input",freq,spectrum(x)),trace("Output",freq,spectrum(out)))],
        heat=dict(values=np.round(np.clip(db(abs(hz[:,cols])),-100,0),1).tolist(),end=float(ht[cols[-1]]),nyquist=fs/2),
        wav=base64.b64encode(wav.getvalue()).decode())
