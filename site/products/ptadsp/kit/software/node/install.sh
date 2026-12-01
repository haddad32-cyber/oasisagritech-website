#!/usr/bin/env bash
# Installs the PTADSP node collector on Raspberry Pi OS Bookworm (64-bit).
# Run from this folder: sudo ./install.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "Enabling I2C at 400 kHz and the camera"
raspi-config nonint do_i2c 0
CFG=/boot/firmware/config.txt
grep -q "i2c_arm_baudrate" "$CFG" || echo "dtparam=i2c_arm_baudrate=400000" >> "$CFG"

echo "Installing system packages"
apt-get update
apt-get install -y python3-venv python3-numpy python3-picamera2 i2c-tools

echo "Creating service user and folders"
id ptadsp >/dev/null 2>&1 || useradd --system --groups i2c,video,gpio --create-home ptadsp
mkdir -p /opt/ptadsp/node /var/lib/ptadsp
cp "$HERE"/collector.py "$HERE"/requirements.txt /opt/ptadsp/node/
[ -f /opt/ptadsp/node/config.json ] || cp "$HERE"/config.example.json /opt/ptadsp/node/config.json
chown -R ptadsp:ptadsp /opt/ptadsp /var/lib/ptadsp

echo "Creating Python environment"
python3 -m venv --system-site-packages /opt/ptadsp/venv
/opt/ptadsp/venv/bin/pip install -r /opt/ptadsp/node/requirements.txt

cp "$HERE"/ptadsp-node.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable ptadsp-node

echo
echo "Installed. Next:"
echo "  1. sudo nano /opt/ptadsp/node/config.json   (device_id, group_id, calibration_expires)"
echo "  2. i2cdetect -y 1                           (expect 33 and 44)"
echo "  3. sudo reboot                              (applies the I2C speed; the service starts on boot)"
