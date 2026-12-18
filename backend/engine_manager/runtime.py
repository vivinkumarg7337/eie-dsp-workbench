import platform
from matlab_engine.adapter import installed as has_matlab
from octave_engine.adapter import executable
from backend.pipeline.blocks import Chain
from py_dsp.filters.design import design

try:
    from backend.engine_manager import eie_native
except (ImportError, OSError):
    eie_native = None


def engines():
    return [
        dict(id="python", name="Python / SciPy", live=True, available=True, detail=platform.python_version()),
        dict(id="cpp", name="Native C++", live=True, available=eie_native is not None,
             detail=f"C++17 · {eie_native.version}" if eie_native else "Build the pybind11 module"),
        dict(id="matlab", name="MATLAB", live=False, available=has_matlab(),
             detail="Batch · license checked at launch" if has_matlab() else "MATLAB Engine for Python required"),
        dict(id="octave", name="GNU Octave", live=False, available=bool(executable()),
             detail="Batch · Octave CLI" if executable() else "Octave CLI required"),
    ]


def live_chain(config, engine):
    if engine == "python":
        return Chain(config)
    if engine != "cpp" or eie_native is None:
        raise ValueError(f"Live pipeline engine unavailable: {engine}")
    stages = [(b.kind, b.value) for b in config.blocks if b.kind != "filter" or not config.bypass]
    return eie_native.Pipeline(stages, design(config).tolist())
