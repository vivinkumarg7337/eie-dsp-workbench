"""Validate and evaluate a finite, captured engineering graph with explicit sample rates."""
from typing import Literal
import time
import numpy as np
from scipy import signal
from fastapi import APIRouter,HTTPException
from pydantic import BaseModel,Field,ConfigDict
from backend.pipeline.stream import Settings
from backend.engine_manager.runtime import live_chain
from backend.pipeline.blocks import Block
from py_dsp.filters.design import design
from matlab_engine.session import session, MatlabUnavailable

router=APIRouter(prefix="/api/graph")


class Node(BaseModel):
    model_config=ConfigDict(extra="forbid",allow_inf_nan=False)
    id:str=Field(min_length=1,max_length=80)
    kind:Literal["source","gain","offset","filter","rectify","delay","integrate","differentiate","sum","subtract","decimate","noise","scope"]
    inputs:list[str]=Field(default_factory=list,max_length=2)
    value:float=Field(1,ge=-1000,le=1000)
    engine:Literal["python","cpp","matlab"]="python"


class Trial(BaseModel):
    model_config=ConfigDict(allow_inf_nan=False)
    settings:Settings
    samples:list[float]=Field(min_length=2,max_length=4096)
    nodes:list[Node]=Field(min_length=1,max_length=32)


def execute(trial):
    nodes={n.id:n for n in trial.nodes}
    if len(nodes)!=len(trial.nodes) or sum(n.kind=="source" for n in trial.nodes)!=1:
        raise ValueError("Use unique block IDs and one source.")
    values={};active=set();stats={}
    def visit(key):
        if key in values:return values[key]
        if key not in nodes:raise ValueError("Unknown input block")
        if key in active:raise ValueError("Graph contains a cycle")
        n=nodes[key];active.add(key)
        count=0 if n.kind=="source" else 2 if n.kind in ("sum","subtract") else 1
        if len(n.inputs)!=count:raise ValueError(f"{n.kind} requires {count} connected input(s)")
        upstream=[visit(i) for i in n.inputs]
        x,fs=upstream[0] if upstream else (np.asarray(trial.samples),trial.settings.fs)
        if n.engine!="python" and n.kind not in ("filter","gain","offset","rectify"):
            raise ValueError(f"{n.kind} supports the Python engine only")
        start=time.perf_counter_ns()
        if n.kind in ("filter","gain","offset","rectify"):
            cfg=Settings.model_validate(dict(trial.settings.model_dump(),fs=fs,source="simulator",
                                blocks=[Block(kind=n.kind,value=n.value).model_dump()])) if fs in (1000,2000,4000,8000) else None
            if cfg is None:
                # Design the requested filter at the actual branch rate.
                cfg=trial.settings.model_copy(update={"fs":fs,"blocks":[Block(kind=n.kind,value=n.value)]})
                if n.kind=="filter" and (cfg.cutoff>=fs/2 or (cfg.filter in ("bandpass","bandstop") and cfg.upper>=fs/2)):
                    raise ValueError("Filter exceeds branch Nyquist")
            if n.engine=="matlab":
                sos=design(cfg) if n.kind=="filter" and not cfg.bypass else np.empty((0,6))
                y=session.run(n.kind,x,n.value,sos)
            else:
                y=live_chain(cfg,n.engine).process(x)
        elif n.kind in ("sum","subtract"):
            other,rate=upstream[1]
            if rate!=fs or len(other)!=len(x):raise ValueError("Arithmetic inputs require the same sample rate and length")
            y=x+other if n.kind=="sum" else x-other
        elif n.kind=="delay":
            lag=int(n.value)
            if lag!=n.value or lag<0:raise ValueError("Delay requires a nonnegative integer")
            y=np.pad(x,(lag,0))[:len(x)]
        elif n.kind=="decimate":
            factor=int(n.value)
            if factor!=n.value or not 2<=factor<=16:raise ValueError("Decimation requires an integer factor from 2 to 16")
            y=signal.resample_poly(x,1,factor);fs=fs/factor
        elif n.kind=="integrate":y=np.cumsum(x)/fs
        elif n.kind=="differentiate":y=np.diff(x,prepend=x[0])*fs
        elif n.kind=="noise":y=x+np.random.default_rng(trial.settings.seed).normal(0,abs(n.value),len(x))
        else:y=x
        elapsed=(time.perf_counter_ns()-start)/1e6
        if not np.isfinite(y).all() or np.max(abs(y))>1e100:raise ValueError("Graph output exceeded numeric range")
        values[key]=(y,fs);active.remove(key)
        stats[key]=dict(ms=elapsed,fs=fs,rms=float(np.sqrt(np.mean(y*y))),samples=len(y),values=y.tolist())
        return values[key]
    for key in nodes:visit(key)
    return stats


@router.post("")
def graph(trial:Trial):
    try:
        return execute(trial)
    except MatlabUnavailable as exc:
        raise HTTPException(503,str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
