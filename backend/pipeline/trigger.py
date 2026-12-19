from collections import deque
from typing import Literal

from pydantic import BaseModel, Field


class TriggerSpec(BaseModel):
    edge: Literal["rising", "falling"]
    level: float = Field(allow_inf_nan=False)
    pre: int = Field(ge=0, le=4096)
    post: int = Field(ge=0, le=4096)


class SingleShot:
    def __init__(self, spec, value_index=2, gap_index=4):
        self.value_index = value_index
        self.gap_index = gap_index
        self.spec = spec
        self.history = deque(maxlen=spec.pre)
        self.previous = None
        self.capture = None

    def feed(self, rows):
        s = self.spec
        for row in rows:
            if row[self.gap_index]:
                self.history.clear()
                self.previous = None
                self.capture = None
            value = row[self.value_index]
            if self.capture is not None:
                self.capture.append(row)
            elif self.previous is not None and len(self.history) == s.pre:
                crossed = (self.previous < s.level <= value if s.edge == "rising"
                           else self.previous > s.level >= value)
                if crossed:
                    self.capture = [*self.history, row]
            self.previous = value
            self.history.append(row)
            if self.capture is not None and len(self.capture) == s.pre + 1 + s.post:
                return self.capture
        return None
