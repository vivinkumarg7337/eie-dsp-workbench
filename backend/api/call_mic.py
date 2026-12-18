"""Publish one browser's mono PCM stream as a session-scoped Linux microphone."""
import asyncio
from contextlib import AsyncExitStack
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

router = APIRouter()
_in_use = asyncio.Lock()


async def pactl(*args):
    proc = await asyncio.create_subprocess_exec(
        "pactl", *args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        stdout, stderr = await asyncio.wait_for(proc.communicate(), 5)
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    if proc.returncode:
        raise RuntimeError(stderr.decode(errors="replace").strip() or "Audio server unavailable")
    return stdout.decode().strip()


async def close_player(player):
    if player.returncode is None:
        player.terminate()
    await player.wait()


@router.websocket("/api/voice/call/{rate}")
async def call_microphone(ws: WebSocket, rate: int):
    origin = urlsplit(ws.headers.get("origin", ""))
    if (origin.hostname not in {"localhost", "127.0.0.1", "::1"} or
            origin.netloc != ws.headers.get("host") or not 8000 <= rate <= 192000):
        await ws.close(code=1008)
        return
    await ws.accept()
    if _in_use.locked():
        await ws.send_json({"error": "A call microphone is already active."})
        await ws.close()
        return
    async with _in_use:
        try:
            async with AsyncExitStack() as cleanup:
                sink = "eie_voice_" + uuid4().hex
                module = await pactl("load-module", "module-null-sink", "sink_name="+sink,
                                     "channels=1", "channel_map=mono", "rate="+str(rate),
                                     "sink_properties=device.description=EIE_Call_Bus")
                cleanup.push_async_callback(pactl, "unload-module", module)
                module = await pactl("load-module", "module-remap-source", "master="+sink+".monitor",
                                     "source_name="+sink+"_mic", "channels=1", "channel_map=mono",
                                     "source_properties=device.description=EIE_Filtered_Voice")
                cleanup.push_async_callback(pactl, "unload-module", module)
                player = await asyncio.create_subprocess_exec(
                    "pacat", "--playback", "--raw", "--device="+sink, "--format=float32le",
                    "--rate="+str(rate), "--channels=1", "--latency-msec=40",
                    stdin=asyncio.subprocess.PIPE)
                cleanup.push_async_callback(close_player, player)
                await ws.send_json({"ready": True})
                while True:
                    packet = await ws.receive()
                    if packet["type"] == "websocket.disconnect":
                        return
                    data = packet.get("bytes")
                    if not data or len(data) > 16384 or len(data) % 4:
                        raise ValueError("Invalid voice frame.")
                    player.stdin.write(data)
                    await asyncio.wait_for(player.stdin.drain(), 3)
        except WebSocketDisconnect:
            return
        except (OSError, RuntimeError, ValueError, asyncio.TimeoutError) as err:
            await ws.send_json({"error": "Call microphone unavailable. Check the local PulseAudio or PipeWire-Pulse service and pactl/pacat. " + str(err)})
            await ws.close()
