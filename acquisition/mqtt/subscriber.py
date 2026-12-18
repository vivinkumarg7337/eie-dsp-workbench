"""One reconnecting MQTT subscription per Devices capture session."""
import json
import queue
import time
from paho.mqtt import client as mqtt


class Subscriber:
    def __init__(self, config, channels):
        host=config.get("host","").strip()
        topic=config.get("topic","").strip()
        port=config.get("brokerPort")
        if not host or not topic or any(c in topic for c in "+#\0") or type(port) is not int or not 1<=port<=65535:
            raise ValueError("Enter a broker host, valid port and exact device topic")
        fields=config.get("fields","").split(",")
        self.fields=[f.strip() for f in fields] if any(fields) else ["seq","time_us",*channels]
        if len(self.fields)!=len(channels)+2 or len(set(self.fields))!=len(self.fields) or not all(self.fields):
            raise ValueError("JSON mapping requires one unique field per packet column")
        self.settings=dict(host=host,port=port,topic=topic,tls=config.get("tls") is True,fields=self.fields)
        self.topic=topic
        self.messages=queue.Queue(maxsize=4096)
        self.state="Connecting"
        self.retained=self.dropped=self.duplicates=self.invalid=0
        self.preview=""
        self.client=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        if self.settings["tls"]:
            self.client.tls_set()
        if config.get("username"):
            self.client.username_pw_set(config["username"],config.get("password",""))
        self.client.on_connect=self.connected
        self.client.on_connect_fail=lambda *_:setattr(self,"state","Reconnecting")
        self.client.on_disconnect=lambda *_:setattr(self,"state","Reconnecting")
        self.client.on_subscribe=lambda client,user,mid,codes,props:setattr(self,"state","Subscription rejected" if any(c.is_failure for c in codes) else "Subscribed")
        self.client.on_message=self.received
        self.client.reconnect_delay_set(1,10)
        self.client.connect_async(host,port,keepalive=15)
        self.client.loop_start()

    def connected(self,client,user,flags,reason,props):
        if reason.is_failure:
            self.state=str(reason)
        else:
            self.state="Subscribing"
            client.subscribe(self.topic,qos=1)

    def received(self,client,user,msg):
        arrival=time.time_ns()//1000
        if msg.retain:
            self.retained+=1
            return
        if len(msg.payload)>4096:
            self.invalid+=1
            return
        self.preview=msg.payload[:256].decode(errors="replace")
        try:
            payload=msg.payload
            if payload.lstrip().startswith(b"{"):
                packet=json.loads(payload)
                values=[packet[k] for k in self.fields]
                if any(type(v) not in (float,int) for v in values):
                    raise ValueError()
                payload=",".join(map(str,values)).encode()
            self.messages.put_nowait((payload,arrival))
        except (KeyError,ValueError,UnicodeError):
            self.invalid+=1
        except queue.Full:
            self.dropped+=1

    def drain(self):
        for _ in range(256):
            try:
                yield self.messages.get_nowait()
            except queue.Empty:
                return

    def report(self):
        return dict(state=self.state,retained=self.retained,duplicates=self.duplicates,dropped=self.dropped,invalid=self.invalid,preview=self.preview)

    def close(self):
        self.client.disconnect()
        self.client.loop_stop()
