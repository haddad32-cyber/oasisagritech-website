# PTADSP v13 build kit

**Precision Transboundary Animal Disease Surveillance Platform**, Oasis Agritech.

A barn-mounted node that watches one pen with a thermal camera and a second camera, logs
temperature and humidity, and writes one observation per minute. The bench software raises an
advisory for veterinary review when thermal and behaviour signals agree for 45 consecutive
valid minutes. Group-level only: no animal is identified and nothing is diagnosed.

Web page and live lab: https://oasisagritech.org/products/ptadsp/

## What is in this kit

| Path | Contents |
| --- | --- |
| `BOM.csv` | Parts list for the **software test bench** (≈ $220–275) and the **field node** (≈ $4,450–8,350 for the first node, ≈ $3,500–4,550 for each further node) |
| `hardware/enclosure.scad` | Parametric enclosure: shell, lid, sensor plate, radiation shield, sun hood |
| `software/node/` | Collector service that runs on the Raspberry Pi, installer, systemd unit, tests |
| `software/bench/` | Desktop replay bench (`ptadsp.py`), tests, `sample.csv`, Windows launcher |

## 1. Choose a version

**Software test bench (≈ $220–275). Not for surveillance.** MLX90640 (32×24 thermal pixels,
roughly ±1–2 °C) and Camera Module 3 Wide. Use it to develop and test the software end to end and
to train installers. It is too coarse and too imprecise to see a group's temperature rise from
3–4 m, so it cannot do the surveillance task.

**Field node (≈ $4,450–8,350 for the first node).** Teledyne FLIR Boson+ 320 radiometric
(≈ $2,770–3,310) behind a germanium window, Luxonis OAK-D Pro for depth, PoE+ power, NVMe
storage and an RTC battery. This is the configuration specified for the Egypt pilot. The
blackbody calibrator (≈ $950–3,800) is bought once per site, so each further node is about
$3,500–4,550. The Boson+ may need an export licence; ask the reseller.

Even the field node does not detect disease by itself. It needs the governed model (see "How the
flags are made") and the five- and fifteen-node validation pilot before its advisories mean
anything clinically.

Ordinary glass and most plastics block long-wave infrared. The thermal aperture must be open
(bench) or sealed with an AR-coated germanium window (field).

## 2. Print the enclosure

1. Install [OpenSCAD](https://openscad.org) and open `hardware/enclosure.scad`.
2. Set `part = "shell";` then render (F6) and export STL. Repeat for `lid`, `plate`, `hood`,
   and print `shield` five times.
3. Material: ASA (outdoors, UV) or PETG (indoors). 0.2 mm layers, 4 walls, 25 % infill.
4. For the field kit set `thermal_aperture = 26;` before exporting the plate so the Ø25 mm
   germanium window seats in the recess. Bed it in neutral-cure silicone.
5. Measure your thermal breakout and adjust `thermal_board` and `thermal_hole_pitch` if needed.

## 3. Wire it

Bench kit, Raspberry Pi 5 header (physical pin numbers):

| From | Pin | To | Notes |
| --- | --- | --- | --- |
| 3V3 | 1 | MLX90640 VIN → SHT45 VIN | STEMMA QT chain, red |
| GPIO 2 (SDA) | 3 | MLX90640 SDA → SHT45 SDA | blue |
| GPIO 3 (SCL) | 5 | MLX90640 SCL → SHT45 SCL | yellow |
| GND | 6 | sensor GND | black |
| GPIO 17 | 11 | LED anode through 330 Ω | LED cathode to GND pin 9 |
| CAM0 (22-pin) | – | Camera Module 3 Wide | Pi 5 22-to-15-pin cable, contacts toward the board |

Expected I²C addresses: `0x33` (MLX90640), `0x44` (SHT45). Check with `i2cdetect -y 1`.

Field kit: Boson+ USB board and OAK-D Pro go to the two blue USB 3 ports; the SHT45 stays on
I²C. If `vcgencmd get_throttled` reports under-voltage, power the OAK-D through its Y-cable.
Feed power with the PoE+ HAT and a single outdoor Cat6 cable through the M16 gland.

## 4. Install the software on the Pi

Flash **Raspberry Pi OS Bookworm (64-bit)** with Raspberry Pi Imager, enable SSH, then:

```sh
unzip ptadsp-kit.zip && cd ptadsp-kit/software/node
sudo ./install.sh
sudo nano /opt/ptadsp/node/config.json
sudo reboot
```

`config.json`:

| Key | Meaning |
| --- | --- |
| `device_id` | `EG-FARM-` + 4 uppercase letters or digits, unique per node |
| `group_id` | `EG-GROUP-` + 4 characters, the pen this node watches |
| `calibration_expires` | Last valid date of the calibration record (`YYYY-MM-DD`). After it, every minute is invalid |
| `thermal_source` | `mlx90640` (bench) or `boson` (field) |
| `camera` | `picamera` (bench) or `oak` (field) |
| `thermal_delta_c` | Rise over the pen's own baseline that sets the thermal flag (default 1.0 °C) |
| `behavior_mad_k` | How many median absolute deviations of movement change set the behaviour flag (default 3) |
| `baseline_minutes` | Length of the rolling baseline (default 1440 = one day) |

The service writes `/var/lib/ptadsp/observations-YYYY-MM-DD.csv` and prints each row to the
journal (`journalctl -u ptadsp-node -f`). The LED blinks while minutes are valid and stays on
when a sensor or the calibration is invalid.

## 5. Test before mounting

On any computer with Python 3.10+ and numpy:

```sh
cd software/node && python3 test_collector.py      # 11 checks, no hardware needed
cd ../bench && python3 test_bench.py               # 7 checks of the advisory rules
python3 ../node/collector.py --config ../node/config.example.json --fake --minutes 80
```

The fake run simulates a group that warms by 1.5 °C and moves less from minute 20, and should
produce one HIGH advisory at minute 65 when replayed.

On the Pi, let the node log for one hour, copy the CSV, and replay it in the desktop bench
(`python3 ptadsp.py`, Import CSV) or the web lab. Both use identical rules.

## 6. Mount

Mount 3–4 m above the pen, tilted about 25° down, with the hood over the window. The whole pen
should be in frame of both cameras. Record height, tilt, covered area and firmware versions in
the site log. Never point the node at people's living areas.

## 7. Calibrate (field kit)

1. Let the node run for 30 minutes to stabilise.
2. Place a reference blackbody (or a calibrated contact probe on a matte black target) at pen
   distance. Compare with the hottest-pixel reading.
3. Accept if within ±0.5 °C. Record offset, reference certificate and date; set
   `calibration_expires` accordingly (90 days is a reasonable start).

## How the flags are made

* **thermal_flag** – mean of the hottest 5 % of pixels compared with the median of the pen's
  own unflagged minutes over the last day. Flag when it is `thermal_delta_c` higher.
* **behavior_flag** – share of moving pixels per frame, compared with its own rolling median.
  Flag when it moves by more than `behavior_mad_k` median absolute deviations (huddling,
  lethargy or agitation).
* A minute is **valid** only if every sensor produced readings without error and calibration
  is in date. Flagged minutes are kept out of the baseline so a slow change cannot hide itself.

These are engineering heuristics so the system can be built and tested now. They carry no
biological threshold. Replace `ThermalRule` and `BehaviorRule` in `collector.py` with the
governed model when it is released; the advisory rules in the bench do not change.

## Advisory rules (bench)

1. Invalid minutes (sensor or calibration) raise a maintenance notice and reset the clock.
2. Both flags must be 1 in the same minute, otherwise the clock resets.
3. A missing minute resets the clock and is reported as a coverage gap.
4. At 45 consecutive eligible minutes, one advisory per episode: INFO if the pen is above 30 °C
   **and** 70 % RH, otherwise HIGH.
5. Each advisory carries a UUID, the code hash and the climate reading. Reviews are stored
   separately; the original severity is never edited.

## Limits

* An advisory is not a diagnosis and does not establish disease likelihood.
* The SQLite store is for testing, not an immutable audit trail.
* Nothing is sent off the node. Live alerting needs encryption, signed releases and reviewer
  authorization before use.
* Field performance (false advisories, recall, uptime) has not been measured yet. That is the
  purpose of the five- and fifteen-node pilot stages.

## License

Code: MIT. Documentation and enclosure: CC BY 4.0. © Oasis Agritech.
