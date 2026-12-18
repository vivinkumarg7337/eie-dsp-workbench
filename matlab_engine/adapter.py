"""MATLAB Engine discovery and isolated batch runner."""
from importlib.util import find_spec

def installed():
    try:
        return find_spec("matlab.engine") is not None
    except (ImportError, OSError, RuntimeError):
        return False


def run_in_worker():
    """Executed in a timeout-controlled child process with a private working folder."""
    import matlab.engine
    import os
    engine = matlab.engine.start_matlab()
    try:
        engine.cd(os.getcwd(), nargout=0)
        engine.bench_runner(nargout=0)
    finally:
        engine.quit()
