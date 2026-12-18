import struct
import unittest
import numpy as np
from scipy.signal import sosfilt, sosfreqz
from pydantic import ValidationError
from backend.pipeline.stream import Settings, Stream
from py_dsp.filters.design import design
from py_dsp.transforms.spectrum import spectrum


class DSPTests(unittest.TestCase):
    def test_amplitude_and_frequency(self):
        x = np.sin(2*np.pi*64*np.arange(1024)/1024)
        db = spectrum(x)
        self.assertEqual(np.argmax(db), 64)
        self.assertAlmostEqual(db[64], 0, places=8)

    def test_notch(self):
        c = Settings(filter="notch", cutoff=60)
        _, h = sosfreqz(design(c), worN=[60], fs=c.fs)
        self.assertLess(abs(h[0]), 1e-9)

    def test_partitions_and_frame(self):
        c = Settings()
        s = Stream(c)
        s.frame(700)
        packet = s.frame(324)
        x = Stream(c).source.read(1024)
        np.testing.assert_allclose(s.filtered, sosfilt(design(c), x), atol=1e-12)
        t,n,bins,ms = struct.unpack("<dIIf", packet[:20])
        self.assertEqual((t,n,bins), (1024/c.fs,1024,513))
        self.assertEqual(len(packet), 20+4*(2*n+bins))
        self.assertGreater(ms, 0)

    def test_bypass(self):
        s = Stream(Settings(bypass=True))
        s.frame(1024)
        np.testing.assert_array_equal(s.raw,s.filtered)

    def test_nyquist(self):
        with self.assertRaises(ValidationError):
            Settings(fs=1000, cutoff=500)

if __name__ == "__main__":
    unittest.main()
