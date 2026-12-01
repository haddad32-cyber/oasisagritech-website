# Fish activity monitor build kit

Oasis Agritech · Aquaculture video · Prototype

A fixed camera beside a tank (or above a pond) records short clips on a schedule. For each clip
the Pi measures how much of the picture is moving and how much of that movement is in the upper
half of the water, and logs water temperature next to it. The first question it answers:

> Can fixed-camera activity tell observed feeding bouts apart from routine swimming in this tank?

Web page and live analyser: https://oasisagritech.org/products/fish/

## What is in this kit

| Path | Contents |
| --- | --- |
| `BOM.csv` | **Tank study kit** (≈ $115–160) and **pond study kit** (≈ $450–650 with the optional dissolved-oxygen probe) |
| `hardware/camera-mount.scad` | Pi + camera case, lid, fixed-length arm and tank-rim clamp |
| `software/monitor.py` | Feature extractor: one row per clip (`moving_fraction`, `upper_half_activity`) |
| `software/evaluate.py` | Leave-one-session-out evaluation of a nearest-centroid classifier |
| `software/capture.py` | Scheduled capture service: clip + water temperature + features |
| `software/install.sh`, `fishmon.service`, `capture.example.json` | Pi installation |
| `software/test_fish.py` | 8 tests that run without hardware |

## Which kit does the job

The measurement only needs a fixed, stable camera image, so the **tank study kit is the real
research hardware** for indoor tanks, not a reduced version. Use the **pond study kit** outdoors;
add the dissolved-oxygen probe if you can, because low oxygen also changes how fish move.

## 1. Print the mount

Open `hardware/camera-mount.scad` in [OpenSCAD](https://openscad.org). Set `glass_thickness` to
your tank wall and `standoff` to the camera-to-glass distance (300 mm covers about 1 m of tank
width with Camera Module 3). Export `case`, `lid`, `arm` and `clamp` to STL and print in PETG.
Keep `standoff` the same for every session; changing it changes the numbers.

## 2. Wire it

| From | Pi pin | To |
| --- | --- | --- |
| 3V3 | 1 | DS18B20 red (VDD) and one leg of the 4.7 kΩ resistor |
| GPIO 4 | 7 | DS18B20 yellow (DATA) and the other leg of the 4.7 kΩ resistor |
| GND | 6 | DS18B20 black (GND) |
| CSI camera port | – | Camera Module 3 NoIR, 15-pin ribbon, contacts facing the HDMI ports (Pi 4) |

On a Pi 5 use the 22-to-15-pin camera cable in CAM0. An 850 nm IR illuminator lets the NoIR
camera record at night without disturbing the fish; power it separately.

## 3. Install

Flash Raspberry Pi OS Bookworm (64-bit), enable SSH, copy the kit across, then:

```sh
cd fish-kit/software
sudo ./install.sh
sudo nano /opt/fishmon/capture.json     # site, enclosure, interval, clip length
sudo reboot
ls /sys/bus/w1/devices/                  # a 28-xxxxxxxx folder means the probe works
rpicam-hello -t 5000                     # check framing
journalctl -u fishmon -f                 # watch clips being measured
```

Output in `/var/lib/fishmon/`: `clips/` (original MP4s), `features.csv`, `field_log.csv`.

## 4. Test without hardware

```sh
pip install numpy
python3 test_fish.py
```

## 5. Run the first study

Use one short clip per observation with fixed duration and settings. Every continuous recording
session is one **group** (the service names it `site-enclosure-YYYYMMDD`); never split one
session across training and testing.

1. Record matched **pre-feed, active feeding and post-feed** windows, plus non-feeding activity
   at similar times of day.
2. In `features.csv`, fill the `label` column from independent observation, for example
   `feeding_observed` or `routine`. Leave uncertain clips blank; they are skipped.
3. Log water temperature, dissolved oxygen, lighting and pump changes. Glare, bubbles and camera
   movement also change pixels.
4. Have a second observer score a subset and report agreement.
5. Evaluate, holding out each session in turn:

   ```sh
   python3 evaluate.py features.csv > predictions.csv
   ```

6. Report class counts, the confusion matrix, per-class recall and false alerts per monitored
   hour, with uncertainty across independent enclosures. Reserve a whole later enclosure or
   farm for the final test. Save the protocol, code version, clip hashes and split assignments.

To benchmark tracking before labelling farm footage, see [3D-ZeF](https://vap.aau.dk/3d-zef/).

## Limits

* The features measure pixel change. They do not track individual fish or measure school
  cohesion; that needs a tracker checked against manually marked heads.
* Results from one species, density or tank do not transfer without new observations.
* Health questions need independent clinical assessments, not activity alone.

## License

Code: MIT. Documentation and mount: CC BY 4.0. © Oasis Agritech.
