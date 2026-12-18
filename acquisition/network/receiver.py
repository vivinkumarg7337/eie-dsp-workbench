import os
import socket
from acquisition.serial.device import PacketDecoder


class NetworkSource(PacketDecoder):
    """Receive sensor packets on a configured local interface; one TCP peer per run."""
    def __init__(self,transport,port,channel=0):
        super().__init__(channel)
        self.udp=transport=="udp"
        self.peer=None
        self.sock=socket.socket(socket.AF_INET,socket.SOCK_DGRAM if self.udp else socket.SOCK_STREAM)
        try:
            self.sock.setblocking(False)
            self.sock.bind((os.getenv("EIE_SENSOR_BIND","127.0.0.1"),port))
            if not self.udp:
                self.sock.listen(1)
        except BaseException:
            self.sock.close()
            raise

    def read(self):
        try:
            if self.udp:
                rows=[]
                for _ in range(64):
                    try:
                        data,addr=self.sock.recvfrom(65535)
                    except BlockingIOError:
                        break
                    if self.peer is None:
                        self.peer=addr
                    if self.peer==addr:
                        rows.extend(self.decode(data.rstrip(b"\r\n")+b"\n"))
                return rows
            if self.peer is None:
                self.peer,_=self.sock.accept()
                self.peer.setblocking(False)
            data=self.peer.recv(65536)
            if not data:
                raise OSError("Sensor disconnected. Reconnect for a new run.")
            return self.decode(data)
        except BlockingIOError:
            return []

    def close(self):
        if not self.udp and self.peer:
            self.peer.close()
        self.sock.close()
