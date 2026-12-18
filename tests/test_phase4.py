import base64
import io
import os
import tempfile
import unittest
from unittest.mock import patch
from uuid import UUID
import numpy as np
from fastapi import HTTPException
from scipy.io import wavfile
from backend.api.labs import vibration_take
from backend.recorder.library import Take
from backend.pipeline.stream import Settings
from py_dsp.audio import laboratory as audio
from py_dsp.communication import modem
from py_dsp.control import feedback
from py_dsp.sensor_fusion import orientation
from py_dsp.vibration import rotor


def metrics(r):
    return {m["name"]:m["value"] for m in r["metrics"]}


class EngineeringTests(unittest.TestCase):
    def test_quaternion_and_stationary_calibration(self):
        config=orientation.Imu(amplitude=0,bias=4)
        data=orientation.run(config)
        quat=np.array([s["y"] for s in data["plots"][2]["series"]])
        np.testing.assert_allclose(np.sum(quat**2,axis=0),1,atol=1e-12)
        calibrated=metrics(data)
        self.assertAlmostEqual(calibrated["Estimated Z bias"],4,delta=.1)
        self.assertLess(calibrated["Yaw RMSE"],.2)
        raw=metrics(orientation.run(config.model_copy(update={"calibrate":False})))
        self.assertGreater(raw["Yaw RMSE"],3)

    def test_measured_imu_yaw_and_gap(self):
        t=np.arange(201)/100
        acc=np.tile([0.,0.,1.],(len(t),1))
        gyro=np.tile([0.,0.,30.],(len(t),1))
        config=orientation.Imu(calibrate=False)
        data=orientation.measured(config,t,acc,gyro)
        self.assertAlmostEqual(metrics(data)["Relative yaw"],60)
        with self.assertRaises(ValueError):
            orientation.measured(config,t*100,acc,gyro)

    def test_control_stability_and_dc_limit(self):
        p=feedback.run(feedback.Control(wn=4,damping=1,kp=2,ki=0,kd=0))
        self.assertAlmostEqual(metrics(p)["DC step limit"],2/3)
        self.assertAlmostEqual(p["plots"][0]["series"][0]["y"][-1],2/3,places=6)
        unstable=feedback.run(feedback.Control(wn=1,damping=.05,kp=.1,ki=4,kd=0))
        self.assertEqual(metrics(unstable)["Stability"],"Unstable")
        self.assertEqual(metrics(unstable)["DC step limit"],"Undefined")

    def test_digital_links_and_analog_recovery(self):
        for scheme in ("BPSK","QPSK","16-QAM","8-PSK","2-ASK","2-FSK"):
            for snr,expect_errors in [(50,False),(-5,True)]:
                with self.subTest(scheme=scheme,snr=snr):
                    measurements=metrics(modem.run(modem.Link(scheme=scheme,snr=snr)))
                    self.assertEqual(measurements["Bit errors"]>0,expect_errors)
        for scheme in ("AM","FM","PM"):
            self.assertLess(metrics(modem.run(modem.Link(scheme=scheme,snr=50)))["Message RMSE"],.02)

    def test_vibration_frequency_rms_and_recording_gaps(self):
        fs=2000
        t=np.arange(4000)/fs
        x=2*np.sin(2*np.pi*30*t)
        measured=metrics(rotor.run(rotor.Rotor(rpm=1800),x,fs))
        self.assertAlmostEqual(measured["Estimated speed"],1800)
        self.assertAlmostEqual(measured["AC RMS"],np.sqrt(2))
        self.assertAlmostEqual(measured["Kurtosis"],1.5)
        with tempfile.TemporaryDirectory() as tmp,patch.dict(os.environ,EIE_RECORDINGS_DIR=tmp):
            take=Take(Settings())
            try:
                take.append([(i,float(t[i]),float(x[i]),float(x[i]),0) for i in range(len(t))])
                self.assertAlmostEqual(metrics(vibration_take(UUID(take.key),rotor.Rotor()))["Estimated speed"],1800,places=5)
                take.append([(4005,2.0025,0.,0.,5)])
                with self.assertRaises(HTTPException) as ctx:
                    vibration_take(UUID(take.key),rotor.Rotor())
                self.assertEqual(ctx.exception.status_code,422)
            finally:
                take.close()

    def test_audio_identity_and_eq_gain(self):
        fs=16000
        x=.2*np.sin(2*np.pi*1000*np.arange(8000)/fs)
        for gain in (0,6):
            data=audio.run(audio.Audio(center=1000,gain=gain,reduction=0),x,fs)
            rate,pcm=wavfile.read(io.BytesIO(base64.b64decode(data["wav"])))
            self.assertEqual(rate,fs)
            y=pcm/32767
            self.assertAlmostEqual(20*np.log10(np.linalg.norm(y[500:])/np.linalg.norm(x[500:])),gain,places=2)
            if gain==0:
                np.testing.assert_allclose(y,x,atol=2e-5)
        with self.assertRaises(ValueError):
            audio.run(audio.Audio(),np.array([np.nan]*512))
