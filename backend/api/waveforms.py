import csv
import io
from typing import Literal
import numpy as np
from scipy.io import wavfile
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ConfigDict

from acquisition.simulated.source import Simulator
from backend.pipeline.stream import Settings
from py_dsp.filters.adaptive_stream import AdaptiveBank

router=APIRouter()
MAX_BYTES=8*1024*1024


class Channel(BaseModel):
    model_config=ConfigDict(allow_inf_nan=False)
    wave: Literal["sine","cosine","square","triangle","sawtooth","chirp","white","pink","brown"]="sine"
    frequency:float=Field(default=10,gt=0)
    amplitude:float=Field(default=1,ge=0,le=100)
    phase:float=Field(default=0,ge=-360,le=360)


class Setup(BaseModel):
    source: Literal["generated","file"]="generated"
    channels:list[Channel]=Field(default_factory=lambda:[Channel()],min_length=1,max_length=16)
    rate:int=Field(default=1000,ge=1,le=192000)
    seed:int=Field(default=42,ge=0,le=2**32-1)
    interference:float=Field(default=.35,ge=0,le=2)
    block:int=Field(default=128,ge=1,le=2048)
    method:Literal["Bypass","LMS","NLMS","RLS"]="NLMS"
    taps:int=Field(default=4,ge=1,le=32)
    step:float=Field(default=.12,gt=0,lt=2)
    forgetting:float=Field(default=.995,ge=.9,le=1)
    reference_file:bool=False


def read_wave(data, csv_rate):
    if not 0<len(data)<=MAX_BYTES:
        raise ValueError("Choose a non-empty WAV or CSV up to 8 MiB.")
    if data[:4] in (b"RIFF",b"RIFX",b"RF64"):
        rate,x=wavfile.read(io.BytesIO(data))
        if x.ndim==1:
            x=x[:,None]
        if x.dtype.kind in "iu":
            scale=2.**(x.dtype.itemsize*8-1)
            x=(x.astype(float)-(scale if x.dtype.kind=="u" else 0))/scale
        names=[f"Ch {i+1}" for i in range(x.shape[1])]
    else:
        reader=csv.reader(io.StringIO(data.decode("utf-8-sig")),strict=True)
        names=[s.strip() for s in next(reader,[])]
        if not 1<=len(names)<=16 or not all(names) or len(set(names))!=len(names):
            raise ValueError("CSV needs a unique heading for each of 1–16 sample columns.")
        def samples():
            for row in reader:
                if not row:
                    continue
                if len(row)!=len(names):
                    raise ValueError("CSV row width differs from the header.")
                yield from map(float,row)
        x=np.fromiter(samples(),dtype=float).reshape(-1,len(names))
        rate=csv_rate
    if x.ndim!=2 or not len(x) or not 1<=x.shape[1]<=16 or not 1<=rate<=192000 or not np.isfinite(x).all():
        raise ValueError("Expected finite samples in 1–16 channels and a rate up to 192 kHz.")
    return rate,names,x.astype(float,copy=False)


class WaveStream:
    def __init__(self, config, primary=None, reference=None):
        self.config=config
        self.index=0
        self.data=self.reference=None
        if config.source=="generated":
            self.rate=config.rate
            self.names=[f"Ch {i+1}" for i in range(len(config.channels))]
            self.generators=[]
            for i,ch in enumerate(config.channels):
                if ch.frequency>=config.rate/2 and ch.wave not in ("white","pink","brown"):
                    raise ValueError("Each tone frequency must be below Nyquist.")
                # Simulator accepts an arbitrary rate here; the single-channel UI has fixed rate presets.
                settings=Settings().model_copy(update=dict(**ch.model_dump(),fs=config.rate,seed=config.seed+i,noise=0))
                self.generators.append(Simulator(settings))
            self.rng=np.random.default_rng(config.seed)
        else:
            self.rate,self.names,self.data=read_wave(primary,config.rate)
            if reference is not None:
                rate,_,self.reference=read_wave(reference,config.rate)
                if rate!=self.rate or len(self.reference)!=len(self.data) or self.reference.shape[1] not in (1,len(self.names)):
                    raise ValueError("Reference must match sample rate and length, with one or matching channels.")
        self.bank=AdaptiveBank(len(self.names),config.taps,config.method,config.step,config.forgetting)

    def read(self,n):
        start=self.index
        if self.data is None:
            clean=np.column_stack([g.read(n) for g in self.generators])
            ref=self.rng.standard_normal(clean.shape)
            primary=clean+self.config.interference*ref
        else:
            primary=self.data[start:start+n]
            if not len(primary):
                return None
            if self.reference is None:
                ref=np.empty_like(primary)
                ref[0]=self.data[start-1] if start else 0
                ref[1:]=primary[:-1]
            else:
                ref=np.broadcast_to(self.reference[start:start+n],primary.shape)
        output=self.bank.process(primary,ref)
        self.index+=len(primary)
        return np.stack((primary,ref,output),axis=2).astype("<f8",copy=False)


@router.websocket("/api/waveforms/stream")
async def stream(ws:WebSocket):
    await ws.accept()
    try:
        config=Setup.model_validate(await ws.receive_json())
        primary=await ws.receive_bytes() if config.source=="file" else None
        reference=await ws.receive_bytes() if config.source=="file" and config.reference_file else None
        from starlette.concurrency import run_in_threadpool
        source=await run_in_threadpool(WaveStream,config,primary,reference)
        await ws.send_json(dict(rate=source.rate,names=source.names,total=None if source.data is None else len(source.data)))
        while await ws.receive_text()=="next":
            block=await run_in_threadpool(source.read,config.block)
            if block is None:
                await ws.send_json({"done":True})
                break
            await ws.send_bytes(block.tobytes())
        await ws.close()
    except WebSocketDisconnect:
        pass
    except (ValueError,EOFError,csv.Error,TypeError) as exc:
        await ws.send_json({"error":str(exc)[:400]})
        await ws.close(code=1008)
