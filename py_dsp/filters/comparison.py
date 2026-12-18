from typing import Literal
import numpy as np
import pywt
from pydantic import Field
from scipy import signal,ndimage
from py_dsp.analysis.lab import Parameters,metric,plot,result,trace

Method=Literal["Window FIR","Equiripple FIR","Least-squares FIR","Moving average","Median","Savitzky–Golay","Wiener","Wavelet shrinkage","Zero-phase Butterworth","Comb notch","Matched pulse","Half-band FIR","LMS","NLMS","RLS"]


class Filters(Parameters):
    first:Method=Field("Window FIR",title="First algorithm")
    second:Method=Field("Wavelet shrinkage",title="Second algorithm")
    taps:int=Field(31,ge=7,le=127,title="Window length (odd)")
    cutoff:float=Field(80,ge=10,le=400,title="Low-pass cutoff (Hz)")
    noise:float=Field(.3,ge=.01,le=1,title="Noise standard deviation")


def apply(method,c,x,reference):
    n=c.taps
    if method in ("LMS","NLMS","RLS"):
        w=np.zeros(4);p=np.eye(4)*100;y=np.empty_like(x);hist=np.zeros(4)
        for i,v in enumerate(x):
            hist[1:]=hist[:-1].copy();hist[0]=reference[i]
            y[i]=v-w@hist
            if method=="RLS":
                k=p@hist/(.995+hist@p@hist);w+=k*y[i];p=(p-np.outer(k,hist)@p)/.995
            elif method=="NLMS":w+=.12*y[i]*hist/(.001+hist@hist)
            else:w+=.015*y[i]*hist
        return y
    if method=="Median":return ndimage.median_filter(x,n,mode="reflect")
    if method=="Savitzky–Golay":return signal.savgol_filter(x,n,3)
    if method=="Wiener":return signal.wiener(x,n)
    if method=="Wavelet shrinkage":
        coeff=pywt.wavedec(x,"db4",level=3)
        sigma=np.median(abs(coeff[-1]))/.6745
        return pywt.waverec([coeff[0],*[pywt.threshold(v,sigma*np.sqrt(2*np.log(len(x))),mode="soft") for v in coeff[1:]]],"db4")[:len(x)]
    if method=="Zero-phase Butterworth":
        return signal.sosfiltfilt(signal.butter(4,c.cutoff,fs=1000,output="sos"),x)
    if method=="Comb notch":return signal.lfilter(*signal.iircomb(50,20,fs=1000,ftype="notch"),x)
    if method=="Moving average":b=np.ones(n)/n
    elif method=="Matched pulse":b=signal.windows.hann(n)[::-1];b/=np.linalg.norm(b)
    elif method=="Half-band FIR":b=signal.firwin(n,250,fs=1000)
    elif method=="Window FIR":b=signal.firwin(n,c.cutoff,fs=1000)
    elif method=="Equiripple FIR":b=signal.remez(n,[0,c.cutoff,c.cutoff+40,500],[1,0],fs=1000)
    else:b=signal.firls(n,[0,c.cutoff,c.cutoff+40,500],[1,1,0,0],fs=1000)
    return signal.lfilter(b,[1],x)


def run(c):
    if c.taps%2==0:raise ValueError("Choose an odd window length.")
    t=np.arange(1024)/1000;ref=np.random.default_rng(42).normal(size=len(t))
    clean=.6*np.sin(2*np.pi*18*t)
    x=clean+c.noise*signal.lfilter([1,.3],[1],ref)
    a=apply(c.first,c,x,ref);b=apply(c.second,c,x,ref)
    return result("Offline paired trial at 1000 Hz with known clean input and a correlated noise reference for adaptive algorithms. RMSE includes any causal filter delay.",
        [metric("Input RMSE",np.sqrt(np.mean((x-clean)**2))),metric("First RMSE",np.sqrt(np.mean((a-clean)**2))),metric("Second RMSE",np.sqrt(np.mean((b-clean)**2)))],
        [plot("Filter comparison","Time (s)","Amplitude",trace("Raw",t,x),trace(c.first,t,a),trace(c.second,t,b),trace("Clean",t,clean))])
