"""Hardware-free tests for the PTADSP node collector.
Run: python3 test_collector.py   (needs numpy)"""
import sqlite3
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "bench"))

import collector  # noqa: E402
import ptadsp  # noqa: E402

T0 = datetime(2026, 3, 1, 6, 0, tzinfo=timezone.utc)


class Rules(unittest.TestCase):
    def test_hot_metric_uses_hottest_pixels(self):
        frame = [20.0] * 95 + [40.0] * 5
        self.assertAlmostEqual(collector.hot_metric(frame, 0.05), 40.0)

    def test_hot_metric_rejects_empty(self):
        with self.assertRaises(ValueError):
            collector.hot_metric([])

    def test_motion_fraction(self):
        a = [[0, 0], [0, 0]]
        b = [[100, 0], [0, 10]]
        self.assertAlmostEqual(collector.motion_fraction(a, b), 0.25)

    def test_thermal_rule_waits_for_baseline(self):
        rule = collector.ThermalRule(1.0, collector.RollingBaseline(minimum=3))
        self.assertEqual(rule.flag(99), 0)
        for v in (30, 30.2, 29.8):
            rule.baseline.add(v)
        self.assertEqual(rule.flag(30.5), 0)
        self.assertEqual(rule.flag(31.1), 1)

    def test_behavior_rule_detects_drop(self):
        rule = collector.BehaviorRule(3.0, 0.002, collector.RollingBaseline(minimum=3))
        for v in (0.10, 0.11, 0.105):
            rule.baseline.add(v)
        self.assertEqual(rule.flag(0.104), 0)
        self.assertEqual(rule.flag(0.02), 1)


class Aggregation(unittest.TestCase):
    def make(self, expires=date(2030, 1, 1)):
        return collector.MinuteAggregator("EG-FARM-T001", "EG-GROUP-G001", expires)

    def test_row_matches_bench_contract(self):
        agg = self.make()
        agg.add_thermal([25.0] * 768)
        agg.add_motion(0.1)
        agg.add_env(26.0, 50.0)
        row = agg.finalize(T0)
        self.assertEqual(list(row), collector.FIELDS)
        ptadsp.parse({k: str(v) for k, v in row.items()})  # raises if the bench would reject it

    def test_missing_channel_marks_sensor_fault(self):
        agg = self.make()
        agg.add_thermal([25.0] * 768)
        agg.add_env(26.0, 50.0)
        self.assertEqual(agg.finalize(T0)["sensor_ok"], 0)

    def test_error_marks_sensor_fault(self):
        agg = self.make()
        agg.add_thermal([25.0] * 768); agg.add_motion(0.1); agg.add_env(26, 50); agg.add_error()
        self.assertEqual(agg.finalize(T0)["sensor_ok"], 0)

    def test_expired_calibration(self):
        agg = self.make(expires=date(2026, 2, 1))
        agg.add_thermal([25.0] * 768); agg.add_motion(0.1); agg.add_env(26, 50)
        self.assertEqual(agg.finalize(T0)["calibration_ok"], 0)

    def test_flagged_minutes_do_not_enter_baseline(self):
        agg = self.make()
        agg.thermal = collector.ThermalRule(1.0, collector.RollingBaseline(minimum=2))
        for v in (30, 30):
            agg.thermal.baseline.add(v)
        agg.add_thermal([35.0] * 768); agg.add_motion(0.1); agg.add_env(26, 50)
        row = agg.finalize(T0)
        self.assertEqual(row["thermal_flag"], 1)
        self.assertEqual(len(agg.thermal.baseline.values), 2)


class EndToEnd(unittest.TestCase):
    def test_simulated_pen_produces_one_high_advisory(self):
        """Simulated group warms and slows from minute 20; bench must raise one HIGH advisory."""
        with tempfile.TemporaryDirectory() as tmp:
            cfg = dict(device_id="EG-FARM-T001", group_id="EG-GROUP-G001", calibration_expires="2099-01-01",
                       out_dir=tmp, samples_per_minute=8)
            collector.run(cfg, fake=True, minutes=80)
            files = list(Path(tmp).glob("observations-*.csv"))
            self.assertTrue(files)
            import csv
            rows = []
            for f in sorted(files):
                with f.open(encoding="utf-8") as fh:
                    rows += list(csv.DictReader(fh))
            self.assertEqual(len(rows), 80)
            db = ptadsp.connect(":memory:")
            run = ptadsp.replay(db, "fake pen", rows)
            events = ptadsp.packet(db, run)["events"]
            advisories = [e for e in events if e["event_type"] == "anomaly.advisory"]
            self.assertEqual(len(advisories), 1)
            self.assertEqual(advisories[0]["severity"], "HIGH")


if __name__ == "__main__":
    unittest.main(verbosity=2)
