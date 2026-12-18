import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

ROOT=Path(__file__).resolve().parents[2]


class Manifest(BaseModel):
    api:int
    id:str=Field(pattern=r"^[a-z][a-z0-9_]{0,47}$")
    name:str=Field(min_length=1,max_length=64)
    description:str=Field(max_length=256)


class Measurement(BaseModel):
    model_config=ConfigDict(allow_inf_nan=False)
    name:str=Field(min_length=1,max_length=80)
    value:float
    unit:str=Field(max_length=24)


def discover():
    folders=[ROOT/"plugins"]
    if os.getenv("EIE_PLUGIN_DIR"):
        folders.append(Path(os.environ["EIE_PLUGIN_DIR"]))
    valid={}
    issues=[]
    for directory in folders:
        for path in sorted(directory.glob("*/plugin.json")):
            try:
                m=Manifest.model_validate_json(path.read_bytes())
                if m.api!=1 or m.id!=path.parent.name or m.id in valid or not (path.parent/"analysis.py").is_file():
                    raise ValueError("Require unique folder-matching ID, API 1 and analysis.py")
                valid[m.id]=(m,path.parent/"analysis.py")
            except (OSError,ValueError) as exc:
                issues.append(f"{path.parent.name}: {exc}")
    return valid,issues


def worker(key):
    import numpy as np
    from contextlib import redirect_stdout
    plugins,_=discover()
    if key not in plugins:
        raise ValueError("Plugin is unavailable")
    spec=importlib.util.spec_from_file_location("eie_extension",plugins[key][1])
    mod=importlib.util.module_from_spec(spec)
    data=json.load(sys.stdin)
    with redirect_stdout(sys.stderr):
        spec.loader.exec_module(mod)
        values=mod.analyze(np.asarray(data["samples"],dtype=float),data["fs"])
    if not isinstance(values,list) or not 1<=len(values)<=32:
        raise ValueError("Return 1–32 scalar measurements")
    print(json.dumps([m.model_dump() for m in TypeAdapter(list[Measurement]).validate_python(values)]))


def analyze(key,samples,fs):
    if key not in discover()[0]:
        raise ValueError("Unknown or invalid plugin")
    cmd=([sys.executable,"--plugin-worker",key] if getattr(sys,"frozen",False)
         else [sys.executable,"-m","backend.deployment.extensions",key])
    try:
        p=subprocess.run(cmd,input=json.dumps(dict(samples=samples,fs=fs)),cwd=ROOT,
                         capture_output=True,text=True,timeout=10)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("Plugin exceeded its 10-second execution limit") from exc
    if p.returncode:
        raise ValueError(p.stderr.strip().splitlines()[-1][:300] if p.stderr.strip() else "Plugin failed")
    return json.loads(p.stdout)


if __name__=="__main__":
    worker(sys.argv[1])
