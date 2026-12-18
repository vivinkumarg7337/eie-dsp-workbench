"""Warm per-axis node comparisons on a saved six-axis IMU take."""
from contextlib import closing, nullcontext
from time import perf_counter_ns
from typing import Literal
from uuid import UUID
import json

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
import numpy as np
from scipy.signal import butter, sosfilt

from backend.api.xyz import database, profiles
from matlab_engine.session import session, MatlabUnavailable

router = APIRouter(prefix="/api/matlab")
AXES = profiles["imu6"]


class Comparison(BaseModel):
    engines: list[Literal["scipy","matlab"]] = Field(min_length=6,max_length=6)
    cutoff: float = Field(gt=0,allow_inf_nan=False)


@router.get("/session")
def status():
    return session.status()


@router.post("/session")
def start():
    try:
        return session.start()
    except MatlabUnavailable as exc:
        raise HTTPException(503,str(exc)) from exc


@router.delete("/session")
def stop():
    session.close()
    return session.status()


def read_take(key):
    with closing(database(key)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='device_info'").fetchone():
            raise ValueError("Choose a six-axis device recording.")
        info=json.loads(db.execute("SELECT data FROM device_info").fetchone()[0])
        if info.get("channels",[])[:6]!=list(AXES):
            raise ValueError("Choose a six-axis device recording.")
        # Read by schema position; imported channel units may vary.
        rows=db.execute("SELECT * FROM samples ORDER BY rowid LIMIT 100001").fetchall()
    if not 2<=len(rows)<=100000:
        raise ValueError("Choose a recording with 2 to 100,000 samples.")
    ticks=np.array([r[1] for r in rows],dtype=np.int64)
    breaks=np.array([i for i,r in enumerate(rows) if i and (r[3] or ticks[i]<=ticks[i-1])],dtype=int)
    dt=np.diff(ticks)
    good=np.delete(dt,breaks-1)
    rate=info.get("sample_rate") or (1e6/np.median(good) if good.size else None)
    if rate is None or not np.isfinite(rate) or rate<=0:
        raise ValueError("Cannot determine a positive sample rate.")
    return np.asarray([r[4:10] for r in rows],dtype=float), rate, breaks, info["units"][:6]


def compare(key,request):
    axes,rate,breaks,units=read_take(key)
    if request.cutoff>=rate/2:
        raise ValueError("Cutoff must be below the recording's Nyquist frequency.")
    sos=butter(2,request.cutoff,fs=rate,output="sos")
    use_matlab="matlab" in request.engines
    failure=None
    lease=session.lease() if use_matlab else nullcontext()
    items=[]
    references=[]
    def measure(parts,engine):
        times=[]
        for trial in range(6):
            t=perf_counter_ns()
            outputs=[session.run("filter",part,1,sos) if engine=="matlab" else sosfilt(sos,part) for part in parts]
            result=np.concatenate(outputs)
            if trial:
                times.append((perf_counter_ns()-t)/1e6)
        return result, float(np.median(times)), float(np.percentile(times,95))
    for i,axis in enumerate(AXES):
        parts=np.split(axes[:,i],breaks)
        ref,median,p95=measure(parts,"scipy")
        references.append(ref)
        items.append(dict(axis=axis,unit=units[i],engine=request.engines[i],scipy_ms=median,scipy_p95=p95))
        if request.engines[i]=="scipy":
            items[-1].update(ms=median,p95=p95)
    try:
        with lease:
            for i,item in enumerate(items):
                if item["engine"]=="matlab":
                    parts=np.split(axes[:,i],breaks)
                    result,median,p95=measure(parts,"matlab")
                    error=result-references[i]
                    item.update(ms=median,p95=p95,max_error=float(np.max(abs(error))),
                                rms_error=float(np.sqrt(np.mean(error**2))))
            sid=session.id if use_matlab else None
    except MatlabUnavailable as exc:
        failure=str(exc)
        sid=None
    return dict(samples=len(axes),rate=rate,resets=len(breaks),trials=5,rows=items,session_id=sid,failure=failure)


@router.post("/device/{key}")
def device(key:UUID,request:Comparison):
    try:
        return compare(key,request)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
