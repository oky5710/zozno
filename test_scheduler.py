from datetime import datetime
from unittest import TestCase
from unittest.mock import patch

import scheduler


class SchedulerTest(TestCase):
    @patch("scheduler.daily.run")
    @patch("scheduler.time.sleep")
    @patch("scheduler.datetime")
    def test_morning_and_late_start(self, clock, sleep, run):
        clock.now.side_effect = [datetime(2026, 12, 18, 8, 59),
                                 datetime(2026, 12, 18, 9),
                                 datetime(2026, 12, 18, 9, 1),
                                 datetime(2026, 12, 19, 14)]
        sleep.side_effect = [None, None, None, StopIteration]
        with self.assertRaises(StopIteration):
            scheduler.serve()
        self.assertEqual(run.call_count, 2)
