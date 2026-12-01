# Poultry sound monitor build kit

Oasis Agritech · Barn acoustics · Prototype

A sealed node with a microphone in its own louvred chamber records the barn on a schedule. Each
clip is reduced to three numbers (loudness, zero-crossing rate and clipping) and logged with
air temperature and humidity. The first question it answers:

> Can a fixed microphone tell observed pecking apart from background barn sound across days?

Web page and live analyser: https://oasisagritech.org/products/chicken/

## What is in this kit

| Path | Contents |
| --- | --- |
| `BOM.csv` | **Barn study kit** (Pi 4 + calibrated mic, ≈ $190–255) and **software try-out kit** (Pi Zero 2 W, ≈ $60–95, not for studies) |
| `hardware/mic-enclosure.scad` | Electronics box, lid, louvred mic grille, wall bracket |
| `software/monitor.py` | Feature extractor: one row per WAV (`rms`, `crossings_per_second`, `clipped_fraction`) |
| `software/evaluate.py` | Leave-one-session-out evaluation of a nearest-centroid classifier |
| `software/capture.py` | Scheduled capture service: clip + climate + features |
| `software/install.sh`, `birdmon.service`, `capture.example.json` | Pi installation |
| `software/test_chicken.py` | 5 tests that run without hardware |

## Which kit does the job

**Barn study kit.** A calibrated measurement microphone (miniDSP UMIK-1) has fixed gain and its
own calibration file, so clips from different days and barns can be compared. The study depends on
that. Use the same microphone model at every barn.

**Software try-out kit. Not for a study.** Many cheap USB microphones adjust their own volume,
which changes the numbers from one clip to the next. Use it only to learn the software.

## 1. Print the enclosure

Open `hardware/mic-enclosure.scad` in [OpenSCAD](https://openscad.org). Set `board` to `"pi4"`
or `"zero"`. The defaults for `mic_d` and `mic_len` fit the UMIK-1; measure other microphones. Export `box`, `lid`, `grille` and
`bracket`. Print in PETG. Put a foam disc or acoustic membrane vent at the top of the grille.

The microphone sits in the grille, below and outside the electronics box, so the Pi and the
power supply are not in the recording.

## 2. Wire it

| From | Pi pin | To |
| --- | --- | --- |
| 3V3 | 1 | SHT45 VIN (STEMMA QT red) |
| GPIO 2 / SDA | 3 | SHT45 SDA (blue) |
| GPIO 3 / SCL | 5 | SHT45 SCL (yellow) |
| GND | 6 | SHT45 GND (black) |
| USB | – | Microphone, through the 0.5 m extension into the grille |

Seat the SHT45 in the side pocket so it measures barn air, not the warm air inside the box.

## 3. Install and set the gain

```sh
cd chicken-kit/software
sudo ./install.sh
arecord -l                              # find the mic, e.g. card 1, device 0
sudo nano /opt/birdmon/capture.json     # alsa_device: "plughw:1,0", site, enclosure
alsamixer -c 1                          # F4, set a fixed capture gain, turn off any AGC
arecord -D plughw:1,0 -f S16_LE -c 1 -r 48000 -d 10 test.wav
python3 monitor.py test.wav --group test   # clipped_fraction should be below 0.001
sudo reboot
```

Set the gain during the loudest normal activity (feeder running, birds active). Never change
gain or mic position during a study; note it in the site log if you must.

## 4. Test without hardware

```sh
pip install numpy
python3 test_chicken.py
```

## 5. Run the first study

1. Mark actual pecking with synchronised observation (video or a person with a timestamped log).
2. Include feeder operation without pecking, and fans at each speed, as negative examples.
3. Log temperature, humidity, flock age, ventilation settings and mic gain.
4. Label `features.csv` (for example `pecking_observed`, `feeder_only`, `background`), leaving
   uncertain clips blank. Each day at each barn is one group.
5. Evaluate holding out each session: `python3 evaluate.py features.csv > predictions.csv`.
6. Report class counts, confusion matrix, per-class recall and false alerts per monitored
   hour across independent barns.

Public benchmarks: [ChickenSense](https://zenodo.org/records/8212853) (3,319 annotated events
from 36 recordings) and the [Chick Call Dataset](https://zenodo.org/records/6655837). Cut and
group their clips by original recording before using this clip-level baseline, and check bird
age before transferring results to adult flocks.

## Limits

* The three features respond to machinery and birds alike. They are a baseline to beat, not
  a peck detector.
* Heat stress or fear studies need their own annotated observations (panting, startle) and
  validation.

## License

Code: MIT. Documentation and enclosure: CC BY 4.0. © Oasis Agritech.
