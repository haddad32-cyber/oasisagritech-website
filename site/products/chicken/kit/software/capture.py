"""Poultry sound monitor capture service.

Every `interval_minutes` it records one mono 16-bit WAV clip with arecord, reads the SHT45
temperature/humidity sensor, extracts the audio features with monitor.py and appends:

  features.csv   sha256, group, label, rms, crossings_per_second, clipped_fraction
                 (the exact input evaluate.py expects; fill `label` from your observations)
  field_log.csv  sha256, utc_start, group, clip, air_temp_c, humidity_pct, duration_s, rate, device

  python3 capture.py --config capture.json
  python3 capture.py --config capture.json --once
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import monitor

FEATURES = ["sha256", "group", "label", "rms", "crossings_per_second", "clipped_fraction"]
LOG = ["sha256", "utc_start", "group", "clip", "air_temp_c", "humidity_pct", "duration_s", "rate", "device"]
CLIPPING_WARNING = 0.001


def session_group(cfg, when: datetime) -> str:
    return f"{cfg['site']}-{cfg['enclosure']}-{when:%Y%m%d}"


def record_command(cfg, out: Path):
    return ["arecord", "-q", "-D", cfg["alsa_device"], "-f", "S16_LE", "-c", "1",
            "-r", str(cfg["rate"]), "-d", str(int(cfg["clip_seconds"])), str(out)]


def read_climate():
    """(temperature °C, humidity %) from the SHT45, or (None, None) if it is absent."""
    try:
        import board
        import adafruit_sht4x
        sensor = adafruit_sht4x.SHT4x(board.I2C())
        t, rh = sensor.measurements
        return round(t, 2), round(rh, 2)
    except Exception as exc:
        print(f"climate sensor error: {exc}", file=sys.stderr)
        return None, None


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


def capture_once(cfg, recorder=subprocess.run, now=None, climate=read_climate):
    out_dir = Path(cfg["out_dir"])
    (out_dir / "clips").mkdir(parents=True, exist_ok=True)
    start = now or datetime.now(timezone.utc)
    clip = out_dir / "clips" / f"{start:%Y%m%dT%H%M%SZ}.wav"
    recorder(record_command(cfg, clip), check=True)
    features = monitor.measure(clip)
    if features["clipped_fraction"] > CLIPPING_WARNING:
        print(f"warning: {features['clipped_fraction']:.2%} of samples clipped; lower the mic gain", file=sys.stderr)
    digest = sha256(clip)
    group = session_group(cfg, start)
    t, rh = climate()
    append(out_dir / "features.csv", FEATURES, dict(sha256=digest, group=group, label="", **features))
    append(out_dir / "field_log.csv", LOG, dict(
        sha256=digest, utc_start=start.strftime("%Y-%m-%dT%H:%M:%SZ"), group=group, clip=clip.name,
        air_temp_c=t, humidity_pct=rh, duration_s=cfg["clip_seconds"], rate=cfg["rate"], device=cfg["alsa_device"]))
    return digest, features


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Record barn audio clips and extract features")
    ap.add_argument("--config", default="capture.json")
    ap.add_argument("--once", action="store_true")
    args = ap.parse_args()
    cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    while True:
        try:
            digest, feats = capture_once(cfg)
            print(json.dumps(dict(sha256=digest, **feats)), flush=True)
        except Exception as exc:
            print(f"capture failed: {exc}", file=sys.stderr, flush=True)
        if args.once:
            break
        time.sleep(cfg["interval_minutes"] * 60)
