import unittest

import numpy as np

from backend.pipeline.shot_analysis import imu_pair_spectrum, transfer_bins


class ShotPairTest(unittest.TestCase):
    def test_independent_noise_has_low_coherence(self):
        rng = np.random.default_rng(41)
        x, y = rng.normal(size=(2,4096))
        pair = imu_pair_spectrum(np.arange(4096)*1000,x,y,128)
        self.assertLess(np.mean(pair["coherence"][1:-1]),0.06)

    def test_timing_gap_and_silent_response(self):
        t = np.arange(128)*1000
        pair = imu_pair_spectrum(t,np.sin(t),np.ones(128),64)
        self.assertTrue(all(v is None for v in pair["phase"]+pair["coherence"]))
        t[64:] += 2000
        self.assertIn("discontinuous",imu_pair_spectrum(t,np.sin(t),np.cos(t),64)["notice"])

    def test_delay_stays_inside_supported_bands(self):
        f = np.arange(8)*10.
        xx = np.ones(8)
        xx[4] = 0
        h = 2*np.exp(-2j*np.pi*f*.005)
        coherence = np.array([1,1,1,0,1,1,0,1])
        rows = transfer_bins(f, h*xx, xx, coherence)
        np.testing.assert_allclose([row[5] for row in rows[:3]], 5)
        self.assertEqual(rows[4][1:], [None]*5)
        for k in (3,5,6,7):
            self.assertIsNone(rows[k][5])
        self.assertIsNotNone(rows[5][4])
        self.assertIsNone(rows[6][4])
