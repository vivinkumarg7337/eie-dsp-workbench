"""Synchronized XYZ capture. Each committed row is one complete sensor packet."""
from typing import Literal
import asyncio
import time
import json
import csv
import io
import math
import os
import socket
import sqlite3
from tempfile import TemporaryDirectory
from pathlib import Path
from contextlib import closing, ExitStack
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
from backend.pipeline.shot_analysis import imu_analysis, imu_pair_spectrum
from backend.pipeline.trigger import SingleShot, TriggerSpec
from backend.pipeline.xyz_graph import XYZGraph
from acquisition.serial.device import SerialSource
from backend.recorder.library import directory

router = APIRouter(prefix="/api/xyz")
columns = ("seq", "time_us", "x", "y", "z", "missing_before")


def folder():
    return directory() / "xyz"


@router.get("")
def takes():
    return [p.stem for p in sorted(folder().glob("*.db"), key=lambda p: p.stat().st_mtime, reverse=True)]


profiles = {"accel3": ("ax","ay","az"), "imu6": ("ax","ay","az","gx","gy","gz")}

@router.get("/devices")
def device_library():
    return [p.stem for p in sorted((folder()/"devices").glob("*.db"),key=lambda p:p.stat().st_mtime,reverse=True)]

@router.get("/ble-scan")
async def ble_scan():
    try:
        from acquisition.bluetooth.imu import scan
        return await scan()
    except Exception as exc:
        raise HTTPException(503,"BLE scan failed: "+str(exc)[:160]) from exc


@router.get("/ble-characteristics")
async def ble_characteristics(address: str):
    try:
        from acquisition.bluetooth.imu import characteristics
        return await characteristics(address)
    except Exception as exc:
        raise HTTPException(503,"Characteristic discovery failed: "+str(exc)[:160]) from exc


@router.get("/ros-topics")
def ros_topics():
    try:
        from acquisition.ros2.imu import discover
        return discover()
    except (ImportError, RuntimeError, OSError) as exc:
        raise HTTPException(503,"ROS 2 unavailable. Source the ROS environment and restart the workbench.") from exc

@router.get("/devices/{key}/metadata")
def metadata(key: UUID):
    with closing(database(key)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='device_info'").fetchone():
            raise HTTPException(404,"Legacy XYZ recording")
        return json.loads(db.execute("SELECT data FROM device_info").fetchone()[0])

ImuAxis = Literal["ax","ay","az","gx","gy","gz"]


def shot_channels(key, axes):
    info = metadata(key)
    trigger = info.get("trigger")
    if not trigger or info.get("profile") != "imu6":
        raise HTTPException(404, "A triggered six-axis IMU recording is required")
    with closing(database(key)) as db:
        schema = db.execute("PRAGMA table_info(samples)").fetchall()
        columns = [schema[4+info["channels"].index(axis)][1] for axis in axes]
        fields = ", ".join('"'+name.replace('"','""')+'"' for name in columns)
        rows = db.execute(f"SELECT device_time_us, {fields} FROM samples ORDER BY rowid").fetchall()
    return trigger, tuple(zip(*rows))


@router.get("/devices/{key}/shot-analysis")
def device_shot_analysis(key: UUID, axis: ImuAxis,
                         fundamental: float | None = Query(None, gt=0, allow_inf_nan=False)):
    trigger, (times, values) = shot_channels(key, [axis])
    return imu_analysis(times, values, trigger["pre"], fundamental)


@router.get("/devices/{key}/model-input")
def device_model_input(key: UUID, reference: ImuAxis, response: ImuAxis):
    if reference == response:
        raise HTTPException(422, "Select two different axes.")
    _, (times, x, y) = shot_channels(key, [reference, response])
    return list(zip(times, x, y))


@router.get("/devices/{key}/shot-pair")
def device_shot_pair(key: UUID, reference: ImuAxis, response: ImuAxis, window: int = 0):
    if reference == response:
        raise HTTPException(422, "Select two different axes.")
    if window not in (0,8,16,32,64,128,256,512,1024):
        raise HTTPException(422, "Unsupported Welch window.")
    _, (times, x, y) = shot_channels(key, [reference, response])
    return imu_pair_spectrum(times, x, y, window)


def database(key):
    path = folder() / f"{key}.db"
    if not path.exists():
        path = folder()/"devices"/f"{key}.db"
    if not path.exists():
        raise HTTPException(404, "Unknown XYZ take")
    return sqlite3.connect(path)


@router.get("/{key}/rows")
def replay(key: UUID, offset: int = 0):
    with closing(database(key)) as db:
        return db.execute("SELECT * FROM samples WHERE rowid > ? ORDER BY rowid LIMIT 1024", (max(0,offset),)).fetchall()


@router.get("/{key}/csv")
def export(key: UUID):
    with closing(database(key)):
        pass
    def lines():
        with closing(database(key)) as db:
            for row in iter_rows(db):
                buf = io.StringIO()
                csv.writer(buf).writerow(row)
                yield buf.getvalue()
    return StreamingResponse(lines(), media_type="text/csv", headers={"Content-Disposition":f'attachment; filename="xyz-{key}.csv"'})


def iter_rows(db):
    yield [field[1] for field in db.execute("PRAGMA table_info(samples)")]
    yield from db.execute("SELECT * FROM samples ORDER BY rowid")


@router.websocket("/devices/capture")
@router.websocket("/capture")
async def capture(ws: WebSocket, source: str = "sim", port: int = 9100, device: str = "", baud: int = 115200, graph: str = "[]", profile: str = "imu6", device_id: str = "imu-1", cutoff: float = 5, rate: float = 100, filtered: bool = True, session: UUID | None = None, trigger_axis: str | None = None, edge: str = "rising", level: float = 0, pre: int = 10, post: int = 89):
    await ws.accept()
    if source in ("sdr","daq") and ws.url.path.endswith("/devices/capture"):
        if trigger_axis is not None:
            return await ws.close(1008,"Trigger requires a six-axis IMU")
        from backend.api.instrument_capture import capture as instrument_capture
        return await instrument_capture(ws,source,rate,device_id,filtered,cutoff,session)
    ble = None
    attached = False
    end_reason = "Stopped"
    ble_generation = 0
    ros = None
    subscriber = None
    uart = None
    pending = b""
    discard = False
    sock = None
    try:
        named = ws.url.path.endswith("/devices/capture")
        channels = profiles.get(profile) if named else ("X","Y","Z")
        if not channels or not 1<=rate<=100000 or not device_id.strip() or len(device_id)>80:
            raise ValueError("Invalid profile or device ID")
        shot = None
        if trigger_axis is not None:
            if not named or profile != "imu6" or trigger_axis not in channels or session:
                raise ValueError("Trigger requires a single six-axis IMU device")
            spec = TriggerSpec(edge=edge, level=level, pre=pre, post=post)
            shot = SingleShot(spec, value_index=4 + channels.index(trigger_axis), gap_index=3)
        if named:
            graph = json.dumps([dict(op="lowpass",a=name,value=cutoff,fs=rate) for name in channels] if filtered else [])
        pipeline = XYZGraph(graph,channels)
        if source not in ("sim","udp","esp32","stm32","serial","mqtt","ros2","ble") or not 1024 <= port <= 65535:
            raise ValueError("Invalid capture settings")
        if source=="ble":
            from urllib.parse import urlsplit
            origin=ws.headers.get("origin")
            if not named or profile!="imu6" or (origin and urlsplit(origin).netloc!=ws.headers.get("host")):
                raise ValueError("BLE requires the six-axis Devices profile")
            from acquisition.bluetooth.imu import Recorder
            config=await ws.receive_json()
            if not isinstance(config,dict):
                raise ValueError("Invalid BLE settings")
            ble=Recorder(config)
        if source=="ros2":
            from urllib.parse import urlsplit
            origin=ws.headers.get("origin")
            if not named or profile!="imu6" or (origin and urlsplit(origin).netloc!=ws.headers.get("host")):
                raise ValueError("ROS IMU requires the six-axis Devices profile")
            try:
                from acquisition.ros2.imu import Recorder
            except ImportError as exc:
                raise ValueError("ROS 2 unavailable. Source the ROS environment first.") from exc
            config=await ws.receive_json()
            if not isinstance(config,dict):
                raise ValueError("Invalid ROS configuration")
            ros=Recorder(config)
        if source=="mqtt":
            from urllib.parse import urlsplit
            origin=ws.headers.get("origin")
            if not named or (origin and urlsplit(origin).netloc!=ws.headers.get("host")):
                raise ValueError("MQTT requires the local Devices workspace")
            from acquisition.mqtt.subscriber import Subscriber
            config=await ws.receive_json()
            if not isinstance(config,dict):
                raise ValueError("Invalid MQTT configuration")
            subscriber=Subscriber(config,channels)
        if source in ("esp32","stm32","serial"):
            if baud not in (9600,57600,115200,230400,460800,921600):
                raise ValueError("Unsupported baud rate")
            uart = SerialSource(device,baud)
        if source == "udp":
            sock = socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
            sock.bind((os.getenv("EIE_SENSOR_BIND","127.0.0.1"),port))
            sock.setblocking(False)
        destination = folder()/"devices" if named else folder()
        destination.mkdir(exist_ok=True,parents=True)
        key = uuid4()
        with ExitStack() as files:
            final_path = destination / f"{key}.db"
            # Only publish a triggered take once the entire window is committed.
            path = Path(files.enter_context(TemporaryDirectory(dir=destination))) / final_path.name if shot else final_path
            db = files.enter_context(closing(sqlite3.connect(path)))
            if named:
                labels=list(channels)+([name+"_lp" for name in channels] if filtered else [])
                units=["m/s²" if name.startswith("a") else "rad/s" for name in labels]
                info=dict(device_id=device_id,profile=profile,source=source,channels=labels,units=units,filter_hz=cutoff if filtered else None,sample_rate=rate)
                if ble:
                    info["ble"]=ble.settings
                if ros:
                    info["ros2"]=ros.settings
                if subscriber:
                    info["mqtt"]=subscriber.settings
                db.execute("CREATE TABLE device_info(data TEXT)")
                db.execute("INSERT INTO device_info VALUES(?)",(json.dumps(info),))
                fields=", ".join(f'"{name} [{unit}]" REAL' for name,unit in zip(labels,units))
                if ros:
                    fields+=", ros_stamp_sec INTEGER,ros_stamp_nanosec INTEGER,frame_id TEXT,qx REAL,qy REAL,qz REAL,qw REAL,clock_sec INTEGER,clock_nanosec INTEGER"
                db.execute("CREATE TABLE samples(seq INTEGER,device_time_us INTEGER,host_arrival_us INTEGER,missing_before INTEGER,"+fields+")")
            else:
                db.execute("CREATE TABLE samples(seq INTEGER,time_us INTEGER,x REAL,y REAL,z REAL,missing_before INTEGER)")
            for name in ([] if named else pipeline.outputs):
                db.execute(f"ALTER TABLE samples ADD COLUMN {name} REAL")
            db.execute("CREATE TABLE pipeline(definition TEXT)")
            with db:
                db.execute("INSERT INTO pipeline VALUES(?)",(graph,))
            insert = "INSERT INTO samples VALUES("+",".join("?" for _ in range((4+len(channels) if named else 6)+len(pipeline.outputs)+(9 if ros else 0)))+")"
            if session and named:
                from backend.api.device_sessions import attach
                attach(session,device_id,key)
                attached = True
            await ws.send_json({"armed":True} if shot else {"key":str(key)})
            previous = peer = None
            tick = seq = 0
            while True:
                command = await ws.receive_text()
                if command == "stop":
                    break
                rows = []
                boundaries = set()
                lines = []
                if uart:
                    data = uart.device.read(min(uart.device.in_waiting,65536))
                    lines = (pending + data).split(b"\n")
                    pending = lines.pop()
                    if discard and lines:
                        lines.pop(0)
                        discard = False
                    if len(pending)>2048:
                        pending = b""
                        discard = True
                if ble:
                    for seq,tick,axes,arrival,generation in ble.drain():
                        switched=generation!=ble_generation
                        step=(seq-previous[0])%2**32 if previous else 1
                        dt=(tick-previous[1])%2**32 if previous else 0
                        if previous and (step>=2**31 or dt>=2**31) and switched:
                            previous=None
                            step=1
                        if previous and (not 0<step<2**31 or not 0<dt<2**31):
                            continue
                        elapsed=previous[2]+dt if previous else tick
                        if switched:
                            boundaries.add(len(rows))
                        rows.append((seq,elapsed,arrival,step-1,*axes,*pipeline.process(axes,switched or step>1)))
                        previous=seq,tick,elapsed
                        ble_generation=generation
                if ros:
                    for seq,arrival,axes,extra in ros.drain():
                        ns=extra[0]*10**9+extra[1]
                        gap=seq-previous[0]-1 if previous else seq
                        reset=previous and (ns<=previous[1] or extra[2]!=previous[2] or (extra[-2] is not None and previous[3] is not None and extra[-2:]<previous[3]))
                        if reset:
                            boundaries.add(len(rows))
                        derived=pipeline.process(axes,gap or reset)
                        rows.append((seq,ns//1000,arrival,gap,*axes,*derived,*extra))
                        previous=(seq,ns,extra[2],extra[-2:] if extra[-2] is not None else None)
                for line in (() if ros or ble else subscriber.drain() if subscriber else lines if uart else range(64 if sock else 1)):
                    if sock:
                        try:
                            data,addr = sock.recvfrom(2048)
                        except BlockingIOError:
                            break
                        if peer is not None and addr != peer:
                            continue
                    if uart:
                        data = line
                        if len(data)>2048:
                            continue
                    if subscriber:
                        data,arrival=line
                    if sock or uart or subscriber:
                        try:
                            a,b,*values = data.strip().split(b",")
                            if len(values)!=len(channels):
                                continue
                            seq,tick = int(a),int(b)
                            axes = list(map(float,values))
                            if not all(map(math.isfinite,axes)) or not (0<=seq<2**32 and 0<=tick<2**32):
                                continue
                        except (ValueError,OverflowError):
                            continue
                        if sock:
                            peer = addr
                    else:
                        axes = [math.sin(seq*.08+i) for i in range(len(channels))]
                    step = (seq-previous[0])%2**32 if previous else 1
                    dt = (tick-previous[1])%2**32 if previous else 0
                    if previous and (not 0<step<2**31 or not 0<dt<2**31):
                        if subscriber and step==0:
                            subscriber.duplicates+=1
                        continue
                    elapsed = previous[2]+dt if previous else tick
                    derived=pipeline.process(axes,step-1)
                    if named:
                        rows.append((seq,elapsed,arrival if subscriber else time.time_ns()//1000,step-1,*axes,*derived))
                    else:
                        rows.append((seq,elapsed,*axes,step-1,*derived))
                    previous = seq,tick,elapsed
                    if not sock and not uart and not subscriber:
                        seq += 1
                        tick += round(1e6/rate) if named else 20000
                if shot:
                    for index, row in enumerate(rows):
                        if index in boundaries:
                            shot = SingleShot(spec, value_index=4 + channels.index(trigger_axis), gap_index=3)
                        captured = shot.feed((row,))
                        if captured is None:
                            continue
                        info["trigger"] = dict(**spec.model_dump(), axis=trigger_axis, sequence=captured[pre][0],
                                               device_time_us=captured[pre][1])
                        with db:
                            db.executemany(insert, captured)
                            db.execute("UPDATE device_info SET data=?", (json.dumps(info),))
                        db.close()
                        path.replace(final_path)
                        await ws.send_json({"complete":str(key),"rows":captured[-512:]})
                        await ws.close()
                        return
                    await ws.send_json({"rows":rows})
                    continue
                with db:
                    db.executemany(insert,rows)
                await ws.send_json({"rows":rows,**({"ble":ble.report()} if ble else {}),**({"ros":ros.report()} if ros else {}),**({"mqtt":subscriber.report()} if subscriber else {})})
        await ws.close()
    except WebSocketDisconnect:
        pass
    except (OSError,ValueError) as exc:
        end_reason="Disconnected · "+str(exc)[:100]
        await ws.close(1008,str(exc)[:100])
    finally:
        if attached:
            from backend.api.device_sessions import finished
            finished(session,key,end_reason)
        if ble:
            await ble.close()
        if ros:
            await asyncio.to_thread(ros.close)
        if subscriber:
            await asyncio.to_thread(subscriber.close)
        if uart:
            uart.close()
        if sock:
            sock.close()
