"""Hardware-free tests for the poultry sound monitor. Run: python3 test_chicken.py (needs numpy)."""
import csv
import math
import sys
import tempfile
import unittest
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import capture  # noqa: E402
import monitor  # noqa: E402


def write_wav(path, samples, rate=8000, channels=1, width=2):
    data = np.clip(np.asarray(samples) * 32768, -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.setframerate(rate)
        w.writeframes(data.tobytes())
    return path


class Features(unittest.TestCase):
    def test_sine_rms_and_crossings(self):
        rate = 8000
        t = np.arange(rate * 2) / rate
        with tempfile.TemporaryDirectory() as d:
            r = monitor.measure(write_wav(Path(d) / "s.wav", 0.5 * np.sin(2 * np.pi * 100 * t + 0.1), rate))
        self.assertAlmostEqual(r["rms"], 0.5 / math.sqrt(2), places=3)
        self.assertAlmostEqual(r["crossings_per_second"], 200, delta=2)
        self.assertEqual(r["clipped_fraction"], 0)

    def test_crossings_counted_across_chunk_boundary(self):
        rate = 4
        samples = [0.1, 0.1, 0.1, 0.1, -0.1, -0.1, -0.1, -0.1]  # one crossing exactly at the 1 s chunk edge
        with tempfile.TemporaryDirectory() as d:
            r = monitor.measure(write_wav(Path(d) / "b.wav", samples, rate))
        self.assertAlmostEqual(r["crossings_per_second"], 1 * rate / 8)

    def test_clipping_detected(self):
        with tempfile.TemporaryDirectory() as d:
            r = monitor.measure(write_wav(Path(d) / "c.wav", [1.0, -1.0, 1.0, 0.0], 4))
        self.assertAlmostEqual(r["clipped_fraction"], 0.75)  # +1.0 -> 32767 and -1.0 -> -32768 both clip

    def test_rejects_stereo(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "st.wav"
            with wave.open(str(p), "wb") as w:
                w.setnchannels(2); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b"\0" * 400)
            with self.assertRaises(ValueError):
                monitor.measure(p)


class Capture(unittest.TestCase):
    def test_capture_once(self):
        with tempfile.TemporaryDirectory() as d:
            cfg = dict(site="farm1", enclosure="barn1", out_dir=d, clip_seconds=1, rate=8000, alsa_device="plughw:1,0")

            def fake_recorder(cmd, check):
                self.assertEqual(cmd[:2], ["arecord", "-q"])
                self.assertIn("S16_LE", cmd)
                write_wav(cmd[-1], 0.2 * np.sin(np.arange(8000) / 3), 8000)

            when = datetime(2026, 6, 2, 5, 0, tzinfo=timezone.utc)
            digest, feats = capture.capture_once(cfg, recorder=fake_recorder, now=when, climate=lambda: (31.2, 64.0))
            self.assertGreater(feats["rms"], 0.1)
            with open(Path(d) / "features.csv", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(list(rows[0]), capture.FEATURES)
            self.assertEqual(rows[0]["group"], "farm1-barn1-20260602")
            with open(Path(d) / "field_log.csv", encoding="utf-8") as f:
                log = list(csv.DictReader(f))
            self.assertEqual(log[0]["air_temp_c"], "31.2")
            self.assertEqual(log[0]["sha256"], digest)


if __name__ == "__main__":
    unittest.main(verbosity=2)
