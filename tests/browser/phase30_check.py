"""Fixtures and independent single-channel batch oracle for browser captures."""
from pathlib import Path
from types import SimpleNamespace
import sys
import numpy as np
from scipy.io import wavfile

sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from py_dsp.filters.comparison import apply

directory=Path(sys.argv[1])
samples=259
index=np.arange(samples)[:,None]
rng=np.random.default_rng(48)
reference=rng.uniform(-.6,.6,size=(samples,1))
source=.2*np.sin(index*np.arange(1,7)*.04)+reference*np.arange(1,7)/8
pcm=np.rint(source*32768).astype(np.int16)
if len(sys.argv)==2:
    wavfile.write(directory/"input.wav",8000,pcm)
    np.savetxt(directory/"reference.csv",reference,header="reference",comments="")
    np.savetxt(directory/"input.csv",source,delimiter=",",header="ax,ay,az,gx,gy,gz",comments="")
else:
    method,kind=sys.argv[2:]
    frames=np.fromfile(directory/"frames.bin",dtype="<f8").reshape(-1,6,3)
    if kind in ("wav","csv"):
        assert len(frames)==samples
        np.testing.assert_allclose(frames[:,:,0],pcm/32768 if kind=="wav" else source,atol=1e-15)
        np.testing.assert_allclose(frames[:,:,1],np.tile(reference,(1,6)),atol=1e-15)
    errors=[]
    for raw,ref,out in frames.transpose(1,2,0):
        expected=apply(method,SimpleNamespace(taps=4),raw,ref)
        errors.append(np.max(abs(expected-out)))
    assert max(errors)<1e-11,errors
    print(f"{kind} {method}: {len(frames)} samples × 6, worst absolute difference {max(errors):.3g}")
