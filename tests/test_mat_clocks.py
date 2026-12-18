from io import BytesIO
from unittest import TestCase

import numpy as np
from scipy.io import savemat

from backend.api.imu_mat import AXES, import_take, integers, read_file


class MatClocks(TestCase):
    def test_seconds_and_milliseconds(self):
        self.assertEqual(integers(np.array([0,0.010001]),1_000_000),[0,10001])
        self.assertEqual(integers(np.array([1,20]),1000),[1000,20000])
        with self.assertRaises(ValueError):
            integers(np.array([0.0000005]),1_000_000)

    def test_external_units_and_mismatched_lengths(self):
        buf=BytesIO()
        units=["g"]*3+["deg/s"]*3
        savemat(buf,dict(channel_names=np.array(AXES,dtype=object),channel_units=np.array(units,dtype=object),
                         motion=np.ones((4,6)),ticks=np.array([1,2,3])))
        buf.seek(0)
        self.assertEqual(read_file(buf)[2]["units"],units)
        buf.seek(0)
        fields=[dict(name=name,unit=unit,ref=["motion",i]) for i,(name,unit) in enumerate(zip(AXES,units))]
        with self.assertRaisesRegex(ValueError,"lengths differ"):
            import_take(buf,dict(channels=fields,time=["ticks",0],timeUnit="ms"))
