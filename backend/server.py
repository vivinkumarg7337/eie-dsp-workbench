import sqlite3
from uuid import UUID
from urllib.parse import urlsplit
import json
import platform
from pathlib import Path
from fastapi.responses import StreamingResponse
from fastapi import HTTPException, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from backend.pipeline.stream import Settings
from py_dsp.filters.design import design, response

from acquisition.serial.device import ports
from backend.recorder.library import recordings, path_for, csv_chunks
from backend.websocket.session import LabSession

from backend.api.computing import router as computing_router
from backend.api.labs import router as lab_router
from backend.api.deploy import router as deployment_router
from backend.api.experiments import router as experiment_router
from backend.api.graph import router as graph_router

app = FastAPI(title="EIE DSP Workbench")
app.include_router(computing_router)
app.include_router(lab_router)
app.include_router(deployment_router)
app.include_router(experiment_router)
from backend.api.projects import router as project_router
app.include_router(project_router)
app.include_router(graph_router)
from backend.api.call_mic import router as call_mic_router
app.include_router(call_mic_router)
from acquisition.phone.pairing import router as phone_router
app.include_router(phone_router)


@app.get("/api/health")
def health():
    return {"engine": "Python", "version": platform.python_version(), "source": "simulator"}


@app.post("/api/design")
def preview(settings: Settings):
    return response(design(settings), settings.fs)


@app.get("/api/ports")
def serial_ports():
    return ports()


@app.get("/api/recordings")
def list_recordings():
    return recordings()


@app.get("/api/recordings/{key}/csv")
def download(key: UUID):
    path = path_for(str(key))
    if not path.is_file():
        raise HTTPException(404, "Recording not found")
    return StreamingResponse(csv_chunks(path), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="take-{key}.csv"'})


@app.get("/api/recordings/{key}/settings")
def take_settings(key: UUID):
    path = path_for(str(key))
    if not path.is_file():
        raise HTTPException(404, "Recording not found")
    db = sqlite3.connect(path)
    try:
        return json.loads(db.execute("SELECT settings FROM info").fetchone()[0])
    finally:
        db.close()


@app.websocket("/api/stream")
async def live(ws: WebSocket):
    origin = ws.headers.get("origin")
    if origin and urlsplit(origin).netloc != ws.headers.get("host"):
        await ws.close(code=1008)
        return
    await ws.accept()
    session = None
    try:
        config = Settings.model_validate_json(await ws.receive_text())
        session = LabSession(config)
        await session.serve(ws)
    except WebSocketDisconnect:
        pass
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError) as exc:
        await ws.send_json({"error": str(exc)})
        await ws.close(code=1008)
    finally:
        if session:
            session.close()


from backend.api.xyz import router as xyz_router
app.include_router(xyz_router)
from backend.api.imu_mat import router as mat_router
app.include_router(mat_router)
from backend.api.matlab_nodes import router as matlab_nodes_router
app.include_router(matlab_nodes_router)
from backend.api.waveforms import router as waveforms_router
app.include_router(waveforms_router)

from backend.api import device_sessions
app.include_router(device_sessions.router)

dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="ui")
