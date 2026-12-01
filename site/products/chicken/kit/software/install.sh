#!/usr/bin/env bash
# Installs the poultry sound monitor capture on Raspberry Pi OS Bookworm. Run from this folder: sudo ./install.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
CFG=/boot/firmware/config.txt
raspi-config nonint do_i2c 0
apt-get update
apt-get install -y python3-venv python3-numpy alsa-utils i2c-tools
id birdmon >/dev/null 2>&1 || useradd --system --groups audio,i2c --create-home birdmon
mkdir -p /opt/birdmon /var/lib/birdmon
for f in capture.py monitor.py evaluate.py; do cp "$HERE/$f" /opt/birdmon/; done
[ -f /opt/birdmon/capture.json ] || cp "$HERE/capture.example.json" /opt/birdmon/capture.json
python3 -m venv --system-site-packages /opt/birdmon/venv
/opt/birdmon/venv/bin/pip install adafruit-blinka adafruit-circuitpython-sht4x
chown -R birdmon:birdmon /opt/birdmon /var/lib/birdmon
cp "$HERE/birdmon.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable birdmon
echo "Installed. Edit /opt/birdmon/capture.json (site, enclosure), run 'arecord -l' and set alsa_device, then reboot."
