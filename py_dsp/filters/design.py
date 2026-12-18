import numpy as np
from scipy import signal


def design(config):
    fs, freq = config.fs, config.cutoff
    if config.filter == "notch":
        b, a = signal.iirnotch(freq, config.q, fs=fs)
        return signal.tf2sos(b, a)
    if config.filter in ("allpass","smooth","dcblock"):
        pole=np.exp(-2*np.pi*freq/fs)
        b={"allpass":[-pole,1.],"smooth":[1-pole,0.],"dcblock":[(1+pole)/2,-(1+pole)/2]}[config.filter]
        return np.array([[*b,0.,1.,-pole,0.]])
    edges=[freq,config.upper] if config.filter in ("bandpass","bandstop") else freq
    return signal.iirfilter(config.order,edges,rp=config.ripple,rs=config.attenuation,
                            btype=config.filter,ftype=config.family,fs=fs,output="sos")


def response(sos, fs):
    freq, h = signal.sosfreqz(sos, worN=512, fs=fs)
    return {"hz": freq.tolist(), "db": (20 * np.log10(np.maximum(abs(h), 1e-6))).tolist(),
            "sos": sos.tolist()}
