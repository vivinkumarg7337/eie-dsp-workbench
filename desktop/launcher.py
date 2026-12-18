"""Desktop launcher. Each instance owns a private loopback port and a browser window."""
import argparse
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--headless",action="store_true",help="Serve locally without opening a desktop window")
    parser.add_argument("--port",type=int,default=0)
    parser.add_argument("--plugin-worker",help=argparse.SUPPRESS)
    args=parser.parse_args()
    if args.plugin_worker:
        from backend.deployment.extensions import worker
        worker(args.plugin_worker)
        return
    if sys.platform == 'win32':
        data = Path(os.environ.get('LOCALAPPDATA', Path.home()/'AppData/Local'))/'eie-dsp'
    elif sys.platform == 'darwin':
        data = Path.home()/'Library/Application Support/eie-dsp'
    else:
        data = Path(os.getenv('XDG_DATA_HOME', Path.home()/'.local/share'))/'eie-dsp' 
    os.environ.setdefault("EIE_RECORDINGS_DIR",str(data/"recordings"))
    os.environ.setdefault("EIE_PLUGIN_DIR",str(data/"plugins"))
    import uvicorn
    from backend.server import app
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",args.port))
        server=uvicorn.Server(uvicorn.Config(app,host="127.0.0.1",loop="asyncio",http="h11",ws="websockets",log_level="warning"))
        url=f"http://127.0.0.1:{sock.getsockname()[1]}/"
        print(url,flush=True)
        if args.headless:
            server.run(sockets=[sock])
            return
        browser=next((p for name in ("google-chrome","chromium","chromium-browser","microsoft-edge") if (p:=shutil.which(name))),None)
        if not browser:
            import webbrowser
            threading.Timer(.8,webbrowser.open,args=(url,)).start()
            server.run(sockets=[sock])
            return
        thread=threading.Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
        thread.start()
        try:
            for _ in range(200):
                if server.started:break
                if not thread.is_alive():raise RuntimeError("Desktop server failed to start")
                time.sleep(.025)
            with tempfile.TemporaryDirectory(prefix="eie-desktop-") as profile:
                env=os.environ.copy()
                if getattr(sys,"frozen",False):
                    env["LD_LIBRARY_PATH"]=env.get("LD_LIBRARY_PATH_ORIG","")
                subprocess.run([browser,"--app="+url,"--user-data-dir="+profile,"--no-first-run"],env=env,check=True)
        finally:
            server.should_exit=True
            thread.join(timeout=5)


if __name__=="__main__":
    main()
