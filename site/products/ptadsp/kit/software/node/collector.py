"""PTADSP node collector.

Samples the thermal camera, the behaviour camera and the climate sensor about once a
second and writes one row per minute in the bench observation format
(see ../bench/sample.csv). The file replays unchanged in ptadsp.py and in the web lab.

The two flags come from transparent engineering heuristics, not a validated model:

  thermal_flag   the hottest 5 % of the frame is at least `delta_c` warmer than the
                 pen's own rolling baseline (median of recent unflagged minutes).
  behavior_flag  the share of moving pixels departs from its rolling baseline by more
                 than `mad_k` median absolute deviations (huddling or agitation).

Replace `ThermalRule` / `BehaviorRule` with the governed model when it is released.
The advisory rules in the bench stay the same.

Usage:
  python3 collector.py --config config.json            # run on the node
  python3 collector.py --config config.json --fake     # run anywhere with simulated sensors
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import random
import statistics
import sys
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

FIELDS = ["timestamp", "device_id", "group_id", "thermal_flag", "behavior_flag",
          "temperature_c", "relative_humidity_pct", "sensor_ok", "calibration_ok"]


# ---------------------------------------------------------------- signal rules

def hot_metric(temps, top_fraction=0.05):
    """Mean of the hottest `top_fraction` of pixels, in °C."""
    values = sorted((float(t) for t in temps if math.isfinite(float(t))), reverse=True)
    if not values:
        raise ValueError("Empty thermal frame")
    n = max(1, int(len(values) * top_fraction))
    return sum(values[:n]) / n


def motion_fraction(previous, current, threshold=15):
    """Share of pixels whose brightness changed by more than `threshold` (0–255 scale).
    Same definition as the fish monitor's moving_fraction."""
    import numpy as np
    a = np.asarray(previous, dtype=np.int16)
    b = np.asarray(current, dtype=np.int16)
    if a.shape != b.shape or a.ndim != 2:
        raise ValueError("Frames must be equal-size grayscale arrays")
    return float((np.abs(b - a) > threshold).mean())


class RollingBaseline:
    """Median and median absolute deviation of recent unflagged minute values."""

    def __init__(self, size=1440, minimum=15):
        self.values = deque(maxlen=size)
        self.minimum = minimum

    def add(self, value):
        self.values.append(float(value))

    @property
    def ready(self):
        return len(self.values) >= self.minimum

    def median(self):
        return statistics.median(self.values)

    def mad(self):
        m = self.median()
        return statistics.median(abs(v - m) for v in self.values)


@dataclass
class ThermalRule:
    delta_c: float = 1.0
    baseline: RollingBaseline = field(default_factory=RollingBaseline)

    def flag(self, metric):
        return int(self.baseline.ready and metric - self.baseline.median() >= self.delta_c)


@dataclass
class BehaviorRule:
    mad_k: float = 3.0
    floor: float = 0.002
    baseline: RollingBaseline = field(default_factory=RollingBaseline)

    def flag(self, activity):
        if not self.baseline.ready:
            return 0
        spread = max(self.baseline.mad(), self.floor)
        return int(abs(activity - self.baseline.median()) > self.mad_k * spread)


# ---------------------------------------------------------------- minute aggregation

@dataclass
class MinuteAggregator:
    device_id: str
    group_id: str
    calibration_expires: date
    thermal: ThermalRule = field(default_factory=ThermalRule)
    behavior: BehaviorRule = field(default_factory=BehaviorRule)
    top_fraction: float = 0.05
    last_env: tuple = (25.0, 50.0)

    def __post_init__(self):
        self.reset()

    def reset(self):
        self.heat, self.motion, self.temp, self.rh, self.errors = [], [], [], [], 0

    def add_thermal(self, temps):
        self.heat.append(hot_metric(temps, self.top_fraction))

    def add_motion(self, fraction):
        self.motion.append(float(fraction))

    def add_env(self, temperature_c, humidity_pct):
        self.temp.append(float(temperature_c))
        self.rh.append(float(humidity_pct))

    def add_error(self):
        self.errors += 1

    def finalize(self, minute: datetime, today: date | None = None):
        """Close the minute and return one bench-format row."""
        today = today or minute.date()
        sensor_ok = int(bool(self.heat and self.motion and self.temp) and self.errors == 0)
        calibration_ok = int(today <= self.calibration_expires)
        if self.temp:
            self.last_env = (statistics.fmean(self.temp), statistics.fmean(self.rh))
        temperature, humidity = self.last_env
        thermal_flag = behavior_flag = 0
        if sensor_ok:
            heat = statistics.fmean(self.heat)
            activity = statistics.fmean(self.motion)
            thermal_flag = self.thermal.flag(heat)
            behavior_flag = self.behavior.flag(activity)
            if calibration_ok and not thermal_flag:
                self.thermal.baseline.add(heat)
            if calibration_ok and not behavior_flag:
                self.behavior.baseline.add(activity)
        row = dict(
            timestamp=minute.astimezone(timezone.utc).replace(second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ"),
            device_id=self.device_id, group_id=self.group_id,
            thermal_flag=thermal_flag, behavior_flag=behavior_flag,
            temperature_c=round(min(100, max(-60, temperature)), 2),
            relative_humidity_pct=round(min(100, max(0, humidity)), 2),
            sensor_ok=sensor_ok, calibration_ok=calibration_ok,
        )
        self.reset()
        return row


# ---------------------------------------------------------------- hardware readers

class MLX90640Reader:
    def __init__(self):
        import board
        import busio
        import adafruit_mlx90640
        i2c = busio.I2C(board.SCL, board.SDA, frequency=400_000)
        self.dev = adafruit_mlx90640.MLX90640(i2c)
        self.dev.refresh_rate = adafruit_mlx90640.RefreshRate.REFRESH_2_HZ
        self.frame = [0.0] * 768

    def read(self):
        self.dev.getFrame(self.frame)
        return list(self.frame)


class BosonReader:
    """Boson+ radiometric over USB (UVC Y16). Enable TLinear high resolution
    (0.01 K per count) once with the Boson SDK or the FLIR Boson app."""

    def __init__(self, index=0):
        import cv2
        self.cv2 = cv2
        self.cap = cv2.VideoCapture(index, cv2.CAP_V4L2)
        self.cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"Y16 "))
        self.cap.set(cv2.CAP_PROP_CONVERT_RGB, 0)

    def read(self):
        ok, frame = self.cap.read()
        if not ok:
            raise IOError("Boson frame not received")
        return (frame.astype("float32").ravel() * 0.01 - 273.15).tolist()


class PiCameraReader:
    def __init__(self, size=(320, 240)):
        from picamera2 import Picamera2
        self.cam = Picamera2()
        self.cam.configure(self.cam.create_video_configuration(lores={"size": size, "format": "YUV420"}))
        self.cam.start()
        self.h = size[1]

    def read(self):
        return self.cam.capture_array("lores")[: self.h]


class OakReader:
    """Luxonis OAK-D Pro left mono camera via depthai 2.x."""

    def __init__(self):
        import depthai as dai
        p = dai.Pipeline()
        mono = p.create(dai.node.MonoCamera)
        mono.setBoardSocket(dai.CameraBoardSocket.CAM_B)
        mono.setResolution(dai.MonoCameraProperties.SensorResolution.THE_400_P)
        manip = p.create(dai.node.ImageManip)
        manip.initialConfig.setResize(320, 200)
        mono.out.link(manip.inputImage)
        out = p.create(dai.node.XLinkOut)
        out.setStreamName("mono")
        manip.out.link(out.input)
        self.device = dai.Device(p)
        self.queue = self.device.getOutputQueue("mono", maxSize=2, blocking=False)

    def read(self):
        return self.queue.get().getCvFrame()


class SHT45Reader:
    def __init__(self):
        import board
        import adafruit_sht4x
        self.dev = adafruit_sht4x.SHT4x(board.I2C())
        self.dev.mode = adafruit_sht4x.Mode.NOHEAT_HIGHPRECISION

    def read(self):
        return self.dev.measurements


class StatusLed:
    def __init__(self, pin):
        try:
            from gpiozero import LED
            self.led = LED(pin)
        except Exception:
            self.led = None

    def set(self, healthy):
        if self.led:
            self.led.blink(0.2, 0.8) if healthy else self.led.on()


# ---------------------------------------------------------------- simulated sensors

class FakePen:
    """Simulated pen for demos and tests. From `onset` minutes, the group warms by
    1.5 °C and moves less, which should produce a HIGH advisory 45 minutes later."""

    def __init__(self, onset=20, seed=1):
        self.rng = random.Random(seed)
        self.onset = onset
        self.minute = 0
        self.frame = [[self.rng.randrange(60, 200) for _ in range(64)] for _ in range(48)]

    def thermal(self):
        warm = 1.5 if self.minute >= self.onset else 0.0
        return [24 + self.rng.gauss(0, 0.2) + (14 + warm if i % 19 == 0 else 0) for i in range(768)]

    def camera(self):
        rate = 0.02 if self.minute >= self.onset else 0.12
        for row in self.frame:
            for x in range(len(row)):
                if self.rng.random() < rate + self.rng.gauss(0, 0.005):
                    row[x] = self.rng.randrange(0, 255)
        return [r[:] for r in self.frame]

    def env(self):
        return 26 + self.rng.gauss(0, 0.1), 52 + self.rng.gauss(0, 0.5)


# ---------------------------------------------------------------- service loop

def load_config(path):
    cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    for key in ("device_id", "group_id", "calibration_expires"):
        if key not in cfg:
            raise SystemExit(f"config.json is missing '{key}'")
    return cfg


def make_aggregator(cfg):
    return MinuteAggregator(
        device_id=cfg["device_id"], group_id=cfg["group_id"],
        calibration_expires=date.fromisoformat(cfg["calibration_expires"]),
        thermal=ThermalRule(cfg.get("thermal_delta_c", 1.0), RollingBaseline(cfg.get("baseline_minutes", 1440), cfg.get("baseline_min_minutes", 15))),
        behavior=BehaviorRule(cfg.get("behavior_mad_k", 3.0), 0.002, RollingBaseline(cfg.get("baseline_minutes", 1440), cfg.get("baseline_min_minutes", 15))),
        top_fraction=cfg.get("thermal_top_fraction", 0.05),
    )


def append_row(out_dir: Path, row):
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"observations-{row['timestamp'][:10]}.csv"
    new = not path.exists()
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        if new:
            w.writeheader()
        w.writerow(row)
    return path


def run(cfg, fake=False, minutes=None, speed=1.0):
    agg = make_aggregator(cfg)
    out_dir = Path(cfg.get("out_dir", "/var/lib/ptadsp"))
    led = StatusLed(cfg.get("led_gpio", 17))
    if fake:
        pen = FakePen()
        thermal, camera, env = pen.thermal, pen.camera, pen.env
    else:
        thermal = (BosonReader() if cfg.get("thermal_source") == "boson" else MLX90640Reader()).read
        camera = (OakReader() if cfg.get("camera") == "oak" else PiCameraReader()).read
        env = SHT45Reader().read
    previous = None
    minute = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    done = 0
    samples_per_minute = int(cfg.get("samples_per_minute", 30))
    while minutes is None or done < minutes:
        for _ in range(samples_per_minute):
            try:
                agg.add_thermal(thermal())
                frame = camera()
                if previous is not None:
                    agg.add_motion(motion_fraction(previous, frame))
                previous = frame
                agg.add_env(*env())
            except Exception as exc:  # a sensor fault invalidates this minute, never crashes the node
                agg.add_error()
                print(f"sensor error: {exc}", file=sys.stderr)
            if not fake:
                time.sleep(60 / samples_per_minute / speed)
        row = agg.finalize(minute)
        path = append_row(out_dir, row)
        led.set(row["sensor_ok"] and row["calibration_ok"])
        print(json.dumps(row), flush=True)
        minute += timedelta(minutes=1)
        done += 1
        if fake:
            pen.minute += 1
    return out_dir


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--config", default="config.json")
    ap.add_argument("--fake", action="store_true", help="use simulated sensors")
    ap.add_argument("--minutes", type=int, help="stop after N minutes")
    args = ap.parse_args()
    run(load_config(args.config), fake=args.fake, minutes=args.minutes)
