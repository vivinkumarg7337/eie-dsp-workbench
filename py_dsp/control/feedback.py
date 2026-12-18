import numpy as np
from scipy import signal
from pydantic import Field
from py_dsp.analysis.lab import Parameters, metric, plot, result, trace


class Control(Parameters):
    wn: float = Field(3,ge=.3,le=10,title="Natural frequency (rad/s)")
    damping: float = Field(.35,ge=.05,le=2,title="Damping ratio")
    kp: float = Field(2,ge=.01,le=12,title="Proportional gain")
    ki: float = Field(.8,ge=0,le=5,title="Integral gain")
    kd: float = Field(.2,ge=0,le=2,title="Derivative gain")


def run(c):
    plant = [1,2*c.damping*c.wn,c.wn**2]
    den = np.polymul(plant,[1,0]) if c.ki else plant
    num = np.trim_zeros(np.array([c.kd,c.kp,c.ki] if c.ki else [c.kd,c.kp])*c.wn**2,"f")
    closed = np.polyadd(den,num)
    poles = np.roots(closed)
    rightmost = float(max(poles.real))
    stability = "Stable" if rightmost < -1e-8 else "Unstable" if rightmost > 1e-8 else "Marginal"
    system = signal.TransferFunction(num,closed)
    t,y = signal.step(system,T=np.linspace(0,15,901))
    w = np.geomspace(.03,100,550)
    _,h = signal.freqs(num,den,w)
    gains = np.geomspace(.01,30,150)
    locus = np.asarray([np.roots(np.polyadd(den,g*num)) for g in gains])
    ss = system.to_ss()
    model = lambda a:np.array2string(a,precision=4,suppress_small=True)
    return result("Unity negative feedback. Plant G(s) = ωn² / (s² + 2ζωn s + ωn²). Frequency plots show the open loop; step response and state space show the closed loop.",
                  [metric("Stability",stability),metric("Rightmost pole",rightmost,"1/s"),metric("DC step limit",float(num[-1]/closed[-1]) if stability=="Stable" else "Undefined"),metric("Model order",len(poles))],
                  [plot("Unit step response","Time (s)","Output",trace("Closed loop",t,y),trace("Setpoint",t,np.ones_like(t))),
                   plot("Loop gain","Angular frequency (rad/s)","Magnitude (dB)",trace("Open loop",w,20*np.log10(abs(h))),log=True),
                   plot("Loop phase","Angular frequency (rad/s)","Phase (°)",trace("Open loop",w,np.rad2deg(np.unwrap(np.angle(h)))),log=True),
                   plot("Nyquist response","Real","Imaginary",trace("Positive ω",h.real,h.imag),trace("Negative ω",h.real,-h.imag)),
                   plot("Root locus","Real (1/s)","Imaginary (1/s)",trace("Gain × 0.01–30",locus.real.flatten(),locus.imag.flatten(),"dots"),trace("Applied poles",poles.real,poles.imag,"dots"))],
                  model="Closed-loop continuous state space\n"+'\n'.join(f"{k} = {model(getattr(ss,k))}" for k in "ABCD"))
