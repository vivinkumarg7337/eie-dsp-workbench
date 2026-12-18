"""One short-lived HTTPS/WSS phone companion per desktop pairing."""
import asyncio
from contextlib import suppress
import math
import json
import base64
import io
import qrcode
import qrcode.image.svg
from .take import MotionTake
import socket
import os
import secrets
import ssl
from http import HTTPStatus
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

router = APIRouter()



@router.websocket("/api/voice/phone")
async def pair(desktop: WebSocket):
    await session(desktop)


@router.websocket("/api/devices/phone-imu/{udp_port}")
async def pair_imu(desktop: WebSocket, udp_port: int):
    if not 1024 <= udp_port <= 65535:
        await desktop.close(code=1008)
        return
    await session(desktop, udp_port)


async def session(desktop, udp_port=None):
    page = Path(__file__).with_name("sender.html")
    origin = urlsplit(desktop.headers.get("origin", ""))
    if origin.hostname not in {"localhost", "127.0.0.1", "::1"} or origin.netloc != desktop.headers.get("host"):
        await desktop.close(code=1008)
        return
    await desktop.accept()
    config = Path(os.environ.get("EIE_PHONE_CONFIG", "~/.config/eie-dsp/phone")).expanduser()
    token = secrets.token_urlsafe(24)
    owner = None
    combined = desktop.query_params.get("imu") == "1" and udp_port is None
    take = None
    peer = None
    sender = None

    async def route(conn, req):
        if urlsplit(req.path).path == "/":
            response = conn.respond(HTTPStatus.OK, page.read_text().replace("__COMBINED__", "true" if combined else "false").replace("__MOTION_ONLY__", "true" if udp_port else "false"))
            del response.headers["Content-Type"]
            response.headers["Content-Type"] = "text/html; charset=utf-8"
            response.headers["Cache-Control"] = "no-store"
            return response
        if req.path != "/signal":
            return conn.respond(HTTPStatus.NOT_FOUND, "Unknown route")

    async def incoming(conn):
        nonlocal owner, peer, take
        finished = False
        try:
            key = await asyncio.wait_for(conn.recv(), 8)
            auth = json.loads(key)
            secret, client = auth.get("key"), auth.get("client")
            if (not isinstance(secret,str) or not secrets.compare_digest(secret.encode(),token.encode())
                    or not isinstance(client,str) or not 1<=len(client)<=80
                    or (owner is not None and owner!=client)):
                await conn.close(1008)
                return
            owner = client
            previous = peer
            peer = conn
            if previous is not None:
                await desktop.send_json({"retry": True})
                await previous.close(1008, "Replaced by resumed phone")
            if udp_port:
                await desktop.send_json({"connected": True})
            async for msg in conn:
                if peer is not conn or not isinstance(msg, str):
                    break
                event = json.loads(msg)
                if "bye" in event:
                    finished = True
                    break
                if udp_port:
                    sample = event.get("motion")
                    if not isinstance(sample,list) or len(sample)!=8:
                        continue
                    sample[:2] = [int(v)%2**32 for v in sample[:2]]
                    msg = ",".join(map(str,sample))
                    fields = msg.split(",")
                    if len(fields) != 8 or len(msg)>512:
                        break
                    try:
                        if not all(0 <= int(v) < 2**32 for v in fields[:2]) or not all(math.isfinite(float(v)) for v in fields[2:]):
                            break
                    except ValueError:
                        break
                    bind = os.environ.get("EIE_SENSOR_BIND", "127.0.0.1")
                    sender.sendto(msg.encode("ascii"), ("127.0.0.1" if bind=="0.0.0.0" else bind, udp_port))
                else:
                    if "motion" in event:
                        if combined:
                            if take is None:
                                take = MotionTake()
                            if take.append(event["motion"]) and (take.count==1 or take.count%16==0):
                                await desktop.send_json({"take":take.key,"samples":take.count})
                    elif "sdp" in event or "ice" in event or "pong" in event:
                        await desktop.send_text(msg)
        except (ValueError, AttributeError, TypeError, asyncio.TimeoutError, ConnectionClosed, WebSocketDisconnect):
            pass
        finally:
            if peer is conn:
                peer = None
                if take:
                    take.db.commit()
                with suppress(WebSocketDisconnect, RuntimeError):
                    await desktop.send_json({"ended": True} if finished else {"retry": True})

    try:
        host = (config/"host").read_text().strip()
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(config/"server.pem", config/"server.key")
        port = int(os.environ.get("EIE_PHONE_PORT", "8766"))
        url = f"https://{host}:{port}"
        if udp_port:
            sender = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        async with serve(incoming, host, port, ssl=tls, origins=[url], process_request=route,
                         max_size=32768, max_queue=4, server_header=None):
            link = url+"/?session="+secrets.token_hex(6)+"#"+token
            image = io.BytesIO()
            qrcode.make(link,image_factory=qrcode.image.svg.SvgPathImage).save(image)
            qr = "data:image/svg+xml;base64,"+base64.b64encode(image.getvalue()).decode()
            await desktop.send_json({"url":link,"qr":qr})
            while True:
                try:
                    msg = await asyncio.wait_for(desktop.receive_text(), None if owner else 180)
                except asyncio.TimeoutError:
                    if owner:
                        continue
                    await desktop.send_json({"error":"Pairing expired. Start a new phone session."})
                    break
                if peer and len(msg) <= 32768:
                    with suppress(ConnectionClosed):
                        await peer.send(msg)
    except (WebSocketDisconnect, ConnectionClosed):
        pass
    except (OSError, ValueError) as exc:
        await desktop.send_json({"error":"Phone pairing unavailable. Run the phone certificate setup and check that the Wi-Fi address and port are available. "+str(exc)})
    finally:
        if take:
            take.close()
        if sender:
            sender.close()
        try:
            await desktop.close()
        except (RuntimeError, WebSocketDisconnect):
            pass
