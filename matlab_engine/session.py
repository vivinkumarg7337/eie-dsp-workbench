"""One owned MATLAB process, serialized across workbench requests."""
import atexit
from contextlib import contextmanager
from multiprocessing import get_context
from pathlib import Path
from threading import RLock
from uuid import uuid4

import numpy as np
from matlab_engine.adapter import installed


class MatlabUnavailable(RuntimeError):
    pass


def worker(pipe):
    engine = None
    try:
        import matlab.engine
        engine = matlab.engine.start_matlab()
        engine.addpath(str(Path(__file__).resolve().parent/"scripts"), nargout=0)
        pipe.send((True, engine.version()))
        while True:
            request = pipe.recv()
            if request is None:
                break
            kind, x, value, sos = request
            matrix = matlab.double(x.reshape(-1,1).tolist())
            coefficients = matlab.double(sos.tolist())
            y = engine.eie_process_node(kind, matrix, float(value), coefficients)
            result = np.asarray(y, dtype=float).reshape(-1)
            if result.shape != x.shape or not np.isfinite(result).all():
                raise ValueError("MATLAB returned invalid node output")
            pipe.send((True, result))
    except EOFError:
        pass
    except Exception as exc:
        pipe.send((False,str(exc)))
    finally:
        if engine is not None:
            engine.quit()
        pipe.close()


class MatlabSession:
    def __init__(self):
        self.lock = RLock()
        self.process = self.pipe = None
        self.id = self.version = None

    def status(self):
        with self.lock:
            running = self.process is not None and self.process.is_alive()
            return dict(available=installed(),running=running,session_id=self.id if running else None,
                        version=self.version if running else None)

    def _receive(self):
        try:
            if not self.pipe.poll(90):
                raise MatlabUnavailable("MATLAB timed out after 90 seconds")
            ok, result = self.pipe.recv()
            if not ok:
                raise MatlabUnavailable(result)
            return result
        except (OSError,EOFError) as exc:
            raise MatlabUnavailable("MATLAB worker disconnected") from exc

    def start(self):
        with self.lock:
            if self.process is not None and self.process.is_alive():
                return self.status()
            self.close()
            if not installed():
                raise MatlabUnavailable("Install licensed MATLAB and its matching MATLAB Engine for Python in the workbench environment.")
            ctx = get_context("spawn")
            self.pipe, child = ctx.Pipe()
            self.process = ctx.Process(target=worker,args=(child,),daemon=True)
            self.process.start()
            child.close()
            try:
                self.version = self._receive()
            except MatlabUnavailable:
                self.close()
                raise
            self.id = str(uuid4())
            return self.status()

    @contextmanager
    def lease(self):
        with self.lock:
            if self.process is None or not self.process.is_alive():
                self.start()
            yield self

    def run(self,kind,x,value,sos):
        with self.lease():
            try:
                self.pipe.send((kind,np.asarray(x,dtype=float),value,np.asarray(sos,dtype=float)))
                return self._receive()
            except (OSError,EOFError,MatlabUnavailable) as exc:
                self.close()
                raise MatlabUnavailable(str(exc)) from exc

    def close(self):
        with self.lock:
            if self.process is not None:
                try:
                    self.pipe.send(None)
                except (BrokenPipeError,EOFError,OSError):
                    pass
                self.process.join(3)
                if self.process.is_alive():
                    self.process.terminate()
                    self.process.join()
                self.pipe.close()
                self.process.close()
            self.pipe = self.process = self.id = self.version = None


session = MatlabSession()
atexit.register(session.close)
