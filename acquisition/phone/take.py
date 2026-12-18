"""A six-axis take readable by the existing Devices library."""
import json
import math
import sqlite3
import time
from uuid import uuid4

from backend.api.xyz import folder, profiles


class MotionTake:
    def __init__(self):
        self.key = str(uuid4())
        directory = folder() / "devices"
        directory.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(directory / (self.key + ".db"))
        channels = profiles["imu6"]
        units = ["m/s²"] * 3 + ["rad/s"] * 3
        metadata = dict(device_id="phone-imu", source="phone", profile="imu6", channels=channels,
                        units=units, filter_hz=None, sample_rate=None)
        fields = ", ".join(f'"{c} [{u}]" REAL' for c, u in zip(channels, units))
        with self.db:
            self.db.execute("CREATE TABLE device_info(data TEXT)")
            self.db.execute("INSERT INTO device_info VALUES(?)", (json.dumps(metadata),))
            self.db.execute("CREATE TABLE samples(seq INTEGER, device_time_us INTEGER, host_arrival_us INTEGER, missing_before INTEGER, "+fields+")")
        self.seq = -1
        self.tick = -1
        self.count = 0

    def append(self, sample):
        if not isinstance(sample,list) or len(sample)!=8:
            return False
        seq,tick,*axes = sample
        if (type(seq) is not int or type(tick) is not int or not self.seq < seq < 2**53
                or not self.tick < tick < 2**53 or not all(type(v) in (int,float) and math.isfinite(v) for v in axes)):
            return False
        missing = seq-self.seq-1 if self.seq>=0 else 0
        self.db.execute("INSERT INTO samples VALUES(?,?,?,?,?,?,?,?,?,?)",
                        (seq,tick,time.time_ns()//1000,missing,*axes))
        self.seq,self.tick = seq,tick
        self.count += 1
        if self.count % 16 == 0:
            self.db.commit()
        return True

    def close(self):
        self.db.commit()
        self.db.close()
