import io
from types import SimpleNamespace
from unittest import TestCase
import numpy as np
from scipy.io import wavfile
from backend.api.waveforms import Channel, Setup, WaveStream, read_wave
from py_dsp.filters.comparison import apply


class WaveformTests(TestCase):
    def test_streams_match_independent_batch_and_are_block_invariant(self):
        channels=[Channel(wave=w,frequency=i+4) for i,w in enumerate(("sine","triangle","pink","brown","white","chirp"))]
        for method,step in (("LMS",.015),("NLMS",.12),("RLS",.12),("Bypass",.12)):
            config=Setup(channels=channels,method=method,step=step)
            stream=WaveStream(config)
            data=np.concatenate([stream.read(n) for n in (1,17,3,128,102,6)])
            np.testing.assert_allclose(data,WaveStream(config).read(len(data)),rtol=1e-12,atol=1e-12)
            for raw,ref,out in data.transpose(1,2,0):
                expected=raw if method=="Bypass" else apply(method,SimpleNamespace(taps=4),raw,ref)
                np.testing.assert_allclose(out,expected,rtol=1e-12,atol=1e-12)

    def test_channel_isolation_with_nondefault_taps(self):
        from py_dsp.filters.adaptive_stream import AdaptiveBank
        rng=np.random.default_rng(253)
        ref=rng.normal(size=(303,8))
        x=.1*rng.normal(size=(303,8))+.3*ref
        altered=x.copy()
        altered[:,2]+=rng.normal(size=303)
        for method in ("LMS","NLMS","RLS"):
            a=AdaptiveBank(8,7,method,.017,.987).process(x,ref)
            b=AdaptiveBank(8,7,method,.017,.987).process(altered,ref)
            np.testing.assert_array_equal(np.delete(a,2,axis=1),np.delete(b,2,axis=1))
            self.assertGreater(np.max(abs(a[:,2]-b[:,2])),.1)

    def test_file_alignment_and_prediction_at_boundaries(self):
        data=np.arange(54,dtype=np.int16).reshape(9,6)
        wav=io.BytesIO()
        wavfile.write(wav,8000,data)
        cfg=Setup(source="file",method="NLMS")
        a=WaveStream(cfg,wav.getvalue())
        blocks=np.concatenate([a.read(1),a.read(6),a.read(6)])
        np.testing.assert_equal(blocks[:,:,0],data/32768)
        np.testing.assert_equal(blocks[1:,:,1],blocks[:-1,:,0])
        self.assertIsNone(a.read(3))
        with self.assertRaisesRegex(ValueError,"match"):
            WaveStream(cfg,wav.getvalue(),b"ref\n1\n2\n")
        with self.assertRaises(ValueError):
            read_wave(b"a,b\n1,2\n3\n",100)
        with self.assertRaises(ValueError):
            read_wave(b"a,b\nnan,2\n",100)
