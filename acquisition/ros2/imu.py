"""Optional ROS 2 adapter; each recorder owns its DDS participant and executor."""
import math
import queue
import threading
import time
from uuid import uuid4

import rclpy
from rclpy.context import Context
from rclpy.executors import SingleThreadedExecutor
from rclpy.qos import QoSProfile, ReliabilityPolicy, DurabilityPolicy, qos_profile_sensor_data
from rosgraph_msgs.msg import Clock
from sensor_msgs.msg import Imu


class Participant:
    def __init__(self):
        self.context = Context()
        self.context.init(args=[])
        self.node = rclpy.create_node("eie_imu_"+uuid4().hex[:12], context=self.context)
        self.executor = SingleThreadedExecutor(context=self.context)
        self.executor.add_node(self.node)

    def close(self):
        self.executor.shutdown()
        self.node.destroy_node()
        self.context.shutdown()


def discover():
    p = Participant()
    try:
        time.sleep(1)
        return sorted(name for name, types in p.node.get_topic_names_and_types()
                      if "sensor_msgs/msg/Imu" in types)
    finally:
        p.close()


class Recorder(Participant):
    def __init__(self, config):
        topic = config.get("topic","")
        rel = config.get("reliability")
        dur = config.get("durability")
        depth = config.get("depth")
        if not topic.startswith("/") or rel not in ("best_effort","reliable") or dur not in ("volatile","transient_local") or type(depth) is not int or not 1<=depth<=1000:
            raise ValueError("Invalid ROS topic or QoS")
        super().__init__()
        try:
            self.settings = dict(topic=topic,reliability=rel,durability=dur,depth=depth)
            qos = QoSProfile(depth=depth,reliability=ReliabilityPolicy[rel.upper()],durability=DurabilityPolicy[dur.upper()])
            self.messages = queue.Queue(maxsize=4096)
            self.sequence = self.invalid = self.dropped = 0
            self.clock = None
            self.node.create_subscription(Clock,"/clock",self.clock_update,qos_profile_sensor_data)
            self.sub = self.node.create_subscription(Imu,topic,self.record,qos)
            self.thread = threading.Thread(target=self.executor.spin,daemon=True)
            self.thread.start()
        except Exception as exc:
            super().close()
            raise ValueError("Cannot subscribe to ROS topic") from exc

    def clock_update(self,msg):
        self.clock=(msg.clock.sec,msg.clock.nanosec)

    def record(self,msg):
        seq=self.sequence
        self.sequence+=1
        axes=[getattr(v,k) for v in (msg.linear_acceleration,msg.angular_velocity) for k in "xyz"]
        if not all(map(math.isfinite,axes)) or msg.linear_acceleration_covariance[0]==-1 or msg.angular_velocity_covariance[0]==-1:
            self.invalid+=1
            return
        q=[getattr(msg.orientation,k) for k in "xyzw"]
        if msg.orientation_covariance[0]==-1 or not all(map(math.isfinite,q)) or not any(q):
            q=[None]*4
        stamp=msg.header.stamp
        try:
            self.messages.put_nowait((seq,time.time_ns()//1000,axes,(stamp.sec,stamp.nanosec,msg.header.frame_id,*q,*(self.clock or (None,None)))))
        except queue.Full:
            self.dropped+=1

    def drain(self):
        for _ in range(256):
            try:
                yield self.messages.get_nowait()
            except queue.Empty:
                break

    def report(self):
        return dict(matched=self.sub.get_publisher_count(),invalid=self.invalid,dropped=self.dropped,clock=self.clock)

    def close(self):
        self.executor.shutdown()
        self.thread.join()
        self.node.destroy_node()
        self.context.shutdown()
