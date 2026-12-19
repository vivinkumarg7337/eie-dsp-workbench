"""Stream MPU6050 accelerometer and gyro data from a Linux I2C bus."""
import argparse
import math
import socket
import struct
import time


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('host', help='IP address of the workbench')
    parser.add_argument('--port', type=int, default=9100)
    parser.add_argument('--bus', type=int, default=1)
    parser.add_argument('--address', type=lambda value: int(value, 0), choices=(0x68, 0x69), default=0x68)
    args = parser.parse_args()
    from smbus2 import SMBus
    with SMBus(args.bus) as bus, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        address = args.address
        if bus.read_byte_data(address, 0x75) != 0x68:
            raise SystemExit('Check MPU6050 identity and bus selection')
        bus.write_byte_data(address, 0x6B, 1)
        time.sleep(.1)
        for register, value in [(0x1A, 3), (0x19, 9), (0x1B, 0), (0x1C, 0)]:
            bus.write_byte_data(address, register, value)
        start = time.monotonic_ns()
        seq = 0
        while True:
            deadline = start + seq * 10_000_000
            time.sleep(max(0, deadline - time.monotonic_ns()) / 1e9)
            elapsed = time.monotonic_ns() - start
            seq = max(seq, elapsed // 10_000_000)
            data = bytes(bus.read_i2c_block_data(address, 0x3B, 14))
            values = struct.unpack('>7h', data)
            acc = [x * 9.80665 / 16384 for x in values[:3]]
            gyro = [math.radians(x / 131) for x in values[4:]]
            row = [seq % 2**32, (elapsed // 1000) % 2**32, *acc, *gyro]
            sock.sendto((','.join(map(str, row)) + '\n').encode(), (args.host, args.port))
            seq += 1


if __name__ == '__main__':
    main()
