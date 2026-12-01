// The PivotEye field lab must reach exactly the decisions the device software reaches.
// Same fields, weather and readings go through pivoteye-core.js and the Python kit code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { findHotspots, sectorsInRing, cellOf, cwsi, et0Fao56, irrigationAdvice } from "../site/products/pivoteye/pivoteye-core.js";
import { makeField, SCENARIOS } from "../site/products/pivoteye/field-sim.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOFTWARE = path.join(ROOT, "site/products/pivoteye/kit/software");
const PYTHON = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

function python(job) {
  const code = `
import json, sys
sys.path.insert(0, ${JSON.stringify(SOFTWARE)})
from pivoteye.hub.hotspots import find_hotspots
from pivoteye.hub.water import et0_fao56, irrigation_advice
from pivoteye.node.indices import cwsi
from pivoteye.geo import sectors_in_ring, cell_of
job = json.load(sys.stdin)
def grid(d):
    return None if d is None else {tuple(map(int, k.split(","))): v for k, v in d.items()}
out = {"spots": [], "water": [], "cwsi": [], "geo": []}
for f in job["fields"]:
    spots = find_hotspots(grid(f["cur"]), grid(f["prev"]), f["hiw"], metric=f["metric"])
    out["spots"].append([{"cells": [list(c) for c in s.cells], "kind": s.kind, "trend": s.trend,
                          "severity": round(s.severity, 9)} for s in spots])
for w in job["water"]:
    et0 = et0_fao56(*w["wx"])
    a = irrigation_advice(et0, w["kc"], w["soil"], mm_at_100pct=w["m100"], rotation_hours_at_100pct=w["rot"])
    out["water"].append({"et0": round(et0, 9), "mm": a.mm, "pct": a.pivot_percent, "hours": a.run_hours})
for c in job["cwsi"]:
    v = cwsi(*c)
    out["cwsi"].append(None if v is None else round(v, 9))
out["geo"] = [[sectors_in_ring(r) for r in range(60)], [list(cell_of(*p)) for p in job["points"]]]
print(json.dumps(out))
`;
  return JSON.parse(execFileSync(PYTHON, ["-c", code], { input: JSON.stringify(job), encoding: "utf-8", maxBuffer: 64 << 20 }));
}

const r9 = (x) => Math.round(x * 1e9) / 1e9;
const toObj = (m) => (m ? Object.fromEntries(m) : null);
const norm = (spots) => spots.map((s) => ({ cells: s.cells, kind: s.kind, trend: s.trend, severity: r9(s.severity) }))
  .sort((a, b) => JSON.stringify(a.cells).localeCompare(JSON.stringify(b.cells)));

// Fields: every lab scenario for every layer, plus pure noise at several seeds.
const fields = [];
for (const sc of SCENARIOS) {
  for (const seed of [1, 2, 3]) {
    const prev = makeField({ ...sc, seed, growth: 0 });
    const cur = makeField({ ...sc, seed: seed + 100, growth: 1 });
    for (const layer of ["cwsi", "ndvi", "disease"]) {
      fields.push({ name: `${sc.id}/${layer}/${seed}`, cur: cur[layer], prev: prev[layer], hiw: layer !== "ndvi", metric: layer });
    }
  }
}

let rnd = 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
const water = Array.from({ length: 40 }, () => ({
  wx: [24 + rand() * 20, 8 + rand() * 14, 60 + rand() * 40, 10 + rand() * 40, 0.5 + rand() * 4, 10 + rand() * 20, rand() * 200, 22 + rand() * 10, 1 + Math.floor(rand() * 365)],
  kc: [0.5, 0.825, 1.15, 0.95][Math.floor(rand() * 4)],
  soil: rand() < 0.3 ? null : 10 + rand() * 15,
  m100: 2 + rand() * 8,
  rot: 10 + rand() * 30,
}));
const cw = Array.from({ length: 60 }, () => [20 + rand() * 25, 18 + rand() * 25, rand() * 100]);
const points = Array.from({ length: 60 }, () => [rand() * 720 - 360, rand() * 450, 10]);

const py = python({
  fields: fields.map((f) => ({ cur: toObj(f.cur), prev: toObj(f.prev), hiw: f.hiw, metric: f.metric })),
  water, cwsi: cw, points,
});

test("same hot spots as the device on every scenario and layer", () => {
  fields.forEach((f, i) => {
    const js = norm(findHotspots(f.cur, f.prev, f.hiw, { metric: f.metric }));
    assert.deepEqual(js, norm(py.spots[i]), f.name);
  });
});

test("the scenarios actually exercise patches, rings and trends", () => {
  const all = py.spots.flat();
  assert.ok(all.some((s) => s.kind === "ring"), "no ring");
  assert.ok(all.some((s) => s.kind === "patch"), "no patch");
  assert.ok(all.some((s) => s.trend === "growing" || s.trend === "new"));
});

test("same water advice (FAO-56, pivot %, run hours) as the device", () => {
  water.forEach((w, i) => {
    const et0 = et0Fao56(...w.wx);
    const a = irrigationAdvice(et0, w.kc, w.soil, { mmAt100: w.m100, rotationHoursAt100: w.rot });
    assert.equal(r9(et0), py.water[i].et0, `et0 #${i}`);
    assert.deepEqual({ mm: a.mm, pct: a.pivotPercent, hours: a.runHours },
      { mm: py.water[i].mm, pct: py.water[i].pct, hours: py.water[i].hours }, `advice #${i}`);
  });
});

test("same water-stress index and grid geometry as the device", () => {
  cw.forEach((c, i) => {
    const v = cwsi(...c);
    assert.equal(v === null ? null : r9(v), py.cwsi[i], `cwsi #${i}`);
  });
  assert.deepEqual(Array.from({ length: 60 }, (_, r) => sectorsInRing(r)), py.geo[0]);
  assert.deepEqual(points.map((p) => cellOf(...p)), py.geo[1]);
});
