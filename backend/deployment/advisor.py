import json
import os
from urllib import request,error
import numpy as np
from backend.pipeline.blocks import Chain
from py_dsp.filters.design import design


def inspect(config,raw,output):
    x=np.asarray(raw);y=np.asarray(output)
    rms=lambda v:float(np.sqrt(np.mean(v**2)))
    peak=float(np.max(abs(x)))
    fs=config.fs
    dbin=fs/len(x)
    mag=abs(np.fft.rfft((x-x.mean())*np.hanning(len(x))))
    freq=float(np.argmax(mag)*dbin) if np.max(mag)>0 else None
    facts=dict(raw_rms=rms(x),output_rms=rms(y),raw_peak=peak,dominant_hz=freq,
               bin_width_hz=dbin,fs=fs,samples=len(x),source=config.source,
               filter=config.filter,cutoff=config.cutoff,bypass=config.bypass,
               pipeline=[b.model_dump() for b in config.blocks])
    notes=[]
    def add(title,reason,assumption):
        notes.append(dict(title=title,reason=reason,assumption=assumption))
    if peak>=1:
        add("Check input scaling before fixed-point export",
            f"Raw peak is {peak:.4g}. Signed Q15 and Q31 inputs cover −1 to just below +1.",
            "This applies when samples will be passed directly to a fractional embedded input.")
    else:
        add("Input fits the fractional range in this window",f"Raw peak is {peak:.4g} across {len(x)} samples.",
            "Future windows may have a different peak; verify the maximum expected sensor amplitude.")
    if config.bypass or not any(b.kind=="filter" for b in config.blocks):
        add("Filter response is inactive","The applied chain bypasses or omits its filter stage.",
            "Enable the filter if its designed response is required in the output.")
    elif freq is not None:
        add("Compare the dominant bin with the filter setting",
            f"The largest mean-removed FFT bin is {freq:.3g} Hz. The {config.filter} frequency is {config.cutoff:g} Hz.",
            f"Uniform sampling is assumed. Bin spacing is {dbin:.3g} Hz; one peak alone cannot identify interference.")
    add("Compare input and output level",f"Raw RMS is {rms(x):.4g}; processed RMS is {rms(y):.4g}.",
        "These are paired samples from one captured window. RMS includes DC and cannot identify noise reduction on its own.")
    return dict(facts=facts,notes=notes)


def model_reply(report,question):
    model=os.getenv("EIE_OLLAMA_MODEL","").strip()
    if not model:
        raise ValueError("Configure EIE_OLLAMA_MODEL and start a local Ollama server to use model assistance.")
    payload={"model":model,"stream":False,"messages":[
        {"role":"system","content":"You advise a DSP engineer. Use only the supplied measurement summary. Explain reasoning and assumptions. Give short actionable suggestions and distinguish hypotheses from measurements. You cannot modify the workbench."},
        {"role":"user","content":json.dumps({"question":question,"measurement_summary":report})}],"options":{"num_predict":450}}
    req=request.Request("http://127.0.0.1:11434/api/chat",data=json.dumps(payload).encode(),headers={"Content-Type":"application/json"})
    try:
        with request.urlopen(req,timeout=45) as r:
            reply=json.loads(r.read(262145))["message"]["content"]
        if not isinstance(reply,str) or not reply.strip():
            raise ValueError("Empty model response")
    except (OSError,ValueError,KeyError,TypeError) as exc:
        raise ValueError("Local model unavailable or returned an invalid reply. Check the configured model and Ollama service.") from exc
    return {"model":model,"reply":reply}
