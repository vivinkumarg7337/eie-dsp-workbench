"""A session references the original per-device takes without resampling them."""
import csv
import heapq
import io
import json
import sqlite3
import math
import numpy as np
from pydantic import BaseModel, Field
from contextlib import closing, ExitStack
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from backend.recorder.library import directory

router = APIRouter(prefix="/api/device-sessions")


def location():
    path = directory()/"xyz"/"sessions"
    path.mkdir(parents=True,exist_ok=True)
    return path


def session_db(key):
    path = location()/f"{UUID(str(key))}.db"
    if not path.is_file():
        raise HTTPException(404,"Unknown device session")
    return sqlite3.connect(path)


@router.post("")
def create():
    key=uuid4()
    with closing(sqlite3.connect(location()/f"{key}.db")) as db, db:
        db.execute("CREATE TABLE tracks(device TEXT PRIMARY KEY,take TEXT UNIQUE,end_reason TEXT)")
    return {"key":str(key)}


def attach(key,device,take):
    with closing(session_db(key)) as db, db:
        try:
            db.execute("INSERT INTO tracks(device,take) VALUES(?,?)",(device,str(take)))
        except sqlite3.IntegrityError as exc:
            raise ValueError("Device ID already used in session") from exc


@router.get("")
def sessions():
    return [p.stem for p in sorted(location().glob("*.db"),key=lambda p:p.stat().st_mtime,reverse=True)]


def finished(key,take,reason):
    with closing(session_db(key)) as db, db:
        db.execute("UPDATE tracks SET end_reason=? WHERE take=?",(reason,str(take)))


def tracks(key):
    with closing(session_db(key)) as db:
        return list(db.execute("SELECT device,take,end_reason FROM tracks ORDER BY rowid"))


class ClockFit(BaseModel):
    reference: str
    # device ID,reference sequence,device sequence,fit or check
    events: str = Field(max_length=32768)
    mode: str = "events"


def read_fit(key):
    with closing(session_db(key)) as db:
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='alignment'").fetchone():
            return json.loads(db.execute("SELECT data FROM alignment").fetchone()[0])


@router.get("/{key}/alignment")
def alignment(key:UUID):
    return dict(devices=[d for d,_,_ in tracks(key)],fit=read_fit(key))


@router.post("/{key}/alignment")
def calibrate(key:UUID, request:ClockFit):
    members=tracks(key)
    if len(members)<2 or request.reference not in [d for d,_,_ in members] or request.mode not in ("events","arrival"):
        raise HTTPException(422,"Choose a reference from a session with at least two devices")
    try:
        with ExitStack() as stack:
            dbs={}
            for device,take,reason in members:
                db=stack.enter_context(closing(sqlite3.connect(directory()/"xyz"/"devices"/f"{UUID(take)}.db")))
                if not reason: raise ValueError("Stop the recording before calibration")
                dbs[device]=db
                if db.execute("SELECT 1 FROM (SELECT device_time_us t,lag(device_time_us) OVER (ORDER BY rowid) prev FROM samples) WHERE t<prev LIMIT 1").fetchone():
                    raise ValueError(f"{device}: clock reset detected; a single drift fit is invalid")
            def timestamp(device,seq):
                result=dbs[device].execute("SELECT device_time_us FROM samples WHERE seq=? LIMIT 2",(int(seq),)).fetchall()
                if len(result)!=1: raise ValueError(f"{device}: sequence {seq} is absent or ambiguous")
                return result[0][0]
            groups={d:[] for d in dbs}
            if request.mode=="events":
                for parts in csv.reader(request.events.splitlines()):
                    if not parts: continue
                    if len(parts)!=4: raise ValueError("Expected device,reference_seq,device_seq,fit or check")
                    d,ref,seq,role=[v.strip() for v in parts]
                    if d not in dbs or d==request.reference or role not in ("fit","check"): raise ValueError("Invalid event device or role")
                    groups[d].append((timestamp(d,seq),timestamp(request.reference,ref),role))
            models={}
            for d,db in dbs.items():
                if request.mode=="events" and d==request.reference:
                    models[d]=dict(origin=0,offset_us=0,slope=1,drift_ppm=0)
                    continue
                if request.mode=="arrival":
                    count=db.execute("SELECT count(*) FROM samples").fetchone()[0]
                    groups[d]=[(x,y,"check" if i%5==2 else "fit") for i,(x,y) in enumerate(db.execute("SELECT device_time_us,host_arrival_us FROM samples WHERE (rowid-1)%?=0 ORDER BY rowid",(max(1,math.ceil(count/2048)),)))]
                fits=[(x,y) for x,y,r in groups[d] if r=="fit"]
                if len({x for x,_ in fits})!=len(fits) or len(fits)<2: raise ValueError(f"{d}: need at least two distinct fit timestamps")
                checks=[(x,y) for x,y,r in groups[d] if r=="check"]
                if set(x for x,_ in fits)&set(x for x,_ in checks): raise ValueError("Check events must be independent of fit events")
                xs,ys=np.array(fits,dtype=float).T
                origin=int(xs[0]); base=int(ys[0]); x=xs-origin; y=ys-base
                slope=float(np.dot(x-x.mean(),y-y.mean())/np.dot(x-x.mean(),x-x.mean()))
                if not np.isfinite(slope) or slope<=0: raise ValueError(f"{d}: invalid clock rate")
                offset=base-origin+float(y.mean()-slope*x.mean())
                def errors(points):
                    if not points:return None
                    err=np.array([(a-origin)*slope+offset-(b-origin) for a,b in points])
                    return dict(count=len(points),rms_us=float(np.sqrt(np.mean(err**2))),max_us=float(np.max(abs(err))))
                models[d]=dict(origin=origin,offset_us=offset,slope=slope,drift_ppm=(1/slope-1)*1e6,fit=errors(fits),check=errors(checks))
        report=dict(mode=request.mode,reference=request.reference if request.mode=="events" else "host arrival",events=request.events,models=models)
        with closing(session_db(key)) as db,db:
            db.execute("CREATE TABLE IF NOT EXISTS alignment(id INTEGER PRIMARY KEY,data TEXT)")
            db.execute("INSERT OR REPLACE INTO alignment VALUES(1,?)",(json.dumps(report),))
        return report
    except (ValueError,OverflowError) as exc:
        raise HTTPException(422,str(exc)) from exc


def stream(members,as_csv,fit=None):
    with ExitStack() as stack:
        names=["device_id","seq","device_time_us","host_arrival_us","missing_before"]
        if fit: names.append("aligned_time_us")
        streams=[]
        fields={}
        metadata=[]
        for device,take,reason in members:
            path=directory()/"xyz"/"devices"/f"{UUID(take)}.db"
            db=stack.enter_context(closing(sqlite3.connect(path.as_uri()+"?mode=ro",uri=True)))
            db.execute("BEGIN")
            info=json.loads(db.execute("SELECT data FROM device_info").fetchone()[0])
            info["end_reason"]=reason
            metadata.append(info)
            cols=[f"{device}.{r[1]}" for r in db.execute("PRAGMA table_info(samples)")][4:]
            fields[device]=len(names)
            names.extend(cols)
            def events(device,db):
                clock=fit["models"][device] if fit else None
                order="device_time_us" if clock else "host_arrival_us"
                for row in db.execute(f"SELECT * FROM samples ORDER BY {order},rowid"):
                    aligned=clock["origin"]+clock["offset_us"]+(row[1]-clock["origin"])*clock["slope"] if clock else row[2]
                    yield aligned,device,row
            streams.append(events(device,db))
        def line(values):
            out=io.StringIO()
            csv.writer(out).writerow(values)
            return out.getvalue()
        yield line(names) if as_csv else json.dumps({"tracks":metadata,"alignment":fit})+"\n"
        for aligned,device,row in heapq.merge(*streams,key=lambda e:e[0]):
            if as_csv:
                values=[device,*row[:4]]+([aligned] if fit else [])+[""]*(len(names)-5-bool(fit))
                pos=fields[device]
                values[pos:pos+len(row)-4]=row[4:]
                yield line(values)
            else:
                yield json.dumps({"device":device,"row":row,"timeline_us":aligned})+"\n"


def requested_fit(key,aligned):
    if aligned:
        fit=read_fit(key)
        if not fit: raise HTTPException(409,"Calibrate the session first")
        return fit

@router.get("/{key}/replay")
def replay(key:UUID,aligned:bool=False):
    return StreamingResponse(stream(tracks(key),False,requested_fit(key,aligned)),media_type="application/x-ndjson")


@router.get("/{key}/csv")
def export(key:UUID,aligned:bool=False):
    return StreamingResponse(stream(tracks(key),True,requested_fit(key,aligned)),media_type="text/csv",headers={"Content-Disposition":f'attachment; filename="session-{key}.csv"'})
