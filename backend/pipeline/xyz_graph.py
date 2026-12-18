"""Ordered live graph. Inputs may fan out to any number of later nodes."""
import json
import math


class XYZGraph:
    def __init__(self, encoded, channels=("X","Y","Z")):
        nodes = json.loads(encoded)
        self.coefficients = {}
        self.steps = []
        self.state = {}
        names = list(channels)
        if not isinstance(nodes,list) or len(nodes)>12:
            raise ValueError("Use up to 12 branch nodes")
        for node in nodes:
            if not isinstance(node,dict):
                raise ValueError("Invalid branch node")
            op = node.get("op")
            if op not in ("sum","subtract","gain","smooth","abs","lowpass","highpass","notch"):
                raise ValueError("Unsupported branch operation")
            a, b = node.get("a"), node.get("b")
            if a not in names or (op in ("sum","subtract") and b not in names):
                raise ValueError("Connect inputs to an axis or preceding node")
            value = node.get("value",1)
            if type(value) not in (int,float) or not math.isfinite(value) or (op not in ("lowpass","highpass","notch") and abs(value)>1000):
                raise ValueError("Invalid branch parameter")
            if op=="smooth" and not 0<=value<=1:
                raise ValueError("Smoothing alpha must be between 0 and 1")
            if op in ("lowpass","highpass","notch"):
                fs = node.get("fs")
                if type(fs) not in (int,float) or not 1<=fs<=1000000 or not 0<value<fs/2:
                    raise ValueError("Filter frequency must be positive and below half the sample rate")
                angle = 2*math.pi*value/fs
                cosine = math.cos(angle)
                alpha = math.sin(angle)/(2*(10 if op=="notch" else 1/math.sqrt(2)))
                if op=="lowpass": b0,b1=(1-cosine)/2,1-cosine
                elif op=="highpass": b0,b1=(1+cosine)/2,-(1+cosine)
                else: b0,b1=1,-2*cosine
                self.coefficients[len(self.steps)] = tuple(v/(1+alpha) for v in (b0,b1,b0,-2*cosine,1-alpha))
            self.steps.append((op,names.index(a),names.index(b) if b in names else 0,value))
            names.append(f"B{len(self.steps)}")
        self.outputs = names[len(channels):]

    def process(self, axes, gap):
        if gap:
            self.state.clear()
        values = list(axes)
        for i,(op,a,b,k) in enumerate(self.steps):
            x = values[a]
            if i in self.coefficients:
                b0,b1,b2,a1,a2=self.coefficients[i]
                z1,z2=self.state.get(i,(0.,0.))
                y=b0*x+z1
                self.state[i]=(b1*x-a1*y+z2,b2*x-a2*y)
            elif op=="sum": y=x+values[b]
            elif op=="subtract": y=x-values[b]
            elif op=="gain": y=x*k
            elif op=="abs": y=abs(x)
            else:
                old=self.state.get(i,x)
                y=k*x+(1-k)*old
                self.state[i]=y
            if not math.isfinite(y):
                raise ValueError("Branch output exceeded numeric range")
            values.append(y)
        return values[len(axes):]
