"""Run the XYZ browser round trip with a dedicated pseudo-terminal."""
import os
import pty
import subprocess
import sys
import tempfile
from pathlib import Path
from time import sleep
from urllib.request import urlopen
import socket

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as library, socket.socket() as probe:
    probe.bind(("127.0.0.1",0))
    port = probe.getsockname()[1]
    probe.close()
    master, slave = pty.openpty()
    env = dict(os.environ, EIE_SERIAL_PORT=os.ttyname(slave), EIE_XYZ_MASTER=str(master),
               EIE_RECORDINGS_DIR=library, EIE_TEST_URL=f"http://127.0.0.1:{port}")
    if "--phase36" in sys.argv:
        env["EIE_SERIAL_PORT"] = str(Path(library)/"virtual-board")
        env["EIE_FIXTURE_PYTHON"] = sys.executable
    if "--opencv" in sys.argv:
        env["EIE_PHONE_CONFIG"] = str(Path(library)/"tls")
        with socket.socket() as phone_port:
            phone_port.bind(("127.0.0.1",0))
            env["EIE_PHONE_PORT"] = str(phone_port.getsockname()[1])
        subprocess.run(["bash","acquisition/phone/setup.sh","127.0.0.1"],cwd=root,env=env,check=True,stderr=subprocess.DEVNULL)
    server = subprocess.Popen(([sys.executable,"tests/browser/ble_fixture.py",str(port)] if "--ble" in sys.argv else [sys.executable,"-m","uvicorn","backend.server:app","--port",str(port)]),cwd=root,env=env)
    try:
        for _ in range(150):
            try:
                urlopen(env["EIE_TEST_URL"]+"/api/health").close()
                break
            except OSError:
                sleep(.1)
        suite = "phase23" if "--robotics" in sys.argv else "phase21" if "--multi" in sys.argv else "phase20" if "--ble" in sys.argv else "phase19" if "--ros" in sys.argv else "phase18" if "--mqtt" in sys.argv else "phase17" if "--devices" in sys.argv else "phase6"
        if "--opencv" in sys.argv:
            suite = "opencv"
        if "--phase36" in sys.argv:
            suite = "phase36"
        if "--phase42" in sys.argv or "--phase43" in sys.argv:
            suite = "phase42"
        if "--phase45" in sys.argv:
            suite = "phase45"
        if "--phase47" in sys.argv:
            suite = "phase47"
        if "--phase46" in sys.argv:
            env["EIE_TEST_ROOT_LOCUS"]="1"
        if "--phase44" in sys.argv or "--phase46" in sys.argv:
            suite = "phase44"
        if "--phase41" in sys.argv:
            suite = "phase41"
        if "--phase40" in sys.argv:
            suite = "phase40"
        if "--phase39" in sys.argv:
            suite = "phase39"
        if "--phase38" in sys.argv:
            suite = "phase38"
        if "--phase37" in sys.argv:
            suite = "phase37"
        if "--boards" in sys.argv:
            suite = "board_workspace"
        if "--orientation" in sys.argv:
            suite = "orientation"
        if "--soak" in sys.argv:
            suite = "phase33"
            env["EIE_SERVER_PID"] = str(server.pid)
        if "--professional" in sys.argv:
            suite = "phase32"
        if "--instruments" in sys.argv:
            suite = "phase31"
        if "--waveforms" in sys.argv:
            suite = "phase30"
        if "--matlab-nodes" in sys.argv:
            suite = "phase29"
        if "--mat" in sys.argv:
            suite = "phase28"
        if "--fft" in sys.argv:
            import json
            import numpy as np
            from scipy import signal
            suite = "phase8"
            n = np.arange(256)
            raw = [np.sin(2*np.pi*k*n/128) for k in (6,22,32)]
            for axis,k in enumerate((16,8,20)):
                raw[axis][:128] = np.sin(2*np.pi*k*n[:128]/128)
            filters = [signal.butter(2,8,fs=100), signal.butter(2,12,btype="highpass",fs=100),
                       signal.iirnotch(24,10,fs=100)]
            # Independently implement the specified RBJ notch with SciPy's polynomial filter.
            a = np.sin(2*np.pi*.24)/20
            filters[2] = ([1,-2*np.cos(2*np.pi*.24),1],[1+a,-2*np.cos(2*np.pi*.24),1-a])
            outputs = [signal.lfilter(b,a,x) for (b,a),x in zip(filters,raw)]
            rows = np.column_stack([n,n*10000,*raw,np.zeros_like(n),*outputs])
            peaks = []
            for name,x in zip(["X","Y","Z","B1","B2","B3"],raw+outputs):
                amp = abs(np.fft.rfft(x[-128:]*signal.windows.hann(128,sym=False)))/32
                k = np.argmax(amp)
                peaks.append(f"{name} peak {100*k/128:.2f} Hz · {amp[k]:.3f}")
            ref = Path(library)/"reference.json"
            wavelets = []
            for channel in raw+outputs:
                levels = []
                for width in (2,4,8,16,32,64):
                    kernel = np.repeat([1.,-1.],width//2)/np.sqrt(width)
                    detail = np.convolve(channel,kernel,mode="valid")
                    intensity = np.clip((20*np.log10(np.maximum(1e-4,abs(detail)))+80)/100,0,1)
                    levels.append(np.rint(255*intensity).astype(int).tolist())
                wavelets.append(levels)
            pairs = {}
            transfer = {}
            responses = {}
            models = {}
            loops = {}
            margins = {}
            channels = raw + outputs
            for i,j in [(0,1),(1,2),(2,0),(0,3),(1,4),(2,5),(3,4),(4,3)]:
                x,y = channels[i],channels[j]
                design = np.column_stack([-y[1:-1],-y[:-2],x[2:],x[1:-1],x[:-2]])
                coeff = np.linalg.lstsq(design,y[2:],rcond=None)[0]
                poles = np.roots([1,*coeff[:2]])
                zeros = np.roots(coeff[2:])
                radius = max(abs(poles))
                models[f"{i},{j}"] = dict(roots=[[float(z.real),float(z.imag)] for z in [*poles,*zeros]],
                    status="Stable" if radius<1-1e-6 else "Unstable" if radius>1+1e-6 else "On unit-circle boundary")
                loops[f"{i},{j}"] = {}
                for gain in (0,1,5):
                    closed = np.roots(np.r_[1,coeff[:2]] + gain*coeff[2:])
                    rho = max(abs(closed))
                    loops[f"{i},{j}"][str(gain)] = dict(roots=[[v.real,v.imag] for v in closed],
                        status="Unstable" if rho>1+1e-6 else "Stable" if rho<1-1e-6 else "On unit-circle boundary")
                opts = dict(fs=100,window="hann",nperseg=64,noverlap=32,detrend=False)
                freq,csd = signal.csd(channels[i],channels[j],**opts)
                _,coh = signal.coherence(channels[i],channels[j],**opts)
                _,pxx = signal.welch(channels[i],**opts)
                h = csd/pxx
                excitation = pxx.copy()
                excitation[1:-1] *= .5  # match two-sided reference power threshold
                usable = (excitation>=excitation.max()*1e-8) & (coh>=0.5)
                crossed = []
                for k,z in enumerate(h):
                    if not usable[k]: continue
                    if abs(abs(z)-1)<1e-12: crossed.append(["Unity gain",freq[k],np.angle(-z,deg=True)])
                    if z.real<0 and abs(z.imag)<=1e-12*abs(z): crossed.append(["Negative real axis",freq[k],-20*np.log10(abs(z))])
                    if not k or not usable[k-1]: continue
                    prev=h[k-1]; delta=z-prev
                    for t in np.roots([abs(delta)**2,2*(prev.conjugate()*delta).real,abs(prev)**2-1]):
                        if abs(t.imag)<1e-10 and 1e-10<t.real<1-1e-10:
                            crossed.append(["Unity gain",freq[k-1]+t.real*(freq[k]-freq[k-1]),np.angle(-(prev+t.real*delta),deg=True)])
                    if prev.imag*z.imag<0 and abs(prev.imag)>1e-12*abs(prev) and abs(z.imag)>1e-12*abs(z):
                        t=-prev.imag/delta.imag
                        point=prev+t*delta
                        if 1e-10<t<1-1e-10 and point.real<0: crossed.append(["Negative real axis",freq[k-1]+t*(freq[k]-freq[k-1]),-20*np.log10(abs(point))])
                margins[f"{i},{j}"] = sorted(crossed,key=lambda c:(c[1],c[0]))
                impulse = np.fft.irfft(np.where(excitation>=excitation.max()*1e-8,h,0))
                responses[f"{i},{j}"] = np.column_stack([np.arange(64)*10,impulse,impulse.cumsum()]).tolist()
                phase = np.unwrap(np.angle(h))
                delay = -1000*np.gradient(phase,2*np.pi*freq)
                transfer[f"{i},{j}"] = np.column_stack([freq,h.real,h.imag,20*np.log10(abs(h)),np.rad2deg(phase),delay]).tolist()
                pairs[f"{i},{j}"] = np.column_stack([freq,abs(csd),coh,np.angle(csd,deg=True)]).tolist()
            ref.write_text(json.dumps(dict(rows=rows.tolist(),peaks=peaks,wavelets=wavelets,pairs=pairs,transfer=transfer,responses=responses,models=models,margins=margins,loops=loops)))
            env["EIE_FFT_REFERENCE"] = str(ref)
        runner=subprocess.Popen([env.get("EIE_NODE","node"),f"tests/browser/{suite}.cjs"],cwd=root,env=env,pass_fds=(master,))
        if "--multi" in sys.argv:
            os.close(master)
            master=None
        if runner.wait(): raise RuntimeError(f"{suite} failed")
    finally:
        server.terminate()
        server.wait()
        if master is not None: os.close(master)
        os.close(slave)
