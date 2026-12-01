#!/usr/bin/env bash
# Installs the fish monitor capture on Raspberry Pi OS Bookworm. Run from this folder: sudo ./install.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
CFG=/boot/firmware/config.txt
grep -q "^dtoverlay=w1-gpio" "$CFG" || echo "dtoverlay=w1-gpio,gpiopin=4" >> "$CFG"
apt-get update
apt-get install -y python3-venv python3-numpy python3-opencv rpicam-apps
id fishmon >/dev/null 2>&1 || useradd --system --groups video --create-home fishmon
mkdir -p /opt/fishmon /var/lib/fishmon
for f in capture.py monitor.py evaluate.py; do cp "$HERE/$f" /opt/fishmon/; done
[ -f /opt/fishmon/capture.json ] || cp "$HERE/capture.example.json" /opt/fishmon/capture.json
python3 -m venv --system-site-packages /opt/fishmon/venv
chown -R fishmon:fishmon /opt/fishmon /var/lib/fishmon
cp "$HERE/fishmon.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable fishmon
echo "Installed. Edit /opt/fishmon/capture.json (site, enclosure), reboot to enable the 1-Wire probe on GPIO 4."
