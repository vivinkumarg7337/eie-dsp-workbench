"""Virtual peripheral at the Bleak boundary. Run only in the isolated browser suite."""
import asyncio
import struct
import sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from acquisition.bluetooth import imu

SERVICE="ea540001-42b4-421d-9316-0300a2eb0100"
DATA="ea540002-42b4-421d-9316-0300a2eb0100"
ADDR="12:34:56:78:9A:BC"
char=SimpleNamespace(uuid=DATA,properties=["notify"])
service=SimpleNamespace(uuid=SERVICE,characteristics=[char],get_characteristic=lambda u:char if u==DATA else None)


class Services(list):
    def get_service(self,uuid):
        return service if uuid==SERVICE else None


class Scanner:
    @staticmethod
    async def discover(**options):
        return {ADDR:(SimpleNamespace(address=ADDR,name="fixture"),SimpleNamespace(local_name="EIE IMU",rssi=-41))}


class Client:
    sessions=0
    def __init__(self,addr,disconnected_callback=None,**kwargs):
        assert addr==ADDR
        self.disconnected=disconnected_callback
        self.services=Services([service])
    async def __aenter__(self):return self
    async def __aexit__(self,*args):pass
    async def start_notify(self,selected,callback):
        assert selected is char
        Client.sessions+=1
        i=Client.sessions-1
        seq=[10,13][i]
        packet=struct.pack("<II6h",seq,seq*10000,*[1000*(1+i+j) for j in range(6)])
        loop=asyncio.get_running_loop()
        loop.call_later(.08,callback,char,packet)
        if i==0:loop.call_later(.4,self.disconnected,self)

imu.BleakScanner=Scanner
imu.BleakClient=Client
import uvicorn
uvicorn.run("backend.server:app",port=int(sys.argv[1]),log_level="warning")
