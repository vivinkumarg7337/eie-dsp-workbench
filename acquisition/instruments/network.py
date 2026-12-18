"""Receive-only rtl_tcp I/Q and Modbus/TCP register acquisition."""
import asyncio
import struct
import time
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field, ConfigDict


class Calibration(BaseModel):
    model_config=ConfigDict(allow_inf_nan=False)
    gain:float=1
    offset:float=0
    unit:str=Field(default="counts",pattern=r"^[\w°²³/.*^% -]{1,24}$")


class Instrument(BaseModel):
    model_config=ConfigDict(extra="forbid")
    host:str=Field(min_length=1,max_length=253)
    port:int=Field(ge=1,le=65535)
    calibration:list[Calibration]=Field(min_length=1,max_length=8)
    rf_rate:int=Field(default=1024000,ge=225001,le=3200000)
    frequency:int=Field(default=100000000,ge=1,le=2**32-1)
    address:int=Field(default=0,ge=0,le=65535)
    slave:int=Field(default=1,ge=0,le=255)
    table:Literal["input","holding"]=Field(default="input",alias="register")
    signed:bool=False


class Receiver:
    def __init__(self,kind,config,rate):
        self.kind,self.cfg,self.rate=kind,config,rate
        self.writer=None
        n=len(config.calibration)
        if kind=="sdr":
            if n!=2 or not 1<=rate<=20000 or not (config.rf_rate/rate).is_integer():
                raise ValueError("SDR needs I and Q and an output rate dividing the RF sample rate (up to 20 kHz).")
            self.stride=int(config.rf_rate/rate)
            self.names=["I","Q"]
        else:
            if not 0<rate<=200 or config.address+n>65536:
                raise ValueError("DAQ needs a valid register range and an output rate up to 200 scans/s.")
            self.names=[f"ai{i}" for i in range(n)]

    async def open(self):
        self.reader,self.writer=await asyncio.wait_for(asyncio.open_connection(self.cfg.host,self.cfg.port),5)
        if self.kind=="sdr":
            header=await self.read_exact(12)
            if header[:4]!=b"RTL0":
                raise ValueError("Expected an rtl_tcp RTL0 header.")
            self.writer.write(struct.pack(">BIBI",2,self.cfg.rf_rate,1,self.cfg.frequency))
            await self.writer.drain()

    async def close(self):
        if self.writer:
            self.writer.close()
            try:
                await self.writer.wait_closed()
            except OSError:
                pass

    async def read_exact(self,n):
        try:
            return await asyncio.wait_for(self.reader.readexactly(n),5)
        except asyncio.IncompleteReadError as exc:
            raise ValueError("Instrument disconnected during a frame.") from exc

    async def iq(self):
        remaining=b""
        seq=0
        size=2*self.stride
        while True:
            chunk=await asyncio.wait_for(self.reader.read(65536),5)
            if not chunk:
                raise ValueError("SDR stream ended.")
            arrival=time.time_ns()//1000
            data=remaining+chunk
            count=len(data)//size
            remaining=data[count*size:]
            if count:
                raw=np.frombuffer(data,dtype=np.uint8,count=count*size).reshape(count,self.stride,2).mean(axis=1)
                # Timestamp the centre of each averaging window in the nominal RF clock.
                yield [(seq+i,((2*(seq+i)*self.stride+self.stride-1)*500000)//self.cfg.rf_rate,
                        arrival,0,scan) for i,scan in enumerate(raw)]
                seq+=count

    async def scans(self):
        cfg=self.cfg
        n=len(self.names)
        function=4 if cfg.table=="input" else 3
        period=1/self.rate
        origin=time.monotonic()
        seq=0
        last=-1
        while True:
            await asyncio.sleep(max(0,origin+seq*period-time.monotonic()))
            seq=max(seq,int((time.monotonic()-origin)/period))
            tid=seq%65536
            self.writer.write(struct.pack(">HHHBBHH",tid,0,6,cfg.slave,function,cfg.address,n))
            await self.writer.drain()
            header=struct.unpack(">HHHB",await self.read_exact(7))
            if header[:2]!=(tid,0) or header[3]!=cfg.slave or not 2<=header[2]<=254:
                raise ValueError("Invalid Modbus transaction header.")
            payload=await self.read_exact(header[2]-1)
            if payload[0]==function+128:
                raise ValueError(f"Modbus device exception {payload[1] if len(payload)>1 else 'unknown'}.")
            if len(payload)!=2+2*n or payload[:2]!=bytes([function,2*n]):
                raise ValueError("Invalid Modbus register response.")
            tick=round((time.monotonic()-origin)*1e6)
            raw=struct.unpack(">"+("h" if cfg.signed else "H")*n,payload[2:])
            yield [(seq,tick,time.time_ns()//1000,seq-last-1,raw)]
            last=seq
            seq+=1
