import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile
import numpy as np
from backend.deployment import advisor,extensions
from backend.deployment.embedded import firmware
from backend.pipeline.stream import Settings
from py_dsp.fixed_point.model import FixedChain,compare,product


class DeploymentTests(unittest.TestCase):
    def test_saturation_and_rounding(self):
        for bits in [16,32]:
            c=Settings(blocks=[dict(kind="gain",value=2)])
            r=compare(c,bits,[0,.5,1.,-1.25])
            self.assertEqual(r["input_clips"],2)
            self.assertEqual(r["stage_clips"],3)
            self.assertEqual(r["fixed"][-1],-1.)
            self.assertEqual(r["fixed"][1],1-2**(1-bits))
            self.assertEqual(product(-3,(1,1)),-2)

    def test_quantized_filter_and_unsafe_export(self):
        for bits in [16,32]:
            c=Settings(filter="notch",cutoff=60,fs=2000)
            x=.4*np.sin(2*np.pi*60*np.arange(4096)/2000)
            r=compare(c,bits,x)
            self.assertLess(r["pole_radius"],1)
            # The notch must suppress at least 30 dB in Q15 and 100 dB in Q31.
            residual_limit=np.std(x)*10**(-(30 if bits==16 else 100)/20)
            self.assertLess(r["rms_error"],residual_limit)
            self.assertLess(np.std(r["fixed"][-512:]),residual_limit)
        with self.assertRaisesRegex(ValueError,"pole"):
            firmware(Settings(cutoff=.001),16,"esp32")

    def test_embedded_reference_programs(self):
        for board in ["esp32","stm32","arduino"]:
            for bits in [16,32]:
                c=Settings(blocks=[dict(kind="offset",value=-.1),dict(kind="rectify"),
                                   dict(kind="filter"),dict(kind="gain",value=2.5)])
                with self.subTest(board=board,bits=bits), tempfile.TemporaryDirectory() as tmp:
                    with ZipFile(io.BytesIO(firmware(c,bits,board))) as z:z.extractall(tmp)
                    subprocess.run(["cc","-std=c99","-Wall","-Werror","-fsanitize=undefined",
                                    "-IWorkbenchDSP","verify.c","-o","verify"],cwd=tmp,check=True)
                    subprocess.run([str(Path(tmp)/"verify")],check=True)
                    template=(Path(tmp)/"WorkbenchDSP/WorkbenchDSP.ino").read_text()
                    self.assertIn("eie_step(&state,x)",template)

    def test_plugin_sdk_and_failure(self):
        x=np.sin(2*np.pi*128*np.arange(1024)/1024)
        m=extensions.analyze("spectral_centroid",x.tolist(),1024)
        self.assertAlmostEqual(m[0]["value"],128,places=4)
        with tempfile.TemporaryDirectory() as tmp,patch.dict(os.environ,EIE_PLUGIN_DIR=tmp):
            folder=Path(tmp)/"third_party"
            folder.mkdir()
            (folder/"plugin.json").write_text(json.dumps(dict(api=1,id=folder.name,name="Range",description="Peak to peak")))
            (folder/"analysis.py").write_text('def analyze(samples,fs):\n return [dict(name="Range",value=float(samples.max()-samples.min()),unit="a.u.")]')
            self.assertAlmostEqual(extensions.analyze(folder.name,x.tolist(),1024)[0]["value"],2)
            (folder/"analysis.py").write_text('def analyze(samples,fs):\n raise ValueError("example failure")')
            with self.assertRaisesRegex(ValueError,"example failure"):
                extensions.analyze(folder.name,x.tolist(),1024)

    def test_advisor_and_model_transport(self):
        c=Settings()
        s=np.sin(2*np.pi*64*np.arange(2000)/2000)
        report=advisor.inspect(c,s,s)
        self.assertAlmostEqual(report["facts"]["dominant_hz"],64)
        self.assertTrue(all(n["reason"] and n["assumption"] for n in report["notes"]))
        with patch.dict(os.environ,EIE_OLLAMA_MODEL=""):
            with self.assertRaisesRegex(ValueError,"Configure"):
                advisor.model_reply(report,"Explain")
        with patch.dict(os.environ,EIE_OLLAMA_MODEL="test"),patch("urllib.request.urlopen",return_value=io.BytesIO(b'{"message":{"content":"Test response"}}')) as post:
            self.assertEqual(advisor.model_reply(report,"Explain")["reply"],"Test response")
            payload=json.loads(post.call_args.args[0].data)
            self.assertEqual(payload["model"],"test")
            self.assertNotIn("samples\":[",payload["messages"][1]["content"])
