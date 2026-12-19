from datetime import date
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest.mock import patch
from subprocess import CompletedProcess

import daily


class DailyTest(unittest.TestCase):
    def test_schedule(self):
        config = plistlib.loads(plistlib.dumps(daily.agent(9, 30)))
        self.assertEqual(config["StartCalendarInterval"], {"Hour":9, "Minute":30})
        self.assertTrue(Path(config["ProgramArguments"][0]).is_absolute())
        self.assertNotIn("EnvironmentVariables", config)

    @patch("daily.subprocess.run")
    def test_retry_failed_only(self, call):
        success = CompletedProcess([], 0)
        call.side_effect = [success, CompletedProcess([], 1, stderr="하위 코드 463"),
                            success, success, success, success]
        with tempfile.TemporaryDirectory() as tmp:
            day = date(2026, 12, 21)
            root = Path(tmp)
            self.assertEqual(daily.run_jobs(day, root), ["instagram"])
            self.assertEqual(daily.run_jobs(day, root), [])
            self.assertEqual(daily.run_jobs(day, root), [])
            self.assertEqual([c.args[0][3] for c in call.call_args_list],
                             ["collect", "instagram", "youtube-search", "snapshot", "instagram", "snapshot"])

    @patch("daily.subprocess.run")
    def test_search_failure_falls_back_to_views(self, call):
        success = CompletedProcess([], 0)
        call.side_effect = [success, success, CompletedProcess([], 1, stderr="quota"), success, success]
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(daily.run_jobs(date(2026, 12, 22), Path(tmp)), ["discovery"])
            self.assertEqual(call.call_args_list[-2].args[0][3], "youtube-views")

    @patch("daily.subprocess.run")
    def test_retry_snapshot_without_collection(self, call):
        success = CompletedProcess([], 0)
        call.side_effect = [success] * 3 + [CompletedProcess([], 1, stderr="error"), success]
        with tempfile.TemporaryDirectory() as tmp:
            day, root = date(2026, 12, 21), Path(tmp)
            self.assertEqual(daily.run_jobs(day, root), ["snapshot"])
            self.assertEqual(daily.run_jobs(day, root), [])
            self.assertEqual(daily.run_jobs(day, root), [])
            self.assertEqual([c.args[0][3] for c in call.call_args_list],
                             ["collect", "instagram", "youtube-search", "snapshot", "snapshot"])
