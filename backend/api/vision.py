"""OpenCV operations on bounded RGB frames and gap-separated recorded channels."""
from contextlib import closing
from typing import Literal
from uuid import UUID

import cv2
import numpy as np
from fastapi import APIRouter, Body, HTTPException, Response
from backend.api.xyz import database, metadata

router = APIRouter(prefix="/api/opencv")


@router.post("/image")
def image(mode: Literal["Gaussian", "Median", "Edges", "Grayscale"],
          pixels: bytes = Body(media_type="application/octet-stream")):
    if len(pixels) != 320 * 240 * 4:
        raise HTTPException(422, "Expected a 320 × 240 RGBA frame")
    rgba = np.frombuffer(pixels, dtype=np.uint8).reshape(240, 320, 4)
    bgr = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGR)
    if mode == "Gaussian":
        result = cv2.GaussianBlur(bgr, (7, 7), 0)
    elif mode == "Median":
        result = cv2.medianBlur(bgr, 5)
    else:
        result = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        if mode == "Edges":
            result = cv2.Canny(result, 60, 150)
    ok, encoded = cv2.imencode(".png", result)
    if not ok:
        raise HTTPException(500, "Cannot encode image")
    return Response(encoded.tobytes(), media_type="image/png")


@router.get("/signal/{key}")
def signal(key: UUID, channel: int, mode: Literal["Gaussian", "Moving average"], width: int):
    info = metadata(key)
    if channel < 0 or channel >= len(info["channels"]) or width not in (3, 5, 9, 15, 31):
        raise HTTPException(422, "Invalid channel or window")
    with closing(database(key)) as db:
        rows = db.execute("SELECT * FROM samples ORDER BY rowid LIMIT 250001").fetchall()
    if not 1 <= len(rows) <= 250000:
        raise HTTPException(422, "Choose a recording with 1–250,000 samples")
    raw = np.array([row[4+channel] for row in rows], dtype=np.float64)
    output = np.empty_like(raw)
    boundaries = [0] + [i for i in range(1, len(rows)) if rows[i][3] or rows[i][1] <= rows[i-1][1]] + [len(rows)]
    for start, end in zip(boundaries, boundaries[1:]):
        data = raw[start:end].reshape(-1, 1)
        if mode == "Gaussian":
            smoothed = cv2.GaussianBlur(data, (1, width), 0)
        else:
            smoothed = cv2.blur(data, (1, width))
        output[start:end] = smoothed[:, 0]
    return [[row[1], float(raw[i]), float(output[i]), row[3]] for i, row in enumerate(rows)]
