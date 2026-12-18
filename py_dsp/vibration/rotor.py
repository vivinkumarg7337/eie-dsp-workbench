from typing import Literal
import numpy as np
from pydantic import Field
from scipy import signal, stats
from py_dsp.analysis.lab import Parameters, metric, plot, result, trace


class Rotor(Parameters):
    rpm: float = Field(1800, ge=300, le=3600, title="Nominal shaft speed (rpm)")
    sweep: float = Field(10, ge=0, le=30, title="Simulated speed ramp (%)")
    impacts: float = Field(.4, ge=0, le=2, title="Simulated impact amplitude")
    threshold: float = Field(4,ge=1,le=15,title="Crest factor threshold")


def amplitudes(x,fs):
    window=signal.windows.hann(len(x),sym=False)
    y=abs(np.fft.rfft((x-x.mean())*window))/window.sum()
    y[1:(None if len(x)%2 else -1)]*=2
    return np.fft.rfftfreq(len(x),1/fs),y


def run(c, samples=None, fs=4096):
    simulated=samples is None
    if simulated:
        t=np.arange(2*fs)/fs
        revs=c.rpm/60*(t + .5*(c.sweep/100)*t*t/t[-1])
        phase=2*np.pi*revs
        impacts=np.diff(np.floor(revs*3.2),prepend=0)
        ring=np.arange(int(.015*fs))/fs
        x=np.sin(phase)+.3*np.sin(2*phase)+c.impacts*np.convolve(impacts,np.exp(-ring*220)*np.sin(2*np.pi*900*ring),"full")[:len(t)]
        x+=np.random.default_rng(42).normal(0,.05,len(t))
    else:
        x=np.asarray(samples,float)
        t=np.arange(len(x))/fs
    x=x-x.mean()
    f,a=amplitudes(x,fs)
    band=(f>=.65*c.rpm/60)&(f<=1.45*c.rpm/60)
    if not band.any() or not np.any(a[band]>1e-12):
        raise ValueError("No measurable shaft component in the nominal-speed search band.")
    idx=np.flatnonzero(band)[np.argmax(a[band])]
    shaft=f[idx]
    if simulated:
        angle=np.arange(revs[-1]*64)/64
        of,oa=amplitudes(np.interp(angle,revs,x),64)
    else:
        of,oa=f/shaft,a
    rms=float(np.sqrt(np.mean(x*x)))
    crest=float(np.max(abs(x))/rms)
    carrier=signal.sosfiltfilt(signal.butter(3,[.28,.48],btype="bandpass",output="sos"),x)
    ef,ea=amplitudes(abs(signal.hilbert(carrier)),fs)
    range_o=of<=10
    harmonics=", ".join(f"{n}× {max(oa[abs(of-n)<=max(.12,of[1])],default=0):.3g}" for n in (1,2,3))
    return result(("Simulated rotor with angular resampling from known shaft phase." if simulated else "Recorded raw channel; orders assume constant speed at the estimated shaft frequency.")+
                  " RPM uses the strongest FFT bin within 65–145% of nominal. The envelope uses a 0.14–0.24 Fs carrier band. Crest flags are user-defined.",
                 [metric("Estimated speed",shaft*60,"rpm"),metric("AC RMS",rms,"a.u."),metric("Crest factor",crest),metric("Kurtosis",float(stats.kurtosis(x,fisher=False))),metric("Crest threshold","Exceeded" if crest>=c.threshold else "Within limit")],
                 [plot("Vibration waveform","Time (s)","Amplitude (a.u.)",trace("Raw AC",t[:1000],x[:1000])),
                  plot("Shaft orders","Shaft order","Amplitude (a.u.)",trace("Order spectrum",of[range_o],oa[range_o])),
                  plot("Envelope spectrum","Frequency (Hz)","Amplitude (a.u.)",trace("Envelope",ef[ef<=300],ea[ef<=300]))],model="Peak amplitudes near shaft harmonics\n"+harmonics)
