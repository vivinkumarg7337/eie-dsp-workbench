"""Single-channel UART protocol: uint32 sequence, uint32 micros, scalar LF."""
import math
import json
import os
import serial
from serial.tools import list_ports

MOD = 2**32


def ports():
    devices = []
    for port in list_ports.comports():
        # USB bridges often expose their bridge model rather than the target MCU.
        identity = (f"{port.vid}:{port.pid}:{port.serial_number}:{port.interface or ''}"
                    if port.serial_number else os.path.realpath(port.device))
        devices.append(dict(path=port.device, description=port.product or port.description,
                            identity=identity))
    extra = os.environ.get("EIE_SERIAL_PORT")
    if extra and os.path.exists(extra) and all(p["path"] != extra for p in devices):
        devices.append(dict(path=extra, description="Configured serial port", identity=extra))
    return sorted(devices, key=lambda p: p["path"])



class PacketDecoder:
    def __init__(self,channel=0):
        self.channel=channel
        self.buffer = bytearray()
        self.discard = False
        self.previous = None
        self.micros = 0
        self.invalid = self.missing = self.received = 0

    def decode(self, data):
        self.buffer.extend(data)
        lines = self.buffer.split(b"\n")
        self.buffer = lines.pop()
        rows = []
        for line in lines:
            if self.discard:
                self.discard = False
                continue
            try:
                if len(line) > 2048:
                    raise ValueError()
                if line.lstrip().startswith(b"{"):
                    packet=json.loads(line)
                    seq,tick=packet["seq"],packet["time_us"]
                    values=packet["values"] if "values" in packet else [packet["value"]]
                    if not isinstance(values,list) or type(seq) is not int or type(tick) is not int:
                        raise ValueError()
                else:
                    seq,tick,*values=line.split(b",")
                value=values[self.channel]
                seq, tick, value = int(seq), int(tick), float(value)
                if not (0 <= seq < MOD and 0 <= tick < MOD and math.isfinite(value) and abs(value) <= 1e12):
                    raise ValueError()
                gap = 0
                if self.previous:
                    step = (seq - self.previous[0]) % MOD
                    delta = (tick - self.previous[1]) % MOD
                    if not step or not delta:
                        raise ValueError()
                    if step >= MOD//2 or delta >= MOD//2:
                        raise OSError("Device counter restarted or moved backwards. Reconnect to start a new session.")
                    gap = step - 1
                    self.micros += delta
                else:
                    self.micros = tick
                self.previous = seq, tick
                self.received += 1
                self.missing += gap
                rows.append((seq, self.micros / 1e6, value, gap))
            except (ValueError, OverflowError, IndexError, KeyError, TypeError):
                self.invalid += 1
        if len(self.buffer) > 2048:
            if not self.discard:
                self.invalid += 1
            self.discard = True
            self.buffer.clear()
        return rows



class SerialSource(PacketDecoder):
    def __init__(self, port, baud, channel=0):
        super().__init__(channel)
        if port not in {p["path"] for p in ports()}:
            raise ValueError("Port unavailable. Refresh the port list and reconnect.")
        options = {"exclusive": True} if os.name == "posix" else {}
        self.device = serial.Serial(port, baud, timeout=0, **options)

    def read(self):
        return self.decode(self.device.read(min(self.device.in_waiting or 1, 65536)))

    def close(self):
        self.device.close()
