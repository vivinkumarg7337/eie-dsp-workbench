import struct
import time
from typing import Literal
import numpy as np
from pydantic import BaseModel, ConfigDict, Field, model_validator
from backend.pipeline.blocks import Block
from backend.engine_manager.runtime import live_chain
from py_dsp.signal_gen.expression import parse
from acquisition.simulated.source import Simulator
from py_dsp.transforms.spectrum import spectrum


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    fs: Literal[100, 200, 500, 1000, 2000, 4000, 8000] = 2000
    expression:str=Field("sin(2*pi*f*t)",max_length=200)
    mix_frequency:float=Field(50,gt=0)
    mix_gain:float=Field(0,ge=0,le=10)
    drift:float=Field(0,ge=-1,le=1)
    phase: float = Field(0,ge=-360,le=360)
    offset: float = Field(0,ge=-10,le=10)
    duty: float = Field(.5,gt=0,lt=1)
    wave: Literal["imu","sine","cosine","triangle","square","sawtooth","pwm","pulse","step","impulse","ramp","chirp","logchirp","multitone","am","fm","pm","white","pink","brown","expression","ecg","emg","eeg","impulsive"] = "imu"
    frequency: float = Field(6, gt=0)
    amplitude: float = Field(0.48, gt=0, le=10)
    noise: float = Field(0.12, ge=0, le=3)
    seed: int = Field(42, ge=0, le=2**32-1)
    family: Literal["butter","cheby1","cheby2","ellip","bessel"] = "butter"
    upper: float = Field(200,gt=0)
    ripple: float = Field(1,ge=.05,le=6)
    attenuation: float = Field(40,ge=12,le=100)
    filter: Literal["lowpass","highpass","bandpass","bandstop","notch","allpass","smooth","dcblock"] = "lowpass"
    cutoff: float = Field(24, gt=0)
    q: float = Field(15, ge=0.1, le=100)
    order: int = Field(4, ge=1, le=8)
    bypass: bool = False
    block_size:int=Field(32,ge=8,le=512)
    display_hz:Literal[20,30,60]=30
    window: Literal["hann","hamming","blackman","boxcar"] = "hann"
    compare_fft: bool = False
    fft: Literal[512, 1024, 2048, 4096] = 1024

    engine: Literal["python","cpp"] = "python"
    port_number: int = Field(9876,ge=1024,le=65535)
    channel: int = Field(0,ge=0,le=31)
    source: Literal["simulator", "esp32", "stm32", "serial","udp","tcp"] = "simulator"
    port: str = Field("", max_length=256)
    baud: Literal[115200, 230400, 250000, 460800, 921600] = 460800
    blocks: list[Block] = Field(default_factory=lambda: [Block(kind="filter")], max_length=12)

    @model_validator(mode="after")
    def check_nyquist(self):
        if max(self.frequency, self.cutoff) >= self.fs / 2:
            raise ValueError("Source and filter frequencies must be below Nyquist.")
        if self.filter in ("bandpass","bandstop") and not self.cutoff<self.upper<self.fs/2:
            raise ValueError("Upper edge must be above the lower edge and below Nyquist.")
        if self.wave=="expression":
            parse(self.expression)
        if self.mix_gain and self.mix_frequency>=self.fs/2:
            raise ValueError("Mixer frequency must be below Nyquist.")
        if self.wave=="multitone" and 3*self.frequency>=self.fs/2:
            raise ValueError("Third tone must be below Nyquist.")
        if sum(b.kind == "filter" for b in self.blocks) > 1:
            raise ValueError("The inspector controls one filter block per pipeline.")
        if self.source in ("esp32","stm32","serial") and not self.port:
            raise ValueError("Select a serial port.")
        return self


class Stream:
    def __init__(self, config):
        self.config = config
        self.source = Simulator(config)
        self.chain = live_chain(config, config.engine)
        self.clear_window()

    def clear_window(self):
        self.raw = np.empty(0)
        self.filtered = np.empty(0)
        self.chain.reset()

    def feed(self, raw):
        output = self.chain.process(raw)
        if not np.isfinite(output).all() or np.max(abs(output)) > np.finfo(np.float32).max:
            raise ValueError("Pipeline output exceeds display range.")
        self.raw = np.concatenate((self.raw, raw))[-self.config.fft:]
        self.filtered = np.concatenate((self.filtered, output))[-self.config.fft:]
        return output

    def packet(self, end_time, start):
        db = spectrum(self.raw,self.config.window)
        fields = [self.raw, self.filtered, db]
        if self.config.compare_fft:
            fields.append(spectrum(self.filtered, self.config.window))
        payload = np.concatenate(fields).astype("<f4").tobytes()
        return struct.pack("<dIIf", end_time, len(self.raw), len(db),
                           (time.perf_counter()-start)*1000) + payload

    def frame(self, count):
        start = time.perf_counter()
        self.feed(self.source.read(count))
        return self.packet(self.source.index/self.config.fs, start)
