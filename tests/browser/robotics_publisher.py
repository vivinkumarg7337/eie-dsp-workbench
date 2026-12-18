"""Paired robot IMU and motor IMU reference experiment on real DDS and MQTT."""
import math
import sys
import time

import rclpy
from sensor_msgs.msg import Imu
from paho.mqtt import client as mqtt

rclpy.init()
node=rclpy.create_node("eie_robotics_fixture")
ros=node.create_publisher(Imu,"/robot/imu",10)
client=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
client.connect("127.0.0.1",int(sys.argv[1]))
client.loop_start()
print("ready",flush=True)
try:
    if sys.stdin.readline().strip()=="capture":
        for i in range(192):
            t=i/100
            x=math.sin(2*math.pi*4.6875*t)
            m=Imu()
            m.header.stamp.sec=10+i//100
            m.header.stamp.nanosec=(i%100)*10000000
            m.header.frame_id="robot_base"
            m.orientation_covariance[0]=-1.
            m.linear_acceleration.x=x
            ros.publish(m)
            if i%2==0:
                j=i//2
                tick=500000+j*20002+(1 if j==32 else 0)
                client.publish("sensors/motor",f"{j},{tick},{2*x},0,0,0,0,0",qos=1).wait_for_publish(2)
            time.sleep(.01)
        print("sent",flush=True)
    sys.stdin.readline()
finally:
    client.disconnect()
    client.loop_stop()
    node.destroy_node()
    rclpy.shutdown()
