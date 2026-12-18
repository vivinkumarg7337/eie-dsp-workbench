"""Independent six-axis comparison against the recorded low-pass outputs and Octave."""
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import subprocess
import sys

import numpy as np
from scipy.io import loadmat, savemat
from scipy.signal import butter, sosfilt

root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root))
from octave_engine.adapter import executable

take=loadmat(sys.argv[1])
axes=("ax","ay","az","gx","gy","gz")
x=np.column_stack([take[k] for k in axes])
saved=np.column_stack([take[k+"_lp"] for k in axes])
gaps=np.flatnonzero(take["missing_before"].ravel())
assert x.shape==(512,6) and gaps.tolist()==[256]
sos=butter(2,5,fs=100,output="sos")
times=[]
for trial in range(6):
    start=perf_counter()
    ref=np.concatenate([sosfilt(sos,part,axis=0) for part in np.split(x,gaps)])
    if trial:
        times.append((perf_counter()-start)*1000)
np.testing.assert_allclose(ref,saved,rtol=1e-12,atol=1e-12)
print("Recorded streaming output versus SciPy max error",np.max(abs(ref-saved)))
if executable():
    with TemporaryDirectory() as temp:
        work=Path(temp)
        savemat(work/"input.mat",dict(x=x,sos=sos))
        (work/"check.m").write_text("""load('input.mat');
for iter=1:6
 t=tic();
 y=[eie_process_node('filter',x(1:256,:),1,sos);eie_process_node('filter',x(257:end,:),1,sos)];
 elapsed(iter)=1000*toc(t);
end
assert(isequal(eie_process_node('gain',x,2,[]),2*x))
assert(isequal(eie_process_node('offset',x,2,[]),2+x))
assert(isequal(eie_process_node('rectify',x,1,[]),abs(x)))
save('-mat7-binary','result.mat','y','elapsed');
""")
        subprocess.run([executable(),"--quiet","--no-init-file","--path",str(root/"matlab_engine/scripts"),"check.m"],cwd=work,check=True,timeout=90)
        data=loadmat(work/"result.mat")
        error=data["y"]-ref
        assert error.shape==x.shape and np.max(abs(error))<1e-10
        print("Octave .m vs SciPy, six-axis warm kernel median/P95 ms:",np.percentile(data["elapsed"].ravel()[1:],[50,95]),np.percentile(times,[50,95]),
              "max/RMS error",np.max(abs(error)),np.sqrt(np.mean(error**2)))
