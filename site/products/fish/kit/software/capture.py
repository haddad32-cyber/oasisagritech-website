"""Fish monitor capture service.

Every `interval_minutes` it records one fixed-length clip from the Pi camera, reads the
DS18B20 water-temperature probe, extracts the activity features with monitor.py and appends:

  features.csv   sha256, group, label, moving_fraction, upper_half_activity
                 (the exact input evaluate.py expects; fill `label` from your observations)
  field_log.csv  sha256, utc_start, group, clip, water_temp_c, duration_s, fps, width, height

Original clips are kept, named by UTC start time, so every number can be traced back.

  python3 capture.py --config capture.json
  python3 capture.py --config capture.json --once     # one clip, then exit
"""
from __future__ import annotations

import argparse
import csv
import glob
import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import monitor

FEATURES = ["sha256", "group", "label", "moving_fraction", "upper_half_activity"]
LOG = ["sha256", "utc_start", "group", "clip", "water_temp_c", "duration_s", "fps", "width", "height"]


def parse_ds18b20(text: str) -> float:
    """Parse /sys/bus/w1/devices/28-*/w1_slave. Raises if the CRC check failed."""
    lines = text.strip().splitlines()
    if len(lines) < 2 or not lines[0].strip().endswith("YES"):
        raise ValueError("DS18B20 CRC check failed")
    _, _, raw = lines[1].partition("t=")
    if not raw:
        raise ValueError("DS18B20 reading missing")
    value = int(raw) / 1000
    if value == 85.0 or not -55 <= value <= 125:  # 85 C is the power-on reset value
        raise ValueError(f"DS18B20 reading implausible: {value}")
    return value


def read_water_temp(pattern="/sys/bus/w1/devices/28-*/w1_slave"):
    for path in glob.glob(pattern):
        try:
            return parse_ds18b20(Path(path).read_text())
        except (OSError, ValueError) as exc:
            print(f"probe error: {exc}", file=sys.stderr)
    return None


def session_group(cfg, when: datetime) -> str:
    """One group per site, enclosure and day, as the evaluation protocol requires."""
    return f"{cfg['site']}-{cfg['enclosure']}-{when:%Y%m%d}"


def record_command(cfg, out: Path):
    return ["rpicam-vid", "-n", "-t", str(int(cfg["clip_seconds"] * 1000)),
            "--framerate", str(cfg["fps"]), "--width", str(cfg["width"]), "--height", str(cfg["height"]),
            "--codec", "libav", "--libav-format", "mp4", "-o", str(out)]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def append(path: Path, fields, row):
    new = not path.exists()
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        if new:
            w.writeheader()
        w.writerow(row)


def capture_once(cfg, recorder=subprocess.run, measure=None, now=None, temp_reader=read_water_temp):
    measure = measure or monitor.measure
    out_dir = Path(cfg["out_dir"])
    (out_dir / "clips").mkdir(parents=True, exist_ok=True)
    start = now or datetime.now(timezone.utc)
    clip = out_dir / "clips" / f"{start:%Y%m%dT%H%M%SZ}.mp4"
    recorder(record_command(cfg, clip), check=True)
    features = measure(clip)
    digest = sha256(clip)
    group = session_group(cfg, start)
    append(out_dir / "features.csv", FEATURES, dict(sha256=digest, group=group, label="", **features))
    append(out_dir / "field_log.csv", LOG, dict(
        sha256=digest, utc_start=start.strftime("%Y-%m-%dT%H:%M:%SZ"), group=group, clip=clip.name,
        water_temp_c=temp_reader(), duration_s=cfg["clip_seconds"], fps=cfg["fps"],
        width=cfg["width"], height=cfg["height"]))
    return digest, features


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Record clips and extract fish activity features")
    ap.add_argument("--config", default="capture.json")
    ap.add_argument("--once", action="store_true")
    args = ap.parse_args()
    cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    while True:
        try:
            digest, feats = capture_once(cfg)
            print(json.dumps(dict(sha256=digest, **feats)), flush=True)
        except Exception as exc:  # keep running; the field log shows the gap
            print(f"capture failed: {exc}", file=sys.stderr, flush=True)
        if args.once:
            break
        time.sleep(cfg["interval_minutes"] * 60)
