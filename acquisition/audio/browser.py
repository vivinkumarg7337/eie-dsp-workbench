import struct
import numpy as np


class BrowserMicrophone:
    def __init__(self,fs):
        self.fs=fs
        self.expected=None
        self.received=self.missing=self.invalid=0
        self.backlog=[]

    def push(self,packet):
        if not 12<=len(packet)<=16392 or (len(packet)-8)%4:
            raise ValueError("Invalid microphone block length")
        start=struct.unpack_from("<Q",packet)[0]
        x=np.frombuffer(packet,dtype="<f4",offset=8)
        if not np.isfinite(x).all() or max(abs(x))>16 or start+len(x)>2**53:
            raise ValueError("Invalid microphone samples or clock")
        gap=start-self.expected if self.expected is not None else 0
        if gap<0:
            raise ValueError("Microphone clock moved backwards")
        if len(self.backlog)+len(x)>self.fs:
            self.invalid+=len(x)
            return
        self.expected=start+len(x)
        self.missing+=gap
        self.received+=len(x)
        self.backlog.extend((start+i,(start+i)/self.fs,float(v),gap if i==0 else 0) for i,v in enumerate(x))

    def read(self):
        rows,self.backlog=self.backlog,[]
        return rows

    def close(self):
        self.backlog.clear()
