from typing import Literal
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field
from backend.codegen.export import FILES, source, bundle
from backend.pipeline.stream import Settings
from backend.engine_manager.runtime import engines
from backend.engine_manager.benchmark import gate, compare

router = APIRouter(prefix="/api")
Language = Literal["python","cpp","matlab","octave"]


class Benchmark(BaseModel):
    settings: Settings
    engines: list[Language] = Field(min_length=1,max_length=4)


@router.get("/engines")
def inventory():
    return engines()


@router.post("/benchmark")
def benchmark(request: Benchmark):
    if not gate.acquire(blocking=False):
        raise HTTPException(409,"Another benchmark is running")
    try:
        return compare(request.settings,list(dict.fromkeys(request.engines)))
    finally:
        gate.release()


@router.post("/code/{language}")
def preview(language: Literal["python","c","cpp","matlab","octave"], settings: Settings):
    return dict(filename=FILES[language],code=source(settings,language))


@router.post("/export/{language}")
def export(language: Literal["python","c","cpp","matlab","octave"], settings: Settings):
    return Response(bundle(settings,language),media_type="application/zip",
                    headers={"Content-Disposition":f'attachment; filename="eie-{language}.zip"'})
