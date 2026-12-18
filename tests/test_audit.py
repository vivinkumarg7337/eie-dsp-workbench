import concurrent.futures
import io
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from uuid import UUID
from zipfile import ZipFile
import h5py
import numpy as np
from scipy import signal
from scipy.io import loadmat
from acquisition.audio.browser import BrowserMicrophone
from acquisition.serial.device import PacketDecoder
from acquisition.simulated.source import Simulator
from backend.api import experiments
from backend.api.graph import Trial,execute
from backend.codegen.export import bundle
from backend.pipeline.stream import Settings,Stream
from backend.recorder.library import Take
from py_dsp.filters import comparison
from py_dsp.filters.design import design
from py_dsp.mathematics import workbench
from py_dsp.transforms.spectrum import spectrum


class AuditTests(unittest.TestCase):
    def test_simulator_chunk_invariance(self):
        from typing import get_args
        for wave in get_args(Settings.model_fields["wave"].annotation):
            with self.subTest(wave=wave):
                c=Settings(wave=wave)
                a,b=Simulator(c),Simulator(c)
                expected=a.read(1024)
                np.testing.assert_allclose(np.r_[b.read(321),b.read(703)],expected,atol=1e-12)
                self.assertTrue(np.isfinite(expected).all())

    def test_expression_validation_and_window_gain(self):
        with self.assertRaises(ValueError):Settings(wave="expression",expression="t.shape")
        with self.assertRaises(ValueError):Simulator(Settings(wave="expression",expression="1/0")).read(32)
        x=np.cos(2*np.pi*64*np.arange(1024)/1024)
        for window in ("hann","boxcar","hamming","blackman"):
            self.assertAlmostEqual(spectrum(x,window)[64],0,places=9)

    def test_families_and_offline_filters(self):
        from typing import get_args
        for family in get_args(Settings.model_fields["family"].annotation):
            for kind in get_args(Settings.model_fields["filter"].annotation):
                s=design(Settings(family=family,filter=kind))
                self.assertLess(max(abs(signal.sos2zpk(s)[1])),1, (family,kind))
                self.assertTrue(np.isfinite(signal.sosfilt(s,np.ones(512))).all())
        for method in get_args(comparison.Method):
            with self.subTest(method=method):
                result=comparison.run(comparison.Filters(first=method))
                self.assertTrue(np.isfinite(result["metrics"][1]["value"]))

    def test_math_experiments(self):
        from typing import get_args
        for method in get_args(workbench.Math.model_fields['operation'].annotation):
            r=workbench.run(workbench.Math(operation=method))
            for m in r["metrics"]:
                if m["name"]=="Reconstruction error":self.assertLess(m["value"],1e-10)
            self.assertGreater(len(r['plots']),0)

    def test_channels_gaps_and_binary_microphone(self):
        d=PacketDecoder(1)
        self.assertEqual(d.decode(b'{"seq":0,"time_us":0,"values":[23,45]}\n')[0][2],45)
        self.assertEqual(d.decode(b'2,2000,24,46\n')[0][2:],(46,1))
        self.assertFalse(d.decode(b'3,3000,999\n'));self.assertEqual(d.invalid,1)
        b=BrowserMicrophone(8000)
        for start in [0,5]:
            b.push(start.to_bytes(8,'little')+np.zeros(4,dtype="<f4").tobytes())
        self.assertEqual(b.read()[4][3],1)
        with self.assertRaises(ValueError):b.push(b'bad')

    def test_graph_execution_and_cycle(self):
        raw=[1,2,3,4]
        nodes=[dict(id='s',kind='source'),dict(id='a',kind='gain',value=2,inputs=['s']),
               dict(id='b',kind='delay',value=1,inputs=['s']),dict(id='c',kind='sum',inputs=['a','b'])]
        req=Trial(settings=Settings(),samples=raw,nodes=nodes)
        np.testing.assert_array_equal(execute(req)['c']['values'],[2,5,8,11])
        req.nodes[1].inputs=['c']
        with self.assertRaisesRegex(ValueError,'cycle'):execute(req)

    def test_experiments_concurrency_and_take_formats(self):
        with tempfile.TemporaryDirectory() as tmp,patch.dict(os.environ,EIE_RECORDINGS_DIR=tmp,EIE_EXPERIMENT_DB=tmp+'/library.db'):
            req=experiments.Experiment(project='Bench',name='Test',settings=Settings())
            with concurrent.futures.ThreadPoolExecutor(4) as pool:
                revisions=list(pool.map(lambda _:experiments.save(req),range(8)))
            self.assertEqual(sorted(r['version'] for r in revisions),list(range(1,9)))
            self.assertEqual(experiments.load(revisions[0]['id'])['settings']['cutoff'],24)
            t=Take(req.settings);t.append([(4,.1,1.,2.,0),(6,.3,4.,5.,1)]);t.close()
            key=UUID(t.key)
            page=experiments.window(key,start=1,size=2)
            self.assertEqual(page['rows'],[(6,.3,4.,5.,1)])
            data=np.load(io.BytesIO(experiments.array_export(key,'npy').body),allow_pickle=False)
            self.assertEqual(data['missing_before'].tolist(),[0,1])
            m=loadmat(io.BytesIO(experiments.array_export(key,'mat').body))
            np.testing.assert_array_equal(m['samples'][:,3],[2,5])
            h5=experiments.hdf5_export(key)
            with h5py.File(h5.path) as h:np.testing.assert_array_equal(h['samples'][:,2],[1,4])
            os.unlink(h5.path)

    def test_c_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            with ZipFile(io.BytesIO(bundle(Settings(filter="bandstop",family="ellip"),"c"))) as z:z.extractall(tmp)
            subprocess.run(["cc","-std=c99","verify.c","-lm","-o","verify"],cwd=tmp,check=True)
            subprocess.run([str(Path(tmp)/'verify')],cwd=tmp,check=True)
