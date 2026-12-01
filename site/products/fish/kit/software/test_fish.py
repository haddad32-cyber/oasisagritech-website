"""Hardware-free tests for the fish monitor. Run: python3 test_fish.py (needs numpy)."""
import csv
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import capture  # noqa: E402
import monitor  # noqa: E402


def write_npy(path, frames):
    np.save(path, np.asarray(frames, dtype=np.uint8))
    return path


class Features(unittest.TestCase):
    def test_still_clip_has_no_movement(self):
        with tempfile.TemporaryDirectory() as d:
            r = monitor.measure(write_npy(Path(d) / "still.npy", [np.full((180, 320), 80)] * 5))
            self.assertEqual(r["moving_fraction"], 0.0)
            self.assertEqual(r["upper_half_activity"], 0.0)

    def test_surface_movement_counts_in_upper_half(self):
        a = np.full((180, 320), 80, dtype=np.uint8)
        b = a.copy()
        b[:90] = 200
        with tempfile.TemporaryDirectory() as d:
            r = monitor.measure(write_npy(Path(d) / "top.npy", [a, b]))
            self.assertAlmostEqual(r["moving_fraction"], 0.5)
            self.assertAlmostEqual(r["upper_half_activity"], 1.0)

    def test_changes_at_threshold_ignored(self):
        a = np.full((10, 10), 100, dtype=np.uint8)
        with tempfile.TemporaryDirectory() as d:
            r = monitor.measure(write_npy(Path(d) / "noise.npy", [a, a + 15]))
            self.assertEqual(r["moving_fraction"], 0.0)

    def test_needs_two_frames(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):
                monitor.measure(write_npy(Path(d) / "one.npy", [np.zeros((10, 10))]))


class Probe(unittest.TestCase):
    OK = "72 01 4b 46 7f ff 0e 10 57 : crc=57 YES\n72 01 4b 46 7f ff 0e 10 57 t=23125\n"

    def test_parse(self):
        self.assertAlmostEqual(capture.parse_ds18b20(self.OK), 23.125)

    def test_crc_failure(self):
        with self.assertRaises(ValueError):
            capture.parse_ds18b20(self.OK.replace("YES", "NO"))

    def test_power_on_value_rejected(self):
        with self.assertRaises(ValueError):
            capture.parse_ds18b20(self.OK.replace("t=23125", "t=85000"))


class Capture(unittest.TestCase):
    def test_capture_once_writes_evaluate_ready_rows(self):
        frames = np.asarray([np.full((18, 32), 50), np.full((18, 32), 200)], dtype=np.uint8)
        with tempfile.TemporaryDirectory() as d:
            cfg = dict(site="farm1", enclosure="tank1", out_dir=d, clip_seconds=1, fps=15, width=32, height=18)

            def fake_recorder(cmd, check):
                self.assertEqual(cmd[0], "rpicam-vid")
                Path(cmd[-1]).write_bytes(b"fake clip")
                np.save(Path(cmd[-1] + ".npy"), frames)

            when = datetime(2026, 5, 1, 7, 30, tzinfo=timezone.utc)
            digest, feats = capture.capture_once(
                cfg, recorder=fake_recorder, measure=lambda p: monitor.measure(Path(str(p) + ".npy")),
                now=when, temp_reader=lambda: 24.5)
            self.assertEqual(feats["moving_fraction"], 1.0)
            with open(Path(d) / "features.csv", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(list(rows[0]), capture.FEATURES)
            self.assertEqual(rows[0]["group"], "farm1-tank1-20260501")
            with open(Path(d) / "field_log.csv", encoding="utf-8") as f:
                log = list(csv.DictReader(f))
            self.assertEqual(log[0]["water_temp_c"], "24.5")
            self.assertEqual(log[0]["sha256"], digest)


if __name__ == "__main__":
    unittest.main(verbosity=2)
