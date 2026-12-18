"""Linux full-stack smoke suite with an isolated library and a real pseudo-terminal."""
import math
import os
import pty
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import wave
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]


def main():
    with tempfile.TemporaryDirectory(prefix="eie-browser-") as temp:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1",0));port=probe.getsockname()[1]
        master,slave=pty.openpty()
        wav=Path(temp)/"phase4-tone.wav"
        with wave.open(str(wav),"wb") as f:
            f.setparams((1,2,16000,0,"NONE",""))
            f.writeframes(b"".join(struct.pack("<h",int(3000*math.sin(i*2*math.pi*440/16000))) for i in range(3000)))
        env=dict(os.environ,EIE_TEST_URL=f"http://127.0.0.1:{port}",EIE_RECORDINGS_DIR=temp+"/takes",EIE_EXPERIMENT_DB=temp+"/experiments.sqlite3",EIE_TEST_WAV=str(wav),EIE_SERIAL_PORT=os.ttyname(slave))
        proc=subprocess.Popen([sys.executable,"-m","uvicorn","backend.server:app","--port",str(port),"--log-level","warning"],cwd=ROOT,env=env)
        stop=threading.Event()
        def feed():
            os.set_blocking(master,False);i=0
            while not stop.wait(.01):
                try:os.write(master,"".join(f"{j},{j*1000},{j%97}\n" for j in range(i,i+10)).encode())
                except BlockingIOError:pass
                i+=10
        th=threading.Thread(target=feed,daemon=True)
        try:
            for _ in range(200):
                try:urllib.request.urlopen(env["EIE_TEST_URL"]+"/api/health",timeout=1).close();break
                except OSError:time.sleep(.05)
            th.start()
            for name in ["phase1","phase2","phase3","phase4","phase5","new_workflows","phase6"]:
                print("Running",name,flush=True)
                subprocess.run([os.environ.get("EIE_NODE","node"),str(Path(__file__).with_name(name+".cjs"))],cwd=ROOT,env=env,check=True,timeout=140)
        finally:
            stop.set();proc.terminate();proc.wait(timeout=15);th.join(timeout=1) if th.is_alive() else None
            os.close(master);os.close(slave)


if __name__=="__main__":main()
