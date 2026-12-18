import numpy as np
from scipy import signal
from py_dsp.signal_gen.expression import parse


class Simulator:
    def __init__(self, config):
        self.config = config
        self.index = 0
        self.rng = np.random.default_rng(config.seed)
        self.wave_rng = np.random.default_rng(np.random.SeedSequence([config.seed,1]))
        self.color_state = np.zeros(3)
        self.walk = 0.
        self.formula=parse(config.expression) if config.wave=="expression" else None

    def read(self, count):
        c = self.config
        t = (self.index + np.arange(count)) / c.fs
        self.index += count
        phase = 2 * np.pi * c.frequency * t + np.deg2rad(c.phase)
        if c.wave == "imu":
            wave = np.sin(phase) + 0.6 * np.sin(2*np.pi*60*t) + 0.24 * np.sin(2*np.pi*120*t)
        elif c.wave == "square":
            wave = signal.square(phase)
        elif c.wave == "triangle":
            wave = signal.sawtooth(phase, width=0.5)
        elif c.wave=="expression":
            with np.errstate(all="ignore"):
                try:
                    wave=np.broadcast_to(self.formula(t,c.frequency),t.shape)
                except ArithmeticError as exc:
                    raise ValueError("Invalid numeric expression at this time") from exc
            if not np.isfinite(wave).all() or np.max(abs(wave))>1e12:
                raise ValueError("Expression exceeded the finite signal range")
        elif c.wave=="ecg":
            beat=(c.frequency*t)%1
            wave=sum(a*np.exp(-.5*((beat-pos)/width)**2) for a,pos,width in
                     ((.12,.16,.035),(-.15,.36,.015),(1.,.4,.013),(-.22,.44,.018),(.25,.7,.065)))
        elif c.wave=="emg":
            wave=self.wave_rng.normal(size=count)*np.maximum(0,np.sin(phase))**2
        elif c.wave=="eeg":
            wave=.65*np.sin(phase)+.22*np.cos(phase*1.8)+.13*np.sin(phase*.45)
        elif c.wave=="impulsive":
            draw=self.wave_rng.normal(size=count)
            wave=np.where(abs(draw)>2.5,draw,0.)
        elif c.wave=="cosine":
            wave=np.cos(phase)
        elif c.wave=="sawtooth":
            wave=signal.sawtooth(phase)
        elif c.wave=="pwm":
            wave=signal.square(phase,duty=c.duty)
        elif c.wave=="pulse":
            wave=(t<c.duty/c.frequency).astype(float)
        elif c.wave=="step":
            wave=(t>=.1).astype(float)
        elif c.wave=="impulse":
            wave=(t==0).astype(float)
        elif c.wave=="ramp":
            wave=np.minimum(t*c.frequency,1)
        elif c.wave in ("chirp","logchirp"):
            wave=signal.chirp(t%2,f0=c.frequency,t1=2,f1=min(4*c.frequency,.45*c.fs),
                              method="linear" if c.wave=="chirp" else "logarithmic",phi=c.phase)
        elif c.wave=="multitone":
            wave=(np.sin(phase)+.5*np.sin(2*phase)+.25*np.sin(3*phase))/1.75
        elif c.wave in ("am","fm","pm"):
            mod=2*np.pi*c.frequency*t/12
            wave=(1+.5*np.sin(mod))*np.sin(phase) if c.wave=="am" else np.sin(phase+(3*np.sin(mod) if c.wave=="pm" else -3*np.cos(mod)))
        elif c.wave in ("white","pink","brown"):
            wave=self.wave_rng.standard_normal(count)
            if c.wave=="pink":
                wave,self.color_state=signal.lfilter([.049922035,-.095993537,.050612699,-.004408786],[1,-2.494956002,2.017265875,-.5221894],wave,zi=self.color_state)
            elif c.wave=="brown":
                wave,self.walk=signal.lfilter([.05],[1,-.999],wave,zi=np.atleast_1d(self.walk))
        else:
            wave = np.sin(phase)
        return c.offset + c.drift*t + c.mix_gain*np.sin(2*np.pi*c.mix_frequency*t) + c.amplitude * wave + self.rng.normal(0, c.noise, count)
