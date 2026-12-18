"""Persist every complete acquisition block independently of browser polling."""
import asyncio
import json
import math
import sqlite3
from collections import deque
from contextlib import closing, suppress
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import WebSocketDisconnect

from acquisition.instruments.network import Instrument, Receiver
from backend.pipeline.xyz_graph import XYZGraph


async def capture(ws,kind,rate,device_id,filtered,cutoff,session):
    from backend.api.xyz import folder
    from backend.api.device_sessions import attach,finished
    receiver=task=None
    attached=False
    reason="Stopped"
    key=uuid4()
    try:
        origin=ws.headers.get("origin")
        if origin and urlsplit(origin).netloc!=ws.headers.get("host"):
            raise ValueError("Open acquisition in the local Devices workspace.")
        if not device_id.strip() or len(device_id)>80:
            raise ValueError("Enter a device ID up to 80 characters.")
        cfg=Instrument.model_validate(await ws.receive_json())
        receiver=Receiver(kind,cfg,rate)
        names=receiver.names
        nodes=[dict(op="lowpass",a=name,value=cutoff,fs=rate) for name in names] if filtered else []
        pipeline=XYZGraph(json.dumps(nodes),names)
        await receiver.open()
        labels=names+[n+"_raw" for n in names]+([n+"_lp" for n in names] if filtered else [])
        units=[c.unit for c in cfg.calibration]
        units=units+["counts"]*len(names)+(units if filtered else [])
        settings=cfg.model_dump(by_alias=True,include={"host","port","calibration"}|({"rf_rate","frequency"} if kind=="sdr" else {"address","slave","table","signed"}))
        clock="Nominal RF sample clock · boxcar centre" if kind=="sdr" else "Host monotonic · scan response completion"
        meta=dict(device_id=device_id,profile=kind,source=kind,channels=labels,units=units,
                  sample_rate=rate,filter_hz=cutoff if filtered else None,instrument=settings,timing=clock)
        dest=folder()/"devices"
        dest.mkdir(parents=True,exist_ok=True)
        with closing(sqlite3.connect(dest/f"{key}.db")) as db:
            fields=", ".join(f'"{k} [{u}]" REAL' for k,u in zip(labels,units))
            with db:
                db.execute("CREATE TABLE samples(seq INTEGER,device_time_us INTEGER,host_arrival_us INTEGER,missing_before INTEGER,"+fields+")")
                db.execute("CREATE TABLE device_info(data TEXT)")
                db.execute("INSERT INTO device_info VALUES(?)",(json.dumps(meta),))
                db.execute("CREATE TABLE pipeline(definition TEXT)")
                db.execute("INSERT INTO pipeline VALUES(?)",(json.dumps(nodes),))
            if session:
                attach(session,device_id,key)
                attached=True
            pending=deque(maxlen=512)
            total=missed=0
            async def write():
                nonlocal total,missed
                blocks=receiver.iq() if kind=="sdr" else receiver.scans()
                async for block in blocks:
                    rows=[]
                    for seq,tick,arrival,gap,raw in block:
                        values=[float(x)*c.gain+c.offset for x,c in zip(raw,cfg.calibration)]
                        if not all(map(math.isfinite,values)):
                            raise ValueError("Calibration produced a non-finite value.")
                        rows.append((seq,tick,arrival,gap,*values,*map(float,raw),*pipeline.process(values,bool(gap))))
                    with db:
                        db.executemany("INSERT INTO samples VALUES("+",".join("?" for _ in rows[0])+")",rows)
                    pending.extend(rows)
                    total+=len(rows)
                    missed+=sum(r[3] for r in rows)
            task=asyncio.create_task(write())
            try:
                await ws.send_json({"key":str(key)})
                while await ws.receive_text()!="stop":
                    await ws.send_json({"rows":list(pending),"instrument_samples":total,"instrument_missed":missed})
                    pending.clear()
                    if task.done():
                        task.result()
            finally:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
        await ws.close()
    except WebSocketDisconnect:
        pass
    except (ValueError,OSError,TimeoutError) as exc:
        reason=str(exc) or "Instrument timed out."
        with suppress(RuntimeError,WebSocketDisconnect):
            await ws.close(code=1008,reason=reason.encode()[:120].decode(errors="ignore"))
    finally:
        if receiver:
            await receiver.close()
        if attached:
            finished(session,key,reason)
