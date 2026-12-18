import asyncio
import struct
from unittest import IsolatedAsyncioTestCase

from acquisition.instruments.network import Instrument, Receiver


class FakeWriter:
    def write(self,data):
        self.request=data

    async def drain(self):
        pass


class InstrumentTests(IsolatedAsyncioTestCase):
    def receiver(self):
        cfg=Instrument(host="localhost",port=502,calibration=[{},{}])
        receiver=Receiver("daq",cfg,15)
        receiver.reader=asyncio.StreamReader()
        receiver.writer=FakeWriter()
        return receiver

    async def test_unsigned_input_registers(self):
        receiver=self.receiver()
        receiver.reader.feed_data(struct.pack(">HHHBBBHH",0,0,7,1,4,4,65535,32768))
        scans=receiver.scans()
        try:
            block=await anext(scans)
            self.assertEqual(block[0][-1],(65535,32768))
            self.assertEqual(receiver.writer.request,struct.pack(">HHHBBHH",0,0,6,1,4,0,2))
        finally:
            await scans.aclose()

    async def test_modbus_integrity_and_disconnect(self):
        for data,message in [
            (struct.pack(">HHHB",1,0,7,1),"transaction"),
            (struct.pack(">HHHBBB",0,0,3,1,132,2),"exception 2"),
            (struct.pack(">HHHBBB",0,0,3,1,4,0),"response"),
            (b"\x00\x00","disconnected")
        ]:
            receiver=self.receiver()
            receiver.reader.feed_data(data)
            receiver.reader.feed_eof()
            with self.assertRaisesRegex(ValueError,message):
                await anext(receiver.scans())

    async def test_invalid_rates_and_addresses(self):
        cfg=Instrument(host="localhost",port=1234,calibration=[{},{}])
        with self.assertRaisesRegex(ValueError,"dividing"):
            Receiver("sdr",cfg,333)
        with self.assertRaisesRegex(ValueError,"register range"):
            Receiver("daq",cfg.model_copy(update={"address":65535}),100)
