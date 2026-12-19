"""Portable single-channel workbench settings and reproducible script input."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator
from fastapi import APIRouter
from backend.pipeline.stream import Settings

router = APIRouter(prefix='/api')
EXAMPLE = 'gain 2\nrectify\nmean'


class Layout(BaseModel):
    model_config = ConfigDict(extra='forbid')
    dock: Literal['left', 'right', 'bottom'] = 'right'
    spectrumFirst: bool = False
    split: int = Field(50, ge=25, le=75)
    scopeHeight: int = Field(260, ge=160, le=640)
    fftHeight: int = Field(260, ge=160, le=640)


class Project(BaseModel):
    model_config = ConfigDict(extra='forbid')
    format: Literal['eie-dsp-project']
    version: Literal[2]
    name: str = Field(min_length=1, max_length=80)
    notes: str = Field('', max_length=2000)
    settings: Settings
    layout: Layout = Field(default_factory=Layout)
    script: str = Field(EXAMPLE, max_length=4096)
    samples: list[FiniteFloat] = Field(default_factory=lambda: [-1, 0, 1], min_length=1, max_length=4096)

    @model_validator(mode='before')
    @classmethod
    def migrate(cls, value):
        if isinstance(value, dict) and 'format' not in value and {'project','name','version','settings','id','provenance'} <= value.keys():
            return dict(format='eie-dsp-project', version=2, name=value['name'], notes=value.get('notes',''), settings=value['settings'])
        if isinstance(value, dict) and value.get('format') == 'eie-dsp-project' and value.get('version') == 1:
            return {**value, 'version': 2}
        return value


@router.post('/projects/open')
def open_project(project: Project) -> Project:
    return project
