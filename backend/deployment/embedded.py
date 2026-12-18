import io
from zipfile import ZipFile, ZIP_DEFLATED
import numpy as np
from py_dsp.fixed_point.model import FixedChain


def c_header(chain):
    bits=chain.bits
    statements=[]
    for kind,arg in chain.stages:
        if kind=="sos":
            terms=[f"eie_mul({var}, {c}, {shift})" for var,(c,shift) in zip(
                ["x",*[f"s->delay[{arg}][{i}]" for i in range(4)]],chain.sections[arg])]
            statements.extend(["{","    eie_sample y = eie_sat("+" + ".join(terms)+");",
                f"    s->delay[{arg}][1] = s->delay[{arg}][0];",f"    s->delay[{arg}][0] = x;",
                f"    s->delay[{arg}][3] = s->delay[{arg}][2];",f"    s->delay[{arg}][2] = y;","    x = y;","}"])
        elif kind=="gain":
            statements.append(f"x = eie_sat(eie_mul(x, {arg[0]}, {arg[1]}));")
        elif kind=="offset":
            statements.append(f"x = eie_sat((int64_t)x + ({arg}LL));")
        else:
            statements.append("if (x < 0) x = eie_sat(-(int64_t)x);")
    body="\n    ".join(statements)
    state=f"eie_sample delay[{len(chain.sections)}][4];" if chain.sections else "uint8_t reserved;"
    return f"""#ifndef EIE_PIPELINE_H
#define EIE_PIPELINE_H
#include <stdint.h>
typedef int{bits}_t eie_sample;
typedef struct {{ {state} }} eie_state;
static inline eie_sample eie_sat(int64_t x) {{
    return x > INT{bits}_MAX ? INT{bits}_MAX : x < INT{bits}_MIN ? INT{bits}_MIN : (eie_sample)x;
}}
static inline int64_t eie_mul(eie_sample x, int32_t c, unsigned shift) {{
    int64_t p = (int64_t)x * c;
    if (!shift) return p;
    int64_t magnitude = ((p < 0 ? -p : p) + (INT64_C(1) << (shift-1))) >> shift;
    return p < 0 ? -magnitude : magnitude;
}}
static inline eie_sample eie_step(eie_state *s, eie_sample x) {{
    (void)s;
    {body}
    return x;
}}
#endif
"""


def firmware(config, bits, board):
    chain=FixedChain(config,bits)
    if max(chain.poles,default=0)>=1:
        raise ValueError("Quantized filter has a pole on or outside the unit circle. Change the design or precision.")
    scale=chain.scale
    samples=[-scale,scale-1,0]+np.random.default_rng(config.seed).integers(-scale,scale,size=125).tolist()
    expected=[chain.process(x) for x in samples]
    verify='#include "pipeline.h"\n#include <stdio.h>\nstatic const eie_sample pairs[][2] = {\n'
    verify+=",\n".join(f"    {{{x}, {y}}}" for x,y in zip(samples,expected))
    verify+='\n};\nint main(void) {\n    eie_state s = {0};\n    for (unsigned i=0; i<128; ++i) {\n        if (eie_step(&s, pairs[i][0]) != pairs[i][1]) {fprintf(stderr,"Mismatch %u\\n",i); return 1;}\n    }\n    return 0;\n}\n'
    pin="34" if board=="esp32" else "A0"
    adc=10 if board=="arduino" else 12
    init="" if board=="arduino" else "    analogReadResolution(12);\n"
    baud=250000 if board=="arduino" else 460800
    sketch=f'''#include "pipeline.h"
constexpr uint32_t periodUs = {1000000//config.fs};
constexpr unsigned reportEvery = {config.fs//1000};
static eie_state state = {{}};
static uint32_t nextSample, samples;
void setup() {{
    Serial.begin({baud});
{init}    nextSample = micros();
}}
void loop() {{
    uint32_t now = micros();
    if ((int32_t)(now-nextSample) < 0) return;
    uint32_t missed = (now-nextSample)/periodUs;
    if (missed) state = eie_state{{}};
    samples += missed;
    nextSample += (missed+1)*periodUs;
    int32_t adc = analogRead({pin});
    eie_sample x = (eie_sample)((adc - {1<<(adc-1)}) * (int64_t){1<<(bits-adc)});
    eie_sample y = eie_step(&state,x);
    if (samples % reportEvery == 0) {{
        Serial.print(samples/reportEvery); Serial.print(',');
        Serial.print(now); Serial.print(',');
        Serial.println((double)y / {scale}.0, 6);
    }}
    ++samples;
}}
'''
    out=io.BytesIO()
    with ZipFile(out,"w",ZIP_DEFLATED) as z:
        z.writestr("WorkbenchDSP/pipeline.h",c_header(chain))
        z.writestr("WorkbenchDSP/WorkbenchDSP.ino",sketch)
        z.writestr("verify.c",verify)
        z.writestr("settings.json",config.model_dump_json(indent=2))
        z.writestr("README.txt",f"{board} · Q{bits-1} · {config.fs} samples/s\nOpen WorkbenchDSP.ino with the matching Arduino board core. Verify the ADC pin, reference and resolution for your board.\nSamples use signed normalized full scale. Processing runs every sample. UART reports the processed output at nominal 1000 Hz and {baud} baud. A report rate below the processing rate is decimated telemetry without an additional anti-alias filter. On the host use an empty pipeline to inspect it.\nHost check: cc -std=c99 -IWorkbenchDSP verify.c -o verify && ./verify\nDelays start at zero and reset after missed deadlines. Timing requires on-target validation.\n")
    return out.getvalue()
