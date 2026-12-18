import os
from typing import Literal
from fastapi import APIRouter,HTTPException,Response
from pydantic import BaseModel,ConfigDict,Field,model_validator
from backend.pipeline.stream import Settings
from backend.deployment import advisor,extensions
from backend.deployment.embedded import firmware
from py_dsp.fixed_point.model import compare

router=APIRouter(prefix="/api/deployment")


class Capture(BaseModel):
    model_config=ConfigDict(allow_inf_nan=False,extra="forbid")
    settings:Settings
    samples:list[float]=Field(min_length=2,max_length=4096)
    output:list[float]=Field(min_length=2,max_length=4096)

    @model_validator(mode="after")
    def paired(self):
        if len(self.output)!=len(self.samples) or any(abs(x)>1e38 for x in self.samples+self.output):
            raise ValueError("Supply matching finite raw/output sample windows in the display range.")
        return self


class AssistantRequest(Capture):
    question:str=Field(min_length=1,max_length=1500)


@router.get("")
def inventory():
    plugins,issues=extensions.discover()
    return dict(plugins=[m.model_dump() for m,_ in plugins.values()],issues=issues,
                model=os.getenv("EIE_OLLAMA_MODEL",""))


@router.post("/fixed/{precision}")
def fixed(precision:Literal["q15","q31"],c:Capture):
    return compare(c.settings,16 if precision=="q15" else 32,c.samples)


@router.post("/embedded/{board}/{precision}")
def embedded(board:Literal["esp32","stm32","arduino"],precision:Literal["q15","q31"],config:Settings):
    try:
        archive=firmware(config,16 if precision=="q15" else 32,board)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
    return Response(archive,media_type="application/zip",headers={"Content-Disposition":f'attachment; filename="eie-{board}-{precision}.zip"'})


@router.post("/plugins/{key}")
def plugin(key:str,c:Capture):
    try:
        return extensions.analyze(key,c.samples,c.settings.fs)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc


@router.post("/inspect")
def inspect(c:Capture):
    return advisor.inspect(c.settings,c.samples,c.output)


@router.post("/ask")
def ask(c:AssistantRequest):
    try:
        return advisor.model_reply(inspect(c),c.question)
    except ValueError as exc:
        raise HTTPException(503,str(exc)) from exc


@router.post("/instruments")
def instruments(c:Capture):
    from py_dsp.analysis.instruments import analyze
    return analyze(c.settings,c.samples,c.output)
