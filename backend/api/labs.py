import csv
import io
import sqlite3
from uuid import UUID
import numpy as np
from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from backend.recorder.library import path_for
from py_dsp.sensor_fusion import orientation
from py_dsp.control import feedback
from py_dsp.communication import modem
from py_dsp.vibration import rotor
from py_dsp.mathematics import workbench
from py_dsp.filters import comparison
from py_dsp.audio import laboratory

router=APIRouter(prefix="/api/labs")
LABS={"filters":(comparison.Filters,comparison.run),"math":(workbench.Math,workbench.run),"imu":(orientation.Imu,orientation.run),"control":(feedback.Control,feedback.run),
      "comms":(modem.Link,modem.run),"vibration":(rotor.Rotor,rotor.run),"audio":(laboratory.Audio,laboratory.run)}


@router.get("")
def catalogue():
    return {key:model.model_json_schema()["properties"] for key,(model,_) in LABS.items()}


@router.post("/audio/clip")
async def audio_clip(request:Request, fs:int, center:float=800,gain:float=4,reduction:float=.3):
    data=bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>96000*10*4:
            raise HTTPException(413,"Audio exceeds the 10-second clip limit.")
        data.extend(chunk)
    try:
        params=laboratory.Audio(center=center,gain=gain,reduction=reduction)
        return await run_in_threadpool(laboratory.run,params,np.frombuffer(data,dtype="<f4"),fs)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc


@router.post("/imu/csv")
async def imu_csv(request:Request,correction:float=.035,calibrate:bool=True):
    data=bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>1000000:
            raise HTTPException(413,"CSV limit is 1 MB or 5000 rows.")
        data.extend(chunk)
    def compute():
        reader=csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
        names=("time_s","ax_g","ay_g","az_g","gx_dps","gy_dps","gz_dps")
        if not set(names)<=set(reader.fieldnames or []):
            raise ValueError("Required columns: "+", ".join(names))
        rows=[]
        for row in reader:
            if len(rows)>=5000:
                raise ValueError("CSV limit is 5000 rows.")
            rows.append([float(row[n]) for n in names])
        if len(rows)<3:
            raise ValueError("At least three IMU rows are required.")
        values=np.asarray(rows)
        return orientation.measured(orientation.Imu(correction=correction,calibrate=calibrate),values[:,0],values[:,1:4],values[:,4:])
    try:
        return await run_in_threadpool(compute)
    except (ValueError,TypeError,csv.Error) as exc:
        raise HTTPException(422,str(exc)) from exc


@router.post("/vibration/take/{key}")
def vibration_take(key:UUID,params:rotor.Rotor):
    path=path_for(str(key))
    if not path.exists():
        raise HTTPException(404,"Recording not found.")
    db=sqlite3.connect(path)
    try:
        rows=db.execute("SELECT time_s,raw,missing_before FROM samples ORDER BY rowid DESC LIMIT 16384").fetchall()[::-1]
    finally:
        db.close()
    if len(rows)<512:
        raise HTTPException(422,"Record at least 512 samples.")
    times,x,gaps=np.asarray(rows).T
    steps=np.diff(times)
    dt=np.median(steps)
    if dt<=0 or gaps[1:].any() or np.max(abs(steps-dt)) > .05*dt:
        raise HTTPException(422,"Vibration FFT requires a contiguous take with less than 5% sample timing deviation.")
    try:
        return rotor.run(params,x,1/dt)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc


@router.post("/{lab}")
def simulate(lab:str,params:dict):
    if lab not in LABS:
        raise HTTPException(404,"Unknown engineering lab")
    model,run=LABS[lab]
    try:
        return run(model.model_validate(params))
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
