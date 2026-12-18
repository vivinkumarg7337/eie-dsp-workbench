import io
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
import numpy as np
from backend.codegen.export import bundle
from backend.engine_manager.benchmark import compare
from backend.engine_manager.runtime import eie_native, engines, live_chain
from backend.pipeline.stream import Settings, Stream


class EngineTests(unittest.TestCase):
    def test_unavailable_native(self):
        with patch("backend.engine_manager.runtime.eie_native", None):
            with self.assertRaisesRegex(ValueError, "unavailable"):
                Stream(Settings(engine="cpp"))

    @unittest.skipUnless(eie_native, "Build optional native module")
    def test_state_across_chunks_and_reset(self):
        data = np.random.default_rng(6).normal(size=2048)
        for name in ("lowpass","highpass","notch"):
            for bypass in (False,True):
                settings = Settings(engine="cpp",filter=name,bypass=bypass,order=7,blocks=[
                    dict(kind="offset",value=-.5),dict(kind="rectify"),dict(kind="filter"),dict(kind="gain",value=-2)])
                stream = Stream(settings)
                expected = live_chain(settings,"python").process(data)
                chunks = [stream.feed(x) for x in np.array_split(data,17)]
                np.testing.assert_allclose(np.concatenate(chunks), expected, atol=2e-11)
                stream.clear_window()
                np.testing.assert_allclose(stream.feed(data), expected, atol=2e-11)

    def test_benchmark_results(self):
        result = compare(Settings(),[e["id"] for e in engines()])
        for row,engine in zip(result["rows"],engines()):
            if engine["available"]:
                self.assertNotIn("failure",row)
                self.assertGreater(row["median"],0)
                self.assertLess(row["error"],1e-9)
            else:
                self.assertIn("failure",row)

    def test_exports(self):
        settings=Settings(order=5,blocks=[dict(kind="gain",value=-3),dict(kind="filter"),dict(kind="rectify"),dict(kind="offset",value=1)])
        for target in ["python","cpp","matlab","octave"]:
            with self.subTest(target=target), tempfile.TemporaryDirectory() as tmp:
                with zipfile.ZipFile(io.BytesIO(bundle(settings,target))) as archive:
                    archive.extractall(tmp)
                self.assertEqual(len((Path(tmp)/"reference.csv").read_text().splitlines()),129)
                if target=="cpp" and shutil.which("c++"):
                    subprocess.run(["c++","-std=c++17","verify.cpp","-o","verify"],cwd=tmp,check=True)
                    subprocess.run([str(Path(tmp)/"verify")],cwd=tmp,check=True)
                if target=="python":
                    subprocess.run([sys.executable,"verify.py"],cwd=tmp,check=True)
                if target=="octave" and shutil.which("octave-cli"):
                    subprocess.run(["octave-cli","--quiet","verify.m"],cwd=tmp,check=True)
