import numpy as np

def analyze(samples, fs):
    """Plugin SDK v1: return a list of named finite scalar measurements."""
    x=np.asarray(samples,dtype=float)
    power=abs(np.fft.rfft((x-x.mean())*np.hanning(len(x))))**2
    if power.sum()==0:
        raise ValueError("A nonconstant input is required for a spectral centroid.")
    power[1:(None if len(x)%2 else -1)]*=2
    power/=power.sum()
    hz=np.fft.rfftfreq(len(x),1/fs)
    center=float(hz@power)
    return [{"name":"Centroid","value":center,"unit":"Hz"},
            {"name":"RMS bandwidth","value":float(np.sqrt(((hz-center)**2)@power)),"unit":"Hz"}]
