"""Deterministic DDS fixture controlled by the browser test's stdin."""
import sys
import time
import rclpy
from sensor_msgs.msg import Imu
from rosgraph_msgs.msg import Clock
from rclpy.qos import QoSProfile,ReliabilityPolicy,DurabilityPolicy,qos_profile_sensor_data

rclpy.init()
node=rclpy.create_node("eie_reference_publisher")
pub=node.create_publisher(Imu,"/phase19/reference",QoSProfile(depth=12,reliability=ReliabilityPolicy.RELIABLE,durability=DurabilityPolicy.TRANSIENT_LOCAL))
clock=node.create_publisher(Clock,"/clock",qos_profile_sensor_data)
print("ready",flush=True)
try:
    for line in sys.stdin:
        i=int(line)
        sec=[1700000000,1700000000,2][i]
        ns=[123456789,133456789,111222333][i]
        c=Clock()
        c.clock.sec=sec
        c.clock.nanosec=ns
        clock.publish(c)
        time.sleep(.15)
        m=Imu()
        m.header.frame_id="imu_link"
        m.header.stamp=c.clock
        m.orientation.w=1.
        if i==2:m.orientation_covariance[0]=-1.
        for j,v in enumerate([m.linear_acceleration,m.angular_velocity]):
            v.x,v.y,v.z=[float(i+3*j+k) for k in (1,2,3)]
        pub.publish(m)
finally:
    node.destroy_node()
    rclpy.shutdown()
