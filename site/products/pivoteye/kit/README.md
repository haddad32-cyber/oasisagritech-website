# PivotEye · pivot-mounted crop scanner

PivotEye turns a centre-pivot irrigator into a field scanner. Small solar camera pods
ride along the pivot. Every time it turns, they photograph the whole potato field in
colour, near-infrared and thermal. A Raspberry Pi in the farm office turns the photos
into a map, and an Arabic/English dashboard on the farmer's phone shows:

* **water stress**, from canopy temperature (Crop Water Stress Index),
* **plant vigour**, from a near-infrared/red index,
* **hot spots**: patches clearly worse than the rest of the field or than last pass,
* **clogged sprinklers**: a thin dry ring all the way round,
* **suspected disease and pest damage** in the photos (late and early blight, virus
  symptoms, wilting), always marked "suspected — please check",
* **pest trap counts** from camera-watched sticky cards,
* **today's water**: "give X mm, set the pivot to Y %, about H hours", from weather
  (FAO-56) × potato crop coefficient × growth stage, checked against soil probes,
* **late blight risk** from the weather (Hutton criteria).

Everything runs on the farm with no internet and no cloud. Drones are not allowed for
this in Egypt and satellites are too coarse; the pivot already passes over every
square metre on a schedule, so it is a free, legal, repeatable scanning platform.

## The first question it answers

> Can a pivot-mounted scan find water stress and the start of disease early enough,
> and reliably enough, that the farmer walks to the right spot and acts sooner than
> routine scouting would?

Season 1 answers it for water stress, hot spots and sprinkler faults (no training
needed) and collects the labelled photos the disease model needs. Season 2 answers it
for disease.

## How it works

| Part | What it does |
|---|---|
| 3 smart pods (Pi 5) | Colour + NoIR + FLIR Lepton thermal + air sensor. Water stress and vigour. Only the end-tower pod has a GPS. |
| ~35 cheap pods (Pi Zero 2 W) | One every ~12 m: colour photos of every ring of the field, for disease and pest damage. |
| Trap cameras | Same as a cheap pod, on a post over a sticky card. Count insects twice a day. |
| Office hub (Pi 5 + SSD) | Receives photos over Wi-Fi, works out where each was taken, runs the AI, builds the map, serves the dashboard. |
| Weather station + soil probes | Ecowitt gateway uploads straight to the hub. |

A photo's position is pivot centre + pivot angle + the pod's distance from the centre.
Pods without GPS get their angle from the end tower's timestamps.

Photos are taken every ~8 m of travel in daylight, queued on the pod, and survive Wi-Fi
loss and power cuts. The hub groups them into rotations, a 10 m polar grid of cells,
and hot spots.

## Kit versions

* **Starter: end tower + 6 cameras** (≈ $1,700–2,400). The hub, the end-tower smart pod,
  six cheap pods on the outer spans, two access points, the weather station and two soil
  probes. Proves the whole chain on the outer rings, where most of the field area is.
* **Full 450 m pivot** (≈ $6,400–9,100). Three smart pods, ~35 cheap pods and three trap
  cameras: every ring photographed every rotation.

Prices are 2026 planning estimates without shipping or duty. **Before ordering, confirm
Egyptian import rules for the thermal camera and the Wi-Fi gear (NTRA type approval,
customs/security clearance).**

## Build

Follow the staged guides in `docs/`:

1. `hub.md`: the office hub, access points, weather station, soil probes.
2. `smart-unit.md`: smart pod parts, wiring, bench test and 3-day sun test.
3. `cheap-camera.md`: cheap pods and trap cameras.
4. `install.md`: on the pivot in stages: survey, end tower, six cameras, the rest.
5. `labeling-and-training.md`: season-1 labelling and training the disease model.

Enclosures: `hardware/pod.scad` (`part = "smart" | "cheap" | "lid" | "hood" | "clamp"`).

### Smart pod wiring (Raspberry Pi 5)

| From | To |
|---|---|
| Lepton breakout VIN / GND | 3.3 V (pin 1) / GND (pin 6) |
| Lepton SPI CS / MISO / CLK | GPIO8 CE0 (pin 24) / GPIO9 (pin 21) / GPIO11 (pin 23) |
| Lepton I²C SDA / SCL | GPIO2 (pin 3) / GPIO3 (pin 5) |
| SHT45 VIN / GND / SDA / SCL | 3.3 V (pin 17) / GND (pin 9) / GPIO2 / GPIO3 |
| GPS VCC / GND / TX / RX (end tower) | 5 V (pin 2) / GND (pin 14) / GPIO15 RXD (pin 10) / GPIO14 TXD (pin 8) |
| Colour camera | CAM/DISP 0 |
| NoIR camera + 720 nm filter | CAM/DISP 1 |
| 12→5 V buck | USB-C |

## Install the software

```sh
# office hub
sudo software/scripts/install_hub.sh
# each pod, with its id from farm.yaml
sudo software/scripts/install_node.sh smart-3
```

Details, time sync (chrony) and the systemd services: `docs/INSTALL.md`.

## Test without hardware

```sh
cd software
python3 test_pivoteye.py        # 12 checks: water stress, hot spots, sprinkler ring,
                                # FAO-56, pivot setting, photo queue survives a power cut
```

The full 220-test suite lives in the PivotEye source repository:
<https://github.com/haddad32-cyber/oasis-pivoteye>. The browser lab on
oasisagritech.org runs the same hot-spot and water code, and a parity test checks the
browser and Python give identical answers.

## First season protocol

1. **Weekly field walk.** Walk to every hot spot the dashboard lists and write down what
   is really there: water stress, disease (which one), pests, a nozzle fault, or nothing.
   Record misses too: problems the scouts found that PivotEye did not flag.
2. **Water.** Log the advice and what was actually applied. Compare the CWSI map with soil
   probes and a hand-feel check at three spots per week, and calibrate the CWSI baseline.
3. **Labelling.** Export a labelling batch weekly (`software/scripts/export_for_labeling.py`)
   and label it in CVAT, using the walk notes.
4. **Report honestly.** Report hot spots confirmed / not confirmed (precision), problems
   found by scouts but missed (recall), alarms per week, and days earlier than routine
   scouting, per problem type.

Only switch disease results from "suspected" to plain findings
(`disease.model_is_field_trained: true`) when late blight precision on held-back farm
photos is at least 0.8.

## What it cannot tell you

* It sees the canopy from above. Tuber diseases, nematodes and root problems show up
  only when the leaves change, if at all.
* Water stress is measured on 3 rings (the smart pods). Between them it is inferred.
  Wet leaves read cool, so readings taken just after the sprinklers are discarded.
* Disease detection is weak until it has been trained on this farm's own photos.
  Aphids are too small for the cameras; the traps count them instead.
* Water advice is a guide. It does not know how much water the pivot actually applied
  unless you add a flow meter.
* The vigour index comes from two separate cameras and is relative, not absolute. Compare
  areas within one pass, not numbers across farms.

## Licence

Code MIT. Documentation, parts lists and enclosure models CC BY 4.0.
