import numpy as np
from scipy import signal
from py_dsp.filters.design import design
from py_dsp.analysis.lab import result,metric,plot,trace


def analyze(c,raw,output):
    x=np.asarray(raw);y=np.asarray(output)
    fs=c.fs;n=len(x);nseg=min(256,n)
    f,p=signal.welch(x,fs=fs,nperseg=nseg,window=c.window,scaling="density")
    _,py=signal.welch(y,fs=fs,nperseg=nseg,window=c.window,scaling="density")
    win=signal.get_window(c.window,n)
    phase=np.angle(np.fft.rfft(x*win),deg=True)
    lags=signal.correlation_lags(n,n)/fs
    cross=signal.correlate(y,x)/max(1e-30,np.linalg.norm(x)*np.linalg.norm(y))
    counts,edges=np.histogram(x,bins=40)
    sos=design(c)
    hz,h=signal.sosfreqz(sos,worN=512,fs=fs)
    delay=-np.gradient(np.unwrap(np.angle(h)),2*np.pi*hz/fs)
    impulse=np.zeros(nseg);impulse[0]=1
    zeros,poles,_=signal.sos2zpk(sos)
    theta=np.linspace(0,2*np.pi,200)
    flat=abs(np.fft.rfft(x*win));peaks,_=signal.find_peaks(flat)
    top=sorted(peaks,key=lambda i:flat[i],reverse=True)[:5]
    eps=1e-20
    ratio=float(np.max(abs(x))/np.sqrt(np.mean(x*x))) if np.any(x) else "Unavailable"
    return result("Captured paired samples. Welch density is per Hz. Correlation is normalized by whole-window norms. Response instruments use the designed filter alone; group delay is unreliable near spectral nulls.",
       [metric("Mean",float(x.mean()),"a.u."),metric("Median",float(np.median(x)),"a.u."),metric("Variance",float(x.var()),"a.u.²"),metric("Standard deviation",float(x.std()),"a.u."),metric("Crest factor",ratio)],
       [plot("Power spectral density","Frequency (Hz)","dB re 1 a.u.²/Hz",trace("Raw",f,10*np.log10(np.maximum(p,eps))),trace("Output",f,10*np.log10(np.maximum(py,eps)))),
        plot("FFT phase","Frequency (Hz)","Phase (°)",trace("Raw",np.fft.rfftfreq(n,1/fs),phase)),
        plot("Cross-correlation","Lag (s)","Coefficient",trace("Output vs raw",lags,cross)),
        plot("Amplitude distribution","Amplitude (a.u.)","Count",trace("Raw",(edges[1:]+edges[:-1])/2,counts)),
        plot("Input / output XY","Input","Output",trace("Samples",x,y,"dots")),
        plot("Impulse and step","Time (s)","Amplitude",trace("Impulse",np.arange(nseg)/fs,signal.sosfilt(sos,impulse)),trace("Step",np.arange(nseg)/fs,signal.sosfilt(sos,np.ones(nseg)))),
        plot("Group delay","Frequency (Hz)","Samples",trace("Filter design",hz,delay)),
        plot("Pole-zero diagram","Real","Imaginary",trace("Unit circle",np.cos(theta),np.sin(theta)),trace("Zeros",zeros.real,zeros.imag,"dots"),trace("Poles",poles.real,poles.imag,"dots"))],
        model="Largest local spectral peaks (Hz): "+", ".join(f"{i*fs/n:.3f}" for i in top))
