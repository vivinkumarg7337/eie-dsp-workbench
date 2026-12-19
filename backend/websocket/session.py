import asyncio
import json
import time
import numpy as np
import psutil
from fastapi import WebSocketDisconnect
from acquisition.network.receiver import NetworkSource
from acquisition.serial.device import SerialSource
from backend.pipeline.stream import Stream
from backend.pipeline.trigger import SingleShot, TriggerSpec
from backend.recorder.library import Take


class LabSession:
    def __init__(self, config):
        self.config = config
        self.stream = Stream(config)
        self.serial = None
        if config.source in ("tcp","udp"):
            self.serial=NetworkSource(config.source,config.port_number,config.channel)
        elif config.source!="simulator":
            self.serial=SerialSource(config.port,config.baud,config.channel)
        self.take = None
        self.paused = False
        self.latest = None
        self.end_time = 0
        self.last_seen = 0
        self.notice = ""
        self.process=psutil.Process()
        self.process.cpu_percent()
        self.sampled_at=time.monotonic()
        self.cpu=None
        self.rss=self.process.memory_info().rss
        self.skipped=0
        self.shot = None
        self.shot_key = None
        self.rate = None
        self.device_times = np.empty(0, dtype="<f8")

    def status(self):
        now=time.monotonic()
        if now-self.sampled_at>=1:
            self.cpu=self.process.cpu_percent();self.rss=self.process.memory_info().rss;self.sampled_at=now
        return dict(cpu=self.cpu,rss=self.rss,display_skips=self.skipped,type="status", paused=self.paused, recording=self.take.key if self.take else None,
                    samples=self.take.count if self.take else 0, received=self.serial.received if self.serial else self.stream.source.index,
                    invalid=self.serial.invalid if self.serial else 0, missing=self.serial.missing if self.serial else 0,
                    waiting=bool(self.serial and time.monotonic()-self.last_seen > 1),
                    trigger_state=("Collecting" if self.shot.capture is not None else "Armed") if self.shot else "Idle",
                    shot_key=self.shot_key, measured_hz=self.rate, notice=self.notice)

    def close(self):
        if self.serial:
            self.serial.close()
        if self.take:
            self.take.close()
            self.take = None

    def command(self, message):
        payload = json.loads(message)
        action = payload["action"]
        if action in ("pause", "run"):
            self.paused = action == "pause"
            if self.paused:
                self.latest = None
        elif action == "arm_trigger":
            self.shot = SingleShot(TriggerSpec.model_validate(payload["trigger"]))
            self.shot_key = None
        elif action == "cancel_trigger":
            self.shot = None
        elif action == "record_start":
            if self.take is None:
                self.take = Take(self.config)
        elif action == "record_stop":
            if self.take:
                self.take.close()
                self.take = None
        elif action == "reset" and not self.serial and not self.take:
            self.stream = Stream(self.config)
            self.latest = None
            self.paused = False
        else:
            raise ValueError("Unsupported action in this session")

    def feed(self, seq, times, raw, gaps):
        output = self.stream.feed(raw)
        self.end_time = times[-1] + 1 / self.config.fs
        if self.serial:
            self.device_times = np.concatenate((self.device_times, times))[-self.config.fft:]
        if self.take or self.shot:
            rows = list(zip(seq, times, raw.tolist(), output.tolist(), gaps))
            if self.take:
                self.take.append(rows)
            if self.shot:
                captured = self.shot.feed(rows)
                if captured is not None:
                    take = Take(self.config, trigger=self.shot.spec.model_dump(), rows=captured)
                    take.close()
                    self.shot_key = take.key
                    self.shot = None

    def read_board(self):
        rows = self.serial.read()
        if not rows:
            return False
        self.last_seen = time.monotonic()
        start = 0
        for i, row in enumerate(rows):
            if row[3]:
                if i > start:
                    self.feed_rows(rows[start:i])
                self.stream.clear_window()
                self.device_times = np.empty(0, dtype="<f8")
                self.latest = None
                start = i
        self.feed_rows(rows[start:])
        return True

    def feed_rows(self, rows):
        seq, times, values, gaps = zip(*rows)
        if len(rows) > 1:
            self.rate = (len(rows)-1)/(times[-1]-times[0])
        self.feed(seq, times, np.asarray(values), gaps)

    async def acquire(self):
        last_plot = 0
        while True:
            start = time.perf_counter()
            if self.serial:
                changed = self.read_board()
            else:
                changed = not self.paused
                if changed:
                    source = self.stream.source
                    n = self.config.fft if not source.index else self.config.block_size
                    seq = range(source.index, source.index+n)
                    self.feed(seq, [i/self.config.fs for i in seq], source.read(n), [0]*n)
            if changed and not self.paused and start-last_plot >= 1/self.config.display_hz and len(self.stream.raw) == self.config.fft:
                if self.latest is not None:self.skipped+=1
                self.latest = self.stream.packet(self.end_time, start)
                if self.serial:
                    self.latest += self.device_times.astype("<f8").tobytes()
                last_plot = start
            await asyncio.sleep(max(.001, (.005 if self.serial else self.config.block_size/self.config.fs) - (time.perf_counter()-start)))

    async def serve(self, ws):
        async def commands():
            while True:
                message=await ws.receive()
                if message["type"]=="websocket.disconnect":
                    raise WebSocketDisconnect(message.get("code",1000))
                if message.get("bytes") is not None:
                    raise ValueError("Expected a text command")
                self.command(message["text"])

        async def publish():
            previous = None
            last = 0
            while True:
                state = self.status()
                # Acknowledge transport/capture transitions immediately; throttle counters.
                signature = (state["paused"], state["recording"], state["waiting"], state["trigger_state"], state["shot_key"])
                if signature != previous or time.monotonic()-last >= .5:
                    await ws.send_json(state)
                    previous, last = signature, time.monotonic()
                packet, self.latest = self.latest, None
                if packet is not None:
                    await ws.send_bytes(packet)
                await asyncio.sleep(.008)

        tasks = [asyncio.create_task(coro()) for coro in (commands, self.acquire, publish)]
        try:
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
