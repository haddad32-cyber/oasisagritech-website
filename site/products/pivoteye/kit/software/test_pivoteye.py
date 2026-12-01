"""PivotEye kit self-check: runs without any hardware, needs only Python 3.11+ and numpy.

    python3 test_pivoteye.py

Checks the parts that decide what the grower is told: water stress, hot spots,
sprinkler rings, the FAO-56 water calculation, the pivot setting, and that the
photo queue survives a power cut. The full test suite (220 tests) is in the
PivotEye source repository and needs `pip install -e ".[dev]"`.
"""
import math
import random
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pivoteye.geo import cell_of, sectors_in_ring  # noqa: E402
from pivoteye.hub.hotspots import find_hotspots  # noqa: E402
from pivoteye.hub.stages import Stage  # noqa: E402
from pivoteye.hub.water import et0_fao56, irrigation_advice, kc_potato, pivot_percent  # noqa: E402
from pivoteye.node.indices import cwsi  # noqa: E402
from pivoteye.node.outbox import Outbox  # noqa: E402

checks = 0


def check(name, ok):
    global checks
    checks += 1
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        sys.exit(1)


def field(n_rings=40, base=0.3, noise=0.03, seed=1):
    rnd = random.Random(seed)
    return {(r, s): base + rnd.uniform(-noise, noise)
            for r in range(n_rings) for s in range(sectors_in_ring(r))}


# 1. Water stress index
check("CWSI low for a cool, transpiring canopy", cwsi(27.0, 30.0, 40) < 0.2)
check("CWSI high for a hot canopy", cwsi(34.5, 30.0, 40) > 0.8)
check("wet canopy is 'unknown', never 'no stress'", cwsi(20.0, 30.0, 40) is None)

# 2. Hot spots
quiet = field()
check("a normal field raises no alarms", find_hotspots(quiet, None, True) == [])
blight = dict(quiet)
for r in (20, 21, 22):
    for s in (10, 11, 12):
        blight[(r, s)] = 0.9
spots = find_hotspots(blight, None, True, metric="disease_score")
check("a blight patch is found as one patch",
      len(spots) == 1 and spots[0].kind == "patch" and len(spots[0].cells) == 9)
dry = dict(quiet)
for s in range(sectors_in_ring(30)):
    dry[(30, s)] = 0.8
spots = find_hotspots(dry, None, True, metric="cwsi")
check("a full dry ring is flagged as a sprinkler fault", len(spots) == 1 and spots[0].kind == "ring")
check("cells map to rings and sectors", cell_of(90.0, 305.0, 10) == (30, sectors_in_ring(30) // 4))

# 3. Water advice (FAO-56 Example 18, Uccle, 6 July: 3.9 mm/day)
et0 = et0_fao56(21.5, 12.3, 84, 63, 2.078, 22.07, 100, 50.8, 187)
check("FAO-56 reference ET matches the worked example", abs(et0 - 3.9) < 0.15)
adv = irrigation_advice(6.0, kc_potato(Stage.TUBER_BULKING), 18.0, mm_at_100pct=4.0,
                        rotation_hours_at_100pct=20)
check("advice: mm, pivot % and run hours",
      adv.mm == round(6.0 * 1.15 / 0.85, 1) and adv.pivot_percent == 49 and adv.run_hours is not None)
check("wet soil means no irrigation", irrigation_advice(6.0, 1.15, 25.0).mm == 0.0)
check("more water means a slower pivot", pivot_percent(10.0, 4.0) == 40)

# 4. Photo queue survives a power cut
with tempfile.TemporaryDirectory() as d:
    root = Path(d) / "outbox"
    src = Path(d) / "photo.jpg"
    src.write_bytes(b"jpeg")
    box = Outbox(root, max_bytes=10_000_000)
    box.add(src, {"unit_id": "cheap-01"})
    sent_before_cut = box.flush(lambda p, m: False)          # Wi-Fi down
    box2 = Outbox(root, max_bytes=10_000_000)                 # "reboot"
    got = []
    box2.flush(lambda p, m: got.append(m) or True)
    check("queued photos survive Wi-Fi loss and a reboot", sent_before_cut == 0 and got == [{"unit_id": "cheap-01"}])

print(f"\nAll {checks} checks passed.")
