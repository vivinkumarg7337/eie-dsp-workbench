import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
import numpy as np
from acquisition.simulated.source import Simulator
from backend.codegen.export import ROOT, source
from backend.engine_manager.runtime import engines, live_chain
from octave_engine.adapter import executable

TRIALS = 9
gate = threading.Lock()


def external_run(config, engine, samples):
    # Only application-generated functions and numeric sample data enter this folder.
    with tempfile.TemporaryDirectory(prefix="eie-bench-") as folder:
        path = Path(folder)
        np.savetxt(path/"input.txt", samples, fmt="%.17g")
        (path/"pipeline.m").write_text(source(config, engine))
        (path/"bench_runner.m").write_text(f"""function bench_runner()
x = load('input.txt');
pipeline(x);
t = zeros({TRIALS},1);
for k=1:length(t)
    timer = tic;
    y = pipeline(x);
    t(k) = toc(timer)*1000;
end
dlmwrite('times.txt', t, 'precision','%.17g');
dlmwrite('output.txt', y, 'precision','%.17g');
fid=fopen('version.txt','w'); fprintf(fid,'%s',version()); fclose(fid);
end
""")
        args = ([executable(), "--no-init-file","--no-site-file","--quiet","--eval","bench_runner()"]
                if engine=="octave" else [sys.executable,"-c","from matlab_engine.adapter import run_in_worker; run_in_worker()"])
        env = dict(os.environ, PYTHONPATH=str(ROOT)+os.pathsep+os.environ.get("PYTHONPATH",""))
        with (path/"engine.log").open("wb") as log:
            proc = subprocess.Popen(args,cwd=path,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=os.name=="posix")
            try:
                proc.wait(timeout=90)
            except subprocess.TimeoutExpired:
                if os.name=="posix":
                    os.killpg(proc.pid,signal.SIGKILL)
                else:
                    proc.kill()
                proc.wait()
                raise ValueError("Engine launch or benchmark timed out (90 seconds).")
        if proc.returncode:
            detail=(path/"engine.log").read_text(errors="replace")[-500:]
            raise ValueError("Engine execution failed. "+detail)
        return np.loadtxt(path/"output.txt"), np.loadtxt(path/"times.txt"), (path/"version.txt").read_text()


def compare(config, ids):
    available = {e["id"]:e for e in engines()}
    samples = Simulator(config).read(config.fft)
    reference = live_chain(config,"python").process(samples)
    rows = []
    for key in ids:
        engine = available[key]
        try:
            if not engine["available"]:
                raise ValueError(engine["detail"])
            if engine["live"]:
                chain = live_chain(config,key)
                chain.process(samples)
                timing = []
                for _ in range(TRIALS):
                    chain.reset()
                    start = time.perf_counter_ns()
                    output = chain.process(samples)
                    timing.append((time.perf_counter_ns()-start)/1e6)
                version = engine["detail"]
            else:
                output,timing,version = external_run(config,key,samples)
            if output.shape != reference.shape or not np.isfinite(output).all():
                raise ValueError("Engine returned invalid samples")
            median = float(np.median(timing))
            if median<=0 or not np.isfinite(timing).all():
                raise ValueError("Runtime timer resolution insufficient")
            rows.append(dict(id=key, version=version, median=median, p95=float(np.percentile(timing,95)),
                             throughput=len(samples)*1000/median, error=float(np.max(abs(output-reference)))))
        except (OSError, ValueError, RuntimeError) as exc:
            rows.append(dict(id=key, failure=str(exc)))
    return dict(samples=len(samples), seed=config.seed, trials=TRIALS, rows=rows)
