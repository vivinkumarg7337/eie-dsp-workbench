from functools import lru_cache
import numpy as np
from scipy.signal import get_window


@lru_cache(maxsize=32)
def normalized_window(size,kind="hann"):
    window=get_window(kind,size,fftbins=True)
    window/=window.sum()
    window.setflags(write=False)
    return window


def spectrum(samples,kind="hann"):
    magnitude=abs(np.fft.rfft(samples*normalized_window(len(samples),kind)))
    magnitude[1:(-1 if len(samples)%2==0 else None)]*=2
    return 20*np.log10(np.maximum(magnitude,1e-6))
