"""MATLAB exchange for the Devices recording library."""
import io
import json
import os
import re
import sqlite3
from contextlib import closing
from uuid import UUID, uuid4

import h5py
import numpy as np
from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool
from scipy.io import loadmat, savemat, whosmat

from backend.api.xyz import database, folder, profiles

router = APIRouter(prefix="/api/mat")
CLOCKS = ("seq", "device_time_us", "host_arrival_us", "missing_before")
ROS = ("ros_stamp_sec", "ros_stamp_nanosec", "frame_id", "qx", "qy", "qz", "qw", "clock_sec", "clock_nanosec")
AXES = list(profiles["imu6"])
UNITS = ["m/s²"]*3 + ["rad/s"]*3
LIMIT = 64*1024*1024
NUMERIC = {"double", "single", *(f"{t}{b}" for t in ("int","uint") for b in (8,16,32,64))}


@router.get("/device/{key}")
def export_device(key: UUID):
    with closing(database(key)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='device_info'").fetchone():
            raise HTTPException(422, "Select a recording from the Devices library.")
        entry = db.execute("SELECT data FROM device_info").fetchone()
        meta = json.loads(entry[0])
        cursor = db.execute("SELECT * FROM samples ORDER BY rowid")
        rows = cursor.fetchall()
    names = [d[0] for d in cursor.description]
    variables = [*CLOCKS, *meta["channels"], *names[4+len(meta["channels"]):]]
    data = {}
    for i, name in enumerate(variables):
        values = [row[i] for row in rows]
        if name == "frame_id":
            data[name] = np.array([v or "" for v in values], dtype=object)
        elif name in CLOCKS or name in ROS and name not in ("qx","qy","qz","qw"):
            # A nullable external arrival clock is represented by an empty variable.
            if all(v is None for v in values):
                data[name] = np.empty(0)
            elif any(v is None for v in values):
                data[name] = np.array([np.nan if v is None else v for v in values])
            else:
                data[name] = np.array(values,dtype=np.int64)
        else:
            data[name] = np.array(values,dtype=np.float64)
    data.update(channel_names=np.array(meta["channels"],dtype=object),
                channel_units=np.array(meta["units"],dtype=object),time_unit="us",
                workbench_info=json.dumps(meta,ensure_ascii=False))
    out = io.BytesIO()
    savemat(out,data,oned_as="column",do_compression=True)
    return Response(out.getvalue(),media_type="application/octet-stream",
                    headers={"Content-Disposition":f'attachment; filename="imu-{key}.mat"'})


async def body(request):
    buf = io.BytesIO()
    async for chunk in request.stream():
        if buf.tell()+len(chunk)>LIMIT:
            raise HTTPException(413,"MAT file exceeds 64 MiB.")
        buf.write(chunk)
    buf.seek(0)
    return buf


def read_file(buf, wanted=()):
    """List selectable vectors/columns and load only the selected top-level arrays."""
    wanted = set(wanted)
    shapes, arrays, meta = {}, {}, {}
    header = buf.read(520)
    if header.startswith(b"\x89HDF\r\n\x1a\n") or header[512:520] == b"\x89HDF\r\n\x1a\n":
        buf.seek(0)
        with h5py.File(buf,"r") as h:
            for name in h:
                if not isinstance(h.get(name,getlink=True),h5py.HardLink):
                    continue
                ds = h[name]
                if not isinstance(ds,h5py.Dataset) or ds.is_virtual or ds.external or ds.dtype.kind not in "iuf":
                    continue
                cls = ds.attrs.get("MATLAB_class", "")
                if (cls.decode() if isinstance(cls,bytes) else cls) not in NUMERIC:
                    continue
                shape = ds.shape[::-1]
                if valid_shape(shape):
                    shapes[name]=shape
                    if name in wanted:
                        arrays[name]=ds[()].T
    else:
        buf.seek(0)
        desc = whosmat(buf)
        shapes = {n:shape for n,shape,t in desc if t in NUMERIC and valid_shape(shape)}
        allowed = {n for n,shape,t in desc if n in wanted and (n in shapes or n=="frame_id" and t=="cell")}
        allowed.update(n for n,shape,t in desc if n in ("channel_names","channel_units")
                       and t in ("cell","char") and np.prod(shape)<=2048)
        if any(n=="workbench_info" and t=="char" and np.prod(sh)<65536 for n,sh,t in desc):
            allowed.add("workbench_info")
        buf.seek(0)
        arrays = loadmat(buf,variable_names=list(allowed),uint16_codec="utf-8") if allowed else {}
        if "workbench_info" in arrays:
            meta = json.loads(str(arrays.pop("workbench_info").item()))
            if not isinstance(meta,dict):
                raise ValueError("Invalid Workbench metadata.")
        if not meta and "channel_names" in arrays and "channel_units" in arrays:
            def labels(name):
                result = []
                for item in arrays[name].flat:
                    value = np.asarray(item)
                    if value.size!=1 or value.dtype.kind not in "US":
                        return []
                    result.append(str(value.item()).strip())
                return result
            names, units = labels("channel_names"), labels("channel_units")
            if valid_names(names) and len(names)==len(units):
                meta = {"channels":names,"units":units}
    return shapes, arrays, meta


def valid_names(names):
    return any(names==raw or names==raw+[n+"_lp" for n in raw] for raw in (AXES, AXES[:3]))


def valid_shape(shape):
    return len(shape) in (1,2) and all(n>0 for n in shape) and int(np.prod(shape))<=8_000_000 and (min(shape)==1 or shape[-1]<=64 or len(shape)==1)


@router.post("/inspect")
async def inspect_file(request: Request):
    buf = await body(request)
    try:
        shapes, _, meta = await run_in_threadpool(read_file,buf)
        if not shapes:
            raise ValueError("No supported numeric vectors or sample-by-channel matrices found.")
        return {"variables":shapes,"channels":meta.get("channels",[]),"units":meta.get("units",[])}
    except Exception as exc:
        raise HTTPException(422, f"Cannot inspect MAT file. {exc}") from exc


def column(arrays, ref):
    name, idx = ref
    a = np.asarray(arrays[name])
    if a.dtype.kind not in "iuf" or type(idx) is not int or idx<0:
        raise ValueError(f"{name} must be real numeric data.")
    if a.ndim==1 or min(a.shape)==1:
        if idx!=0:
            raise ValueError("Invalid vector column.")
        a=a.reshape(-1)
    else:
        a=a[:,idx]
    if not np.all(np.isfinite(a)):
        raise ValueError(f"{name} contains missing or non-finite values.")
    return a


def integers(a,scale=1):
    if a.dtype.kind in "iu" and scale==1:
        if a.min()<0 or int(a.max())>2**63-1:
            raise ValueError("Clock or counter is outside the SQLite integer range.")
        return list(map(int,a))
    scaled = a.astype(np.longdouble)*scale
    rounded = np.rint(scaled)
    if np.any(np.abs(scaled-rounded)>1e-4) or rounded.min()<0 or int(rounded.max())>=2**63:
        raise ValueError("Timestamps and counters must be representable as whole microseconds or integers.")
    return list(map(int,rounded))


def import_take(buf,mapping):
    fields = mapping["channels"]
    names = [f["name"] for f in fields]
    if not valid_names(names):
        raise ValueError("Choose one variable or matrix column per IMU axis.")
    units=[f["unit"].strip() for f in fields]
    if not all(re.fullmatch(r"[\w°²³/.*^ -]{1,32}",u) for u in units):
        raise ValueError("Enter a unit for each channel.")
    refs=[f["ref"] for f in fields]
    if len(set(map(tuple,refs)))!=len(refs):
        raise ValueError("Each axis needs a distinct variable or column.")
    timestamp=mapping["time"]
    shapes,arrays,meta=read_file(buf,[r[0] for r in [*refs,timestamp]]+[*CLOCKS,*ROS])
    signals=[column(arrays,r) for r in refs]
    time=integers(column(arrays,timestamp),{"us":1,"ms":1000,"s":1000000}[mapping["timeUnit"]])
    n=len(time)
    if any(len(a)!=n for a in signals):
        raise ValueError("Channel and timestamp lengths differ.")
    def counter(name,default):
        return integers(column(arrays,[name,0])) if name in shapes else default
    seq=counter("seq",range(n))
    arrival=counter("host_arrival_us",[None]*n)
    gaps=counter("missing_before",[0]*n)
    source = meta.get("source","mat")
    clock=arrival if source in ("ros2","ble") else time
    if any(t is None for t in clock) or any(b<a for a,b in zip(clock,clock[1:])):
        raise ValueError("Replay timestamps must be nondecreasing.")
    cols=[seq,time,arrival,gaps,*signals]
    definitions=["seq INTEGER","device_time_us INTEGER","host_arrival_us INTEGER","missing_before INTEGER",
                 *(f'"{name} [{unit}]" REAL' for name,unit in zip(names,units))]
    if source=="ros2":
        for name in ROS:
            a=arrays.get(name)
            if name=="frame_id":
                values=[str(x.item()) if x.size else "" for x in a.flat]
            elif a is None:
                values=[None]*n
            else:
                values=[None if np.isnan(x) else x.item() for x in a.flat]
            definitions.append(name+(" TEXT" if name=="frame_id" else " REAL" if name in ("qx","qy","qz","qw") else " INTEGER"))
            cols.append(values)
    if any(len(a)!=n for a in cols):
        raise ValueError("Clock, counter or auxiliary variable length differs from the selected data.")
    meta.update(device_id=meta.get("device_id","MAT import"),source=source,profile="imu6" if "gx" in names else "accel3",
                channels=names,units=units)
    dest=folder()/"devices"
    dest.mkdir(parents=True,exist_ok=True)
    key=uuid4()
    tmp=dest/f"{key}.partial"
    try:
        with closing(sqlite3.connect(tmp)) as db, db:
            db.execute("CREATE TABLE device_info(data TEXT)")
            db.execute("INSERT INTO device_info VALUES(?)",(json.dumps(meta),))
            db.execute("CREATE TABLE samples("+",".join(definitions)+")")
            rows=zip(*cols)
            db.executemany("INSERT INTO samples VALUES("+",".join("?" for _ in cols)+")",
                           ([float(x) if isinstance(x,np.generic) else x for x in row] for row in rows))
        os.replace(tmp,dest/f"{key}.db")
    finally:
        tmp.unlink(missing_ok=True)
    return {"key":str(key),"samples":n}


@router.post("/import")
async def save_file(request: Request):
    buf=await body(request)
    try:
        return await run_in_threadpool(import_take,buf,json.loads(request.headers["x-imu-mapping"]))
    except (ValueError,KeyError,TypeError,IndexError,AttributeError,OverflowError,OSError) as exc:
        raise HTTPException(422,f"Cannot import recording. {exc}") from exc
