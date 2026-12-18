from typing import Literal
import numpy as np
from pydantic import Field
from scipy import signal
from py_dsp.analysis.lab import Parameters, metric, plot, result, trace


class Link(Parameters):
    scheme: Literal["QPSK","BPSK","16-QAM","8-PSK","2-ASK","2-FSK","AM","FM","PM"] = Field("QPSK",title="Modulation")
    snr: float = Field(12,ge=-5,le=50,title="Symbol Es/N₀ or analog SNR (dB)")
    seed: int = Field(42,ge=0,le=65535,title="Noise seed")


def run(c):
    rng = np.random.default_rng(c.seed)
    if c.scheme in ("AM","FM","PM"):
        fs=8000
        t=np.arange(1600)/fs
        message=np.sin(2*np.pi*30*t)
        phase=2*np.pi*1200*t
        if c.scheme=="FM":
            phase+=2*np.pi*180*np.cumsum(message)/fs
        elif c.scheme=="PM":
            phase+=.8*message
        x=np.cos(phase)*((1+.6*message) if c.scheme=="AM" else 1)
        noise=rng.normal(size=len(t))*np.sqrt(np.mean(x*x)*10**(-c.snr/10))
        rx=x+noise
        base=signal.hilbert(rx)*np.exp(-2j*np.pi*1200*t)
        base=signal.sosfiltfilt(signal.butter(4,450,fs=fs,output="sos"),base)
        if c.scheme=="AM": recovered=(abs(base)-1)/.6
        elif c.scheme=="FM": recovered=np.gradient(np.unwrap(np.angle(base)))*fs/(2*np.pi*180)
        else: recovered=np.unwrap(np.angle(base))/.8
        return result("Analog passband simulation with a 1.2 kHz carrier and a 30 Hz message. Demodulation uses a complex baseband low-pass filter.",
          [metric("Carrier",1200,"Hz"),metric("Measured SNR",10*np.log10(np.sum(x*x)/np.sum(noise*noise)),"dB"),metric("Message RMSE",np.sqrt(np.mean((message[100:-100]-recovered[100:-100])**2)))],
          [plot("Message recovery","Time (s)","Amplitude",trace("Reference",t,message),trace("Recovered",t,recovered)),plot("Received carrier","Time (ms)","Amplitude",trace("RF signal",1000*t[:240],rx[:240]))])
    size={"QPSK":4,"BPSK":2,"8-PSK":8,"16-QAM":16,"2-ASK":2,"2-FSK":2}[c.scheme]
    labels=np.arange(size)
    if c.scheme=="16-QAM":
        levels=np.array([-3,-1,3,1])
        points=(levels[labels//4]+1j*levels[labels%4])/np.sqrt(10)
    elif c.scheme=="2-ASK": points=np.array([0,np.sqrt(2)],complex)
    else: points=np.exp(2j*np.pi*labels/size)
    sps=12
    sent=rng.integers(0,size,size=2048)
    pulses=np.ones((size,sps),complex)*points[:,None]
    if c.scheme=="2-FSK":
        pulses=np.exp(2j*np.pi*labels[:,None]*np.arange(sps)/sps)
    pulses/=np.sqrt(sps)
    tx=pulses[sent]
    noise=(rng.normal(size=tx.shape)+1j*rng.normal(size=tx.shape))*np.sqrt(10**(-c.snr/10)/2)
    rx=tx+noise
    if c.scheme=="2-FSK":
        scores=rx@pulses.conj().T
        detected=np.argmax(scores.real,axis=1)
        iq=scores[:,1]-scores[:,0]
        ideal=2*sent-1
    else:
        iq=rx.sum(axis=1)/np.sqrt(sps)
        ideal=points[sent]
        detected=np.argmin(abs(iq[:,None]-points)**2,axis=1)
    bits=int(np.log2(size))
    errors=sum(int(n).bit_count() for n in (detected^sent))
    eye=rx.real.reshape(-1)*np.sqrt(sps)
    return result("Coherent receiver, rectangular unit-energy symbols and AWGN. BER uses transmitted binary labels. For FSK the I/Q plot shows the difference between the two matched correlators.",
        [metric("Bit errors",errors),metric("Bits tested",len(sent)*bits),metric("BER",errors/(len(sent)*bits)),metric("RMS EVM",100*np.sqrt(np.sum(abs(iq-ideal)**2)/np.sum(abs(ideal)**2)),"%")],
        [plot("Matched-filter constellation","In-phase","Quadrature",trace("Received",iq[:600].real,iq[:600].imag,"dots"),trace("Ideal",np.unique(ideal).real,np.unique(ideal).imag,"dots")),
         plot("Eye diagram","Symbol periods","In-phase",*[trace("Received" if i==0 else "",np.arange(2*sps)/sps,eye[i*sps:(i+2)*sps]) for i in range(24)])])
