import numpy as np
from pydantic import BaseModel, ConfigDict


class Parameters(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


def trace(name, x, y, mode="line"):
    x, y = np.asarray(x), np.asarray(y)
    if len(x) != len(y) or not np.all(np.isfinite(x)) or not np.all(np.isfinite(y)):
        raise ValueError("Analysis produced a non-finite or incomplete trace.")
    return dict(name=name, x=x.tolist(), y=y.tolist(), mode=mode)


def plot(title, xlabel, ylabel, *series, log=False):
    return dict(title=title, xlabel=xlabel, ylabel=ylabel, series=series, log=log)


def metric(name, value, unit=""):
    return dict(name=name, value=value, unit=unit)


def result(note, metrics, plots, **extra):
    return dict(note=note, metrics=metrics, plots=plots, **extra)
