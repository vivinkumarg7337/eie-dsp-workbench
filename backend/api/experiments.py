"""Immutable experiment revisions and bounded, timestamp-preserving take playback."""
from typing import Literal
import io
import json
import os
import platform
import tempfile
import h5py
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
import sqlite3
from contextlib import closing
from datetime import datetime,timezone
from pathlib import Path
from uuid import UUID
import numpy as np
import scipy
from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel,Field
from scipy.io import savemat
from backend.pipeline.shot_analysis import harmonic_fit
from backend.pipeline.stream import Settings
from backend.recorder.library import directory,path_for
from py_dsp.filters.design import design

router=APIRouter(prefix="/api")


class Experiment(BaseModel):
    project:str=Field(min_length=1,max_length=80)
    name:str=Field(min_length=1,max_length=80)
    notes:str=Field("",max_length=2000)
    settings:Settings


def library():
    path=Path(os.environ.get("EIE_EXPERIMENT_DB",directory().parent/"experiments.sqlite3"))
    path.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(path,timeout=10)
    db.row_factory=sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS revisions(id INTEGER PRIMARY KEY, project TEXT, name TEXT,
               version INTEGER, created TEXT, notes TEXT, settings TEXT, provenance TEXT, UNIQUE(project,name,version))""")
    return db


@router.post("/experiments")
def save(experiment:Experiment):
    project,name=experiment.project.strip(),experiment.name.strip()
    if not project or not name:
        raise HTTPException(422,"Enter a project and experiment name.")
    s=experiment.settings
    provenance=dict(engine=s.engine,python=platform.python_version(),scipy=scipy.__version__,
                    sample_rate=s.fs,units="a.u.",sos=design(s).tolist())
    with closing(library()) as db,db:
        db.execute("BEGIN IMMEDIATE")
        version=db.execute("SELECT coalesce(max(version),0)+1 FROM revisions WHERE project=? AND name=?",(project,name)).fetchone()[0]
        row=db.execute("INSERT INTO revisions(project,name,version,created,notes,settings,provenance) VALUES(?,?,?,?,?,?,?)",
            (project,name,version,datetime.now(timezone.utc).isoformat(),experiment.notes,s.model_dump_json(),json.dumps(provenance)))
        return dict(id=row.lastrowid,version=version)


@router.get("/experiments")
def list_experiments():
    with closing(library()) as db:
        return [dict(r) for r in db.execute("SELECT id,project,name,version,created,notes FROM revisions ORDER BY id DESC")]


@router.get("/experiments/{key}")
def load(key:int):
    with closing(library()) as db:
        r=db.execute("SELECT * FROM revisions WHERE id=?",(key,)).fetchone()
    if r is None:
        raise HTTPException(404,"Experiment revision not found")
    return dict(dict(r),settings=json.loads(r["settings"]),provenance=json.loads(r["provenance"]))


def take_db(key):
    p=path_for(str(key))
    if not p.is_file():
        raise HTTPException(404,"Recording not found")
    return sqlite3.connect(p.as_uri()+"?mode=ro",uri=True)


@router.get("/recordings/{key}/shot")
def shot(key:UUID):
    with closing(take_db(key)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='trigger_info'").fetchone():
            return None
        spec = json.loads(db.execute("SELECT spec FROM trigger_info").fetchone()[0])
        rows = db.execute("SELECT * FROM samples ORDER BY rowid").fetchall()
        settings = json.loads(db.execute("SELECT settings FROM info").fetchone()[0])
        return dict(spec=spec, rows=rows, fs=settings["fs"])


@router.get("/recordings/{key}/shot/harmonics")
def shot_harmonics(key:UUID, fundamental:float=Query(gt=0), channel:Literal["raw","output"]="raw"):
    capture = shot(key)
    if capture is None:
        raise HTTPException(404,"Single-shot capture required")
    rows = np.asarray(capture["rows"])
    t = rows[:,1] - rows[0,1]
    y = rows[:,2 if channel=="raw" else 3]
    nyquist = capture["fs"]/2
    try:
        return harmonic_fit(t, y, fundamental, nyquist)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc


@router.get("/recordings/{key}/window")
def window(key:UUID,start:int=Query(0,ge=0),size:int=Query(512,ge=1,le=4096)):
    with closing(take_db(key)) as db,db:
        db.execute("BEGIN")
        total=db.execute("SELECT coalesce(max(rowid),0) FROM samples").fetchone()[0]
        rows=db.execute("SELECT * FROM samples WHERE rowid>? ORDER BY rowid LIMIT ?",(start,size)).fetchall()
        settings=json.loads(db.execute("SELECT settings FROM info").fetchone()[0])
    return dict(total=total,start=start,rows=rows,fs=settings["fs"])


@router.get("/recordings/{key}/array/{kind}")
def array_export(key:UUID,kind:str):
    if kind=="h5":
        return hdf5_export(key)
    if kind not in ("mat","npy"):
        raise HTTPException(422,"Choose MAT, NPY or HDF5")
    with closing(take_db(key)) as db:
        rows=db.execute("SELECT * FROM samples ORDER BY rowid LIMIT 250001").fetchall()
        metadata=db.execute("SELECT settings FROM info").fetchone()[0]
    if len(rows)>250000:
        raise HTTPException(413,"Array export supports 250000 rows. Use streaming CSV for longer recordings.")
    data=np.asarray(rows,dtype="<f8").reshape(-1,5)
    columns=["sequence","time_s","raw","output","missing_before"]
    buf=io.BytesIO()
    if kind=="mat":
        savemat(buf,dict(samples=data,columns=columns,settings_json=metadata))
    else:
        records=np.empty(len(data),dtype=[(c,"<f8") for c in columns])
        for i,c in enumerate(columns):
            records[c]=data[:,i]
        np.save(buf,records,allow_pickle=False)
    return Response(buf.getvalue(),media_type="application/octet-stream",headers={"Content-Disposition":f'attachment; filename="take-{key}.{kind}"'})

def hdf5_export(key):
    with closing(take_db(key)) as db:
        db.execute("BEGIN")
        with tempfile.NamedTemporaryFile(suffix=".h5",delete=False) as temp:
            filename=temp.name
        try:
            with h5py.File(filename,"w") as archive:
                archive.attrs["settings_json"]=db.execute("SELECT settings FROM info").fetchone()[0]
                archive.attrs["columns"]="sequence,time_s,raw,output,missing_before"
                table=archive.create_dataset("samples",(0,5),maxshape=(None,5),chunks=(2048,5),dtype="<f8",compression="gzip")
                cursor=db.execute("SELECT * FROM samples ORDER BY rowid")
                while chunk:=cursor.fetchmany(4096):
                    offset=len(table);table.resize(offset+len(chunk),axis=0);table[offset:]=chunk
            return FileResponse(filename,filename=f"take-{key}.h5",background=BackgroundTask(os.unlink,filename))
        except BaseException:
            os.unlink(filename)
            raise


@router.get("/examples")
def examples():
    return json.loads((Path(__file__).resolve().parents[2]/"experiments/examples.json").read_text())
