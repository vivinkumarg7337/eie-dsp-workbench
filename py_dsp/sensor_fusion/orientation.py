import numpy as np
from scipy.spatial.transform import Rotation
from pydantic import Field
from py_dsp.analysis.lab import Parameters, metric, plot, result, trace


class Imu(Parameters):
    amplitude: float = Field(25, ge=0, le=50, title="Tilt amplitude (°)")
    bias: float = Field(2, ge=-10, le=10, title="Gyro bias (°/s)")
    correction: float = Field(.035, ge=0, le=1, title="Gravity correction")
    calibrate: bool = Field(True, title="Calibrate stationary gyro")


def run(c):
    fs = 100
    t = np.arange(801)/fs
    moving = np.maximum(t-1,0)
    truth = np.column_stack((c.amplitude*np.sin(2.4*moving), .6*c.amplitude*np.sin(1.3*moving), 12*moving))
    rotations = Rotation.from_euler("xyz", truth, degrees=True)
    gyro = np.zeros_like(truth)
    gyro[1:] = (rotations[:-1].inv()*rotations[1:]).as_rotvec()*fs
    rng = np.random.default_rng(42)
    gyro += np.deg2rad(c.bias + rng.normal(0,.18,gyro.shape))
    acc = rotations.inv().apply([0,0,1]) + rng.normal(0,.015,gyro.shape)
    estimate,quat,bias = fuse(t,acc,gyro,c.correction,c.calibrate)
    err = np.sqrt(np.mean((estimate-truth)**2,axis=0))
    # Independent encoder model on the yaw shaft, 1024 counts per revolution.
    counts = np.rint(truth[:,2]*1024/360)
    encoder_rate = np.diff(counts[::10])*60/1024/.1
    return result("Six-axis simulation at 100 Hz. The first second is stationary. Gravity corrects tilt; yaw depends on integrated gyro rate.",
                  [metric("Roll RMSE",err[0],"°"),metric("Pitch RMSE",err[1],"°"),metric("Yaw RMSE",err[2],"°"),metric("Estimated Z bias",np.rad2deg(bias[2]),"°/s")],
                  [plot("Tilt estimate","Time (s)","Angle (°)",trace("Roll",t,estimate[:,0]),trace("True roll",t,truth[:,0]),trace("Pitch",t,estimate[:,1])),
                   plot("Heading","Time (s)","Yaw (°)",trace("Gyro fusion",t,estimate[:,2]),trace("Reference",t,truth[:,2])),
                   plot("Unit quaternion","Time (s)","Component",*[trace(n,t,quat[:,i]) for i,n in enumerate("xyzw")]),
                   plot("Shaft encoder","Time (s)","Speed (rpm)",trace("100 ms count difference",t[10::10],encoder_rate))], pose=pose(t,quat))


def fuse(t,acc,gyro,correction,calibrate):
    bias = gyro[t<1].mean(axis=0) if calibrate else np.zeros(3)
    q = Rotation.identity()
    estimate = np.zeros_like(gyro)
    quat = np.zeros((len(t),4))
    for k in range(len(t)):
        if k:
            q = q*Rotation.from_rotvec((gyro[k]-bias)*(t[k]-t[k-1]))
        length = np.linalg.norm(acc[k])
        gravity = acc[k]/length if length>1e-8 else np.zeros(3)
        predicted = q.inv().apply([0,0,1])
        q = q*Rotation.from_rotvec(correction*np.cross(gravity,predicted))
        quat[k] = q.as_quat()
        estimate[k] = q.as_euler("xyz",degrees=True)
    return estimate,quat,bias


def pose(t,quat):
    index=np.linspace(0,len(t)-1,min(180,len(t)),dtype=int)
    return dict(seconds=t[index].tolist(),quaternions=quat[index].tolist())


def measured(c,t,acc,gyro_dps):
    if not 3<=len(t)<=5000 or not np.isfinite(np.column_stack((t,acc,gyro_dps))).all():
        raise ValueError("Use 3–5000 finite six-axis measurements.")
    t=t-t[0]
    if np.any(np.diff(t)<=0) or np.any(np.diff(t)>0.25):
        raise ValueError("Times must increase with no gap above 250 ms.")
    if c.calibrate and t[-1]<1:
        raise ValueError("Calibration needs at least one stationary second at the start.")
    estimate,quat,bias=fuse(t,acc,np.deg2rad(gyro_dps),c.correction,c.calibrate)
    return result("Imported IMU in g and °/s. The estimator starts level at zero heading. Calibration assumes the first second is stationary; yaw has no absolute reference.",
        [metric("Roll",estimate[-1,0],"°"),metric("Pitch",estimate[-1,1],"°"),metric("Relative yaw",estimate[-1,2],"°"),metric("Samples",len(t))],
        [plot("Fused angles","Time (s)","Angle (°)",*[trace(n,t,estimate[:,i]) for i,n in enumerate(["Roll","Pitch","Yaw"])]),
         plot("Accelerometer","Time (s)","Acceleration (g)",*[trace(n,t,acc[:,i]) for i,n in enumerate("XYZ")]),
         plot("Unit quaternion","Time (s)","Component",*[trace(n,t,quat[:,i]) for i,n in enumerate("xyzw")])],pose=pose(t,quat))
