from typing import Literal
from pydantic import BaseModel, ConfigDict, Field
import numpy as np
from scipy.signal import sosfilt
from py_dsp.filters.design import design


class Block(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    kind: Literal["filter", "gain", "offset", "rectify"]
    value: float = Field(1, ge=-1000, le=1000)


class Chain:
    def __init__(self, config):
        self.config = config
        self.sos = design(config)
        self.reset()

    def reset(self):
        self.state = np.zeros((len(self.sos), 2))

    def process(self, samples):
        y = samples
        for block in self.config.blocks:
            if block.kind == "filter" and not self.config.bypass:
                y, self.state = sosfilt(self.sos, y, zi=self.state)
            elif block.kind == "gain":
                y = y * block.value
            elif block.kind == "offset":
                y = y + block.value
            elif block.kind == "rectify":
                y = abs(y)
        return y
