"""BLE IMU notifications, scoped to a selected peripheral and characteristic."""
import asyncio
import math
import re
import struct
import time
from collections import deque
from contextlib import suppress
from uuid import UUID

from bleak import BleakClient, BleakScanner
from bleak.exc import BleakError

PACKET = struct.Struct("<II6h")


def address(value):
    if not isinstance(value,str) or not re.fullmatch(r"(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}",value):
        raise ValueError("Select a scanned Bluetooth device")
    return value.upper()


async def scan():
    found = await BleakScanner.discover(timeout=4,return_adv=True)
    return [dict(address=device.address,name=adv.local_name or device.name or device.address,rssi=adv.rssi)
            for device,adv in sorted(found.values(),key=lambda pair:-pair[1].rssi)]


async def characteristics(device):
    async with BleakClient(address(device),timeout=10) as client:
        return [dict(service=s.uuid,uuid=c.uuid,properties=c.properties) for s in client.services
                for c in s.characteristics if set(c.properties)&{"notify","indicate"}]


class Recorder:
    def __init__(self,config):
        self.settings=dict(address=address(config.get("address")),service=str(UUID(config.get("service",""))),
                           characteristic=str(UUID(config.get("characteristic",""))),decoder=config.get("decoder"))
        if self.settings["decoder"] not in ("imu20","csv"):
            raise ValueError("Unsupported notification format")
        self.queue=deque(maxlen=4096)
        self.invalid=self.dropped=self.connections=0
        self.state="Connecting"
        self.task=asyncio.create_task(self.listen())

    def notification(self,_,payload):
        try:
            if self.settings["decoder"]=="imu20":
                seq,tick,*axes=PACKET.unpack(payload)
                axes=[v/1000 for v in axes]
            else:
                a,b,*values=payload.strip().split(b",")
                seq,tick=int(a),int(b)
                axes=list(map(float,values))
                if len(axes)!=6 or not all(map(math.isfinite,axes)) or not (0<=seq<2**32 and 0<=tick<2**32):
                    raise ValueError()
        except (struct.error,ValueError,OverflowError):
            self.invalid+=1
            return
        if len(self.queue)==self.queue.maxlen:
            self.dropped+=1
        self.queue.append((seq,tick,axes,time.time_ns()//1000,self.connections))

    async def listen(self):
        while True:
            disconnected=asyncio.Event()
            try:
                async with BleakClient(self.settings["address"],disconnected_callback=lambda _:disconnected.set(),timeout=10) as client:
                    service=client.services.get_service(self.settings["service"])
                    char=service.get_characteristic(self.settings["characteristic"]) if service else None
                    if not char or not set(char.properties)&{"notify","indicate"}:
                        self.state="Selected notification characteristic unavailable"
                        return
                    self.connections+=1
                    await client.start_notify(char,self.notification)
                    self.state="Subscribed"
                    await disconnected.wait()
            except (BleakError,OSError,TimeoutError) as exc:
                self.state="Retrying: "+str(exc)[:100]
            else:
                self.state="Reconnecting"
            await asyncio.sleep(1)

    def drain(self):
        for _ in range(min(256,len(self.queue))):
            yield self.queue.popleft()

    def report(self):
        return dict(state=self.state,connections=self.connections,invalid=self.invalid,dropped=self.dropped)

    async def close(self):
        self.task.cancel()
        with suppress(asyncio.CancelledError):
            await self.task
