from typing import Literal
import numpy as np
from pydantic import Field
from scipy import signal
from scipy.fft import dct, idct
from py_dsp.analysis.lab import Parameters,metric,result,plot,trace


class Math(Parameters):
    operation:Literal["DFT and inverse","DCT and inverse","Convolution","Autocorrelation","Aliasing","Polyphase resampling","Scalar Kalman","LMS cancellation","Haar decomposition"]=Field("Aliasing",title="Operation")
    frequency:float=Field(180,ge=1,le=3000,title="Source frequency (Hz)")
    rate:int=Field(256,ge=64,le=2048,title="Sampling rate (Hz)")


def run(c):
    n=256
    t=np.arange(n)/c.rate
    x=np.cos(2*np.pi*c.frequency*t)
    axis,unit=t,"Time (s)"
    details=[]
    if c.operation=="DFT and inverse":
        basis=np.exp(-2j*np.pi*np.outer(np.arange(n),np.arange(n))/n)
        transformed=basis@x
        y=(basis.conj().T@transformed/n).real
        plots=[plot("DFT magnitude","Frequency (Hz)","Magnitude",trace("DFT",np.fft.rfftfreq(n,1/c.rate),abs(transformed[:n//2+1])/n))]
        details=[metric("Reconstruction error",np.max(abs(x-y)))]
    elif c.operation=="DCT and inverse":
        z=dct(x,norm="ortho")
        y=idct(z,norm="ortho")
        plots=[plot("DCT coefficients","Index","Coefficient",trace("DCT-II",np.arange(n),z))]
        details=[metric("Reconstruction error",np.max(abs(x-y)))]
    elif c.operation=="Convolution":
        y=np.convolve(x,np.ones(9)/9,"full");axis=np.arange(len(y))/c.rate;plots=[];details=[metric("Kernel length",9),metric("Output length",len(y))]
    elif c.operation=="Autocorrelation":
        y=signal.correlate(x,x)/np.dot(x,x);axis=signal.correlation_lags(n,n)/c.rate;unit="Lag (s)";plots=[];details=[metric("Zero lag",y[n-1])]
    elif c.operation=="Aliasing":
        alias=abs((c.frequency+c.rate/2)%c.rate-c.rate/2)
        dense=np.linspace(0,min(.12,t[-1]),1600)
        return result("Uniform samples of a cosine. Folding into [0, Fs/2] gives the indistinguishable baseband frequency.",
            [metric("Input",c.frequency,"Hz"),metric("Nyquist",c.rate/2,"Hz"),metric("Folded frequency",alias,"Hz")],
            [plot("Sampling theorem","Time (s)","Amplitude",trace("Continuous input",dense,np.cos(2*np.pi*c.frequency*dense)),trace("Folded cosine",dense,np.cos(2*np.pi*alias*dense)),trace("Samples",t[t<=dense[-1]],x[t<=dense[-1]],"dots"))])
    elif c.operation=="Polyphase resampling":
        y=signal.resample_poly(x,3,2);axis=np.arange(len(y))/(1.5*c.rate);plots=[];details=[metric("Output rate",1.5*c.rate,"Hz")]
    elif c.operation=="Haar decomposition":
        a=(x[::2]+x[1::2])/np.sqrt(2);d=(x[::2]-x[1::2])/np.sqrt(2)
        y=np.column_stack(((a+d)/np.sqrt(2),(a-d)/np.sqrt(2))).flatten()
        plots=[plot("Haar subbands","Coefficient index","Amplitude",trace("Approximation",np.arange(n//2),a),trace("Detail",np.arange(n//2),d))]
        details=[metric("Reconstruction error",np.max(abs(x-y)))]
    elif c.operation=="Scalar Kalman":
        rng=np.random.default_rng(42);x=np.cumsum(rng.normal(0,.08,n));z=x+rng.normal(0,.4,n)
        y=np.empty(n);mean=0.;p=1.
        for i,v in enumerate(z):
            p+=.08**2;k=p/(p+.4**2);mean+=k*(v-mean);p*=(1-k);y[i]=mean
        plots=[plot("Noisy observations","Time (s)","State",trace("Measurement",t,z),trace("Truth",t,x))]
        details=[metric("Estimate RMSE",np.sqrt(np.mean((y-x)**2)))]
    else:
        rng=np.random.default_rng(42);ref=rng.normal(size=n);noise=signal.lfilter([.6,-.3],[1],ref);mixed=x+noise
        coef=np.zeros(2);y=np.empty(n)
        for i in range(n):
            v=np.array([ref[i],ref[i-1] if i else 0]);y[i]=mixed[i]-coef@v;coef+=.02*y[i]*v
        plots=[plot("Correlated noise cancellation","Time (s)","Amplitude",trace("Observed",t,mixed),trace("Clean",t,x))]
        details=[metric("Residual RMS",np.sqrt(np.mean((y-x)**2)))]
    plots.append(plot(c.operation,unit,"Output",trace("Result",axis,y)))
    return result("Numerical experiment on 256 samples. The Kalman demo assumes a random walk with known noise variances; LMS uses an independent reference to the injected noise.",details,plots)
