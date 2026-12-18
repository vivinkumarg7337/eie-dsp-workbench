"""Generate data-only pipeline configurations as standalone, stateful DSP code."""
import csv
import io
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import numpy as np
from py_dsp.filters.design import design
from backend.pipeline.blocks import Chain

from backend.codegen import c_source

ROOT = Path(__file__).resolve().parents[2]
FILES = {"c":"pipeline.h","python":"pipeline.py", "cpp":"pipeline.hpp", "matlab":"pipeline.m", "octave":"pipeline.m"}


def source(config, target):
    sos = design(config).tolist()
    stages = [b for b in config.blocks if b.kind != "filter" or not config.bypass]
    if target=="c":
        return c_source.generate(config)
    if target == "python":
        steps = {"filter":"y, self.state = sosfilt(SOS, y, zi=self.state)",
                 "gain":"y = y * {v}", "offset":"y = y + {v}", "rectify":"y = np.abs(y)"}
        body = "\n".join("        "+steps[b.kind].format(v=b.value) for b in stages)
        return f"""import numpy as np
from scipy.signal import sosfilt

SAMPLE_RATE = {config.fs}
SOS = np.array({sos!r}, dtype=float)

class Pipeline:
    def __init__(self):
        self.state = np.zeros((len(SOS), 2))

    def process(self, samples):
        y = np.asarray(samples, dtype=float)
{body}
        return y
"""
    if target == "cpp":
        biquad = (ROOT/"cpp_core/include/filters/biquad.hpp").read_text()
        members = "\n".join("    eie::Biquad s%d{std::array<double,6>{%s}};" %
                            (i,", ".join(map(repr,row))) for i,row in enumerate(sos))
        steps = {"filter":"\n        ".join(f"y = s{i}.process(y);" for i in range(len(sos))),
                 "gain":"y *= {v};", "offset":"y += {v};", "rectify":"y = std::abs(y);"}
        body = "\n".join("        "+steps[b.kind].format(v=b.value) for b in stages)
        return biquad+f"""
#include <cmath>
class Pipeline {{
{members}
public:
    static constexpr double sample_rate = {config.fs};
    double process(double y) {{
{body}
        return y;
    }}
}};
"""
    if target not in ("octave","matlab"):
        raise ValueError("Unsupported export language")
    matrix = ";\n       ".join(" ".join(map(repr,row)) for row in sos)
    steps = {"filter":"for k = 1:size(sos,1)\n    [y, z] = filter(sos(k,1:3), sos(k,4:6), y, state(k,:).');\n    state(k,:) = z.';\nend",
             "gain":"y = y .* {v};", "offset":"y = y + {v};", "rectify":"y = abs(y);"}
    body = "\n".join(steps[b.kind].format(v=b.value) for b in stages)
    return f"""function [y, state] = pipeline(samples, state)
% Sample rate: {config.fs} Hz. Pass returned state into the next block.
sos = [{matrix}];
if nargin < 2, state = zeros(size(sos,1), 2); end
y = double(samples(:));
{body}
end
"""


def bundle(config, target):
    samples = np.r_[1., np.zeros(7), np.random.default_rng(config.seed).normal(size=120)]
    expected = Chain(config).process(samples)
    reference = io.StringIO()
    writer = csv.writer(reference)
    writer.writerow(["input","expected"])
    writer.writerows(zip(samples,expected))
    runner = {"c":c_source.VERIFY,
        "python": "from pipeline import Pipeline\nimport numpy as np\nv = np.loadtxt('reference.csv', delimiter=',', skiprows=1)\np = Pipeline()\ny = np.r_[p.process(v[:40,0]), p.process(v[40:,0])]\nnp.testing.assert_allclose(y, v[:,1], rtol=1e-9, atol=1e-10)\n",
        "cpp": '''#include "pipeline.hpp"
#include <fstream>
#include <sstream>
#include <string>
int main() {
    Pipeline pipeline;
    std::ifstream in("reference.csv");
    std::string line;
    if (!std::getline(in, line)) return 1;
    int count = 0;
    while (std::getline(in, line)) {
        std::istringstream row(line);
        char comma; double input, expected;
        if (!(row >> input >> comma >> expected) || comma != ',') return 2;
        double actual = pipeline.process(input);
        if (!std::isfinite(actual) || std::abs(actual-expected) > 1e-10+1e-9*std::abs(expected)) return 3;
        ++count;
    }
    return count == 128 ? 0 : 4;
}
'''}
    m_runner = """v = dlmread('reference.csv', ',', 1, 0);
[y1,s] = pipeline(v(1:40,1));
y2 = pipeline(v(41:end,1),s);
assert(all(abs([y1;y2]-v(:,2)) <= 1e-10 + 1e-9*abs(v(:,2))));
"""
    checks = {"c":("verify.c","cc -std=c99 verify.c -lm -o verify && ./verify"),"python":("verify.py","python verify.py"),"cpp":("verify.cpp","c++ -std=c++17 verify.cpp -o verify && ./verify"),
              "matlab":("verify.m","matlab -batch verify"),"octave":("verify.m","octave-cli --quiet verify.m")}
    filename, command = checks[target]
    buf = io.BytesIO()
    with ZipFile(buf,"w",ZIP_DEFLATED) as z:
        z.writestr(FILES[target],source(config,target))
        z.writestr(filename,runner.get(target,m_runner))
        z.writestr("reference.csv",reference.getvalue())
        z.writestr("settings.json",config.model_dump_json(indent=2))
        z.writestr("README.txt","Extract all files together. Run the reference check from this directory:\n"+command+"\nFeed raw samples in acquisition order. Initialize a fresh state after gaps.\n")
    return buf.getvalue()
