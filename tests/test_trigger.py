import unittest
from backend.pipeline.trigger import SingleShot, TriggerSpec


class TriggerTests(unittest.TestCase):
    def test_gap_discards_partial_posttrigger_and_refills_history(self):
        shot = SingleShot(TriggerSpec(edge="rising", level=0, pre=1, post=2))
        rows = [(i, i/1000, value, value, int(i==3)) for i, value in
                enumerate([-1, 1, 2, -2, -1, 1, 2, 3])]
        self.assertIsNone(shot.feed(rows[:3]))
        self.assertEqual(shot.feed(rows[3:]), rows[4:])

    def test_immediate_capture_requires_a_previous_sample(self):
        shot = SingleShot(TriggerSpec(edge="falling", level=0, pre=0, post=0))
        samples = [(i, i/1000, value, value, 0) for i,value in enumerate([0, 1, 0])]
        self.assertEqual(shot.feed(samples), samples[-1:])
