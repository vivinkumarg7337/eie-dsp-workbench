import asyncio
import csv
import io
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from pydantic import ValidationError

from backend.pipeline.stream import Settings, Stream
from backend.recorder.library import csv_chunks, path_for, recordings
from backend.websocket.session import LabSession


class PipelineTests(unittest.TestCase):
    def test_order_and_empty_chain(self):
        blocks = [dict(kind="gain", value=2), dict(kind="offset", value=3)]
        sample = np.array([-1., 2.])
        for chain, expected in [(blocks, [1, 7]), (blocks[::-1], [4, 10]), ([], sample)]:
            stream = Stream(Settings(blocks=chain))
            np.testing.assert_array_equal(stream.feed(sample), expected)

    def test_invalid_chain(self):
        with self.assertRaises(ValidationError):
            Settings(blocks=[dict(kind="filter")]*2)
        with self.assertRaises(ValidationError):
            Settings(blocks=[dict(kind="offset")]*13)


@unittest.skipUnless(os.name == "posix", "POSIX pseudo-terminal test")
class SerialRecordingTests(unittest.TestCase):
    def read_until(self, session, count):
        deadline = time.monotonic()+1
        while session.serial.received < count and time.monotonic() < deadline:
            session.read_board()
            time.sleep(.001)
        self.assertEqual(session.serial.received,count)

    def test_real_tty_for_each_board(self):
        import pty
        for board in ["esp32","stm32"]:
            with self.subTest(board=board), tempfile.TemporaryDirectory() as tmp:
                master, slave = pty.openpty()
                port = os.ttyname(slave)
                try:
                    with patch.dict(os.environ, EIE_SERIAL_PORT=port, EIE_RECORDINGS_DIR=tmp):
                        sess = LabSession(Settings(source=board, port=port, blocks=[dict(kind="gain",value=2)]))
                        try:
                            sess.command('{"action":"record_start"}')
                            key = sess.take.key
                            os.write(master, b"4294967294,4294967000,")
                            self.assertFalse(sess.read_board())
                            os.write(master,b"1.5\n4294967295,704,2\nbad packet\n1,2704,-3\n")
                            sess.command('{"action":"pause"}')
                            self.read_until(sess,3)
                            self.assertEqual((sess.serial.invalid,sess.serial.missing),(1,1))
                            self.assertEqual(len(sess.stream.raw),1)
                            self.assertEqual(sess.take.count,3)
                            sess.command('{"action":"record_stop"}')
                        finally:
                            sess.close()
                        self.assertEqual(recordings()[0]["samples"],3)
                        rows=list(csv.DictReader(io.StringIO("".join(csv_chunks(path_for(key))))))
                        self.assertEqual([float(r["output"]) for r in rows],[3,4,-6])
                        self.assertEqual([int(r["missing_before"]) for r in rows],[0,0,1])
                        self.assertAlmostEqual(float(rows[2]["time_s"])-float(rows[0]["time_s"]),0.003)
                        # Port ownership is released after session close.
                        reconnect = LabSession(Settings(source=board,port=port))
                        reconnect.close()
                finally:
                    os.close(master)
                    os.close(slave)

    def test_disconnect_flushes_committed_samples(self):
        import pty
        master, slave = pty.openpty()
        port=os.ttyname(slave)
        try:
            with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,EIE_SERIAL_PORT=port,EIE_RECORDINGS_DIR=tmp):
                sess=LabSession(Settings(source='stm32',port=port))
                try:
                    sess.command('{"action":"record_start"}')
                    os.write(master,b"1,1000,10\n")
                    self.read_until(sess,1)
                    os.close(master)
                    master=None
                    with self.assertRaises(OSError):
                        sess.read_board()
                finally:
                    sess.close()
                self.assertEqual(recordings()[0]['samples'],1)
        finally:
            if master is not None:
                os.close(master)
            os.close(slave)


if __name__ == "__main__":
    unittest.main()
