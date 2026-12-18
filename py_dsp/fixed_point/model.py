"""Signed fractional samples, block-scaled coefficients, saturating DF-I SOS."""
import math
import numpy as np
from py_dsp.filters.design import design
from backend.pipeline.blocks import Chain


def rounded(value):
    return int(math.copysign(math.floor(abs(value)+.5),value))


def coefficient(value, bits):
    # Choose the most fractional precision that still holds the signed coefficient.
    shift=bits-1
    while abs(rounded(value*(1<<shift))) >= 1<<(bits-1):
        shift-=1
    return rounded(value*(1<<shift)),shift


def product(x, coeff):
    gain,shift=coeff
    p=x*gain
    if shift==0:
        return p
    mag=(abs(p)+(1<<(shift-1)))>>shift
    return -mag if p<0 else mag


class FixedChain:
    def __init__(self, settings, bits):
        self.bits=bits
        self.scale=1<<(bits-1)
        self.clips=0
        self.stages=[]
        self.sections=[]
        self.poles=[]
        self.max_coeff_error=0.
        for b in settings.blocks:
            if b.kind=="filter" and not settings.bypass:
                rows=design(settings).copy()
                # Redistribute cascade numerator gain to avoid rounding an entire
                # first section to zero in higher-order, narrow-band filters.
                peaks=np.max(abs(rows[:,:3]),axis=1)
                target=np.exp(np.log(peaks).mean())
                rows[:,:3]*=(target/peaks)[:,None]
                for row in rows:
                    values=[*row[:3],-row[4],-row[5]]
                    coeffs=[coefficient(v,bits) for v in values]
                    decoded=np.array([v/(1<<q) for v,q in coeffs])
                    self.poles.extend(abs(np.roots([1.,-decoded[3],-decoded[4]])))
                    self.max_coeff_error=max(self.max_coeff_error,float(np.max(abs(decoded-values))))
                    self.stages.append(("sos",len(self.sections)))
                    self.sections.append(coeffs)
            elif b.kind=="gain":
                self.stages.append(("gain",coefficient(b.value,bits)))
            elif b.kind=="offset":
                self.stages.append(("offset",rounded(b.value*self.scale)))
            elif b.kind=="rectify":
                self.stages.append(("rectify",None))
        self.state=[[0]*4 for _ in self.sections]

    def clip(self,x):
        y=min(self.scale-1,max(-self.scale,x))
        self.clips+=x!=y
        return y

    def process(self,x):
        for kind,param in self.stages:
            if kind=="sos":
                state=self.state[param]
                y=self.clip(sum(product(v,c) for v,c in zip([x,*state],self.sections[param])))
                self.state[param]=[x,state[0],y,state[2]]
                x=y
            elif kind=="gain":
                x=self.clip(product(x,param))
            elif kind=="offset":
                x=self.clip(x+param)
            else:
                x=self.clip(abs(x))
        return x


def compare(settings,bits,samples):
    x=np.asarray(samples,dtype=float)
    fixed=FixedChain(settings,bits)
    quantized=[min(fixed.scale-1,max(-fixed.scale,rounded(v*fixed.scale))) for v in x]
    input_clips=sum(not -fixed.scale<=rounded(v*fixed.scale)<fixed.scale for v in x)
    y=np.array([fixed.process(v) for v in quantized])/fixed.scale
    ref=Chain(settings).process(x)
    err=y-ref
    return dict(floating=ref.tolist(),fixed=y.tolist(),rms_error=float(np.sqrt(np.mean(err**2))),
                peak_error=float(np.max(abs(err))),input_clips=input_clips,stage_clips=fixed.clips,
                pole_radius=max(fixed.poles,default=None),coefficient_error=fixed.max_coeff_error,
                state_bytes=len(fixed.sections)*4*(bits//8),samples=len(x))
