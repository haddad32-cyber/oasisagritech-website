// A simulated 450 m centre-pivot potato field, as the PivotEye hub sees it after one
// rotation: a polar grid of 10 m cells. Coverage matches the real build: the three
// smart units (rings 10, 25 and 40) measure water stress and vigour; the ~35 cheap
// cameras photograph every ring for disease. Deterministic for a given seed, so the
// browser lab and the Python parity test see the same field.
import { sectorsInRing } from "./pivoteye-core.js";

export const PIVOT_M = 450, CELL_M = 10, RINGS = PIVOT_M / CELL_M;
export const SMART_RINGS = [10, 25, 40];
export const TOWERS_M = [55, 110, 165, 220, 275, 330, 385, 440];

export const SCENARIOS = [
  { id: "healthy", name: "Healthy field", note: "Normal variation only. A good system stays quiet." },
  { id: "blight", name: "Late blight starting", note: "A small patch near tower 5 that grows between passes.", blight: { ring: 28, deg: 120, r: 2.2 } },
  { id: "sprinkler", name: "Clogged sprinkler", note: "One blocked nozzle leaves a thin dry ring all the way round.", dryRing: 25 },
  { id: "drystrip", name: "Dry, weak wedge", note: "A wedge of sandy soil: hotter canopy, lower vigour.", wedge: { from: 200, to: 245 } },
  { id: "everything", name: "A bad week", note: "Blight, a clogged nozzle and a weak wedge at once.", blight: { ring: 33, deg: 300, r: 2.6 }, dryRing: 10, wedge: { from: 40, to: 80 } },
];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const angDist = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * @param {object} o scenario fields plus seed (int) and growth (0..1: how far the blight has spread)
 * @returns {{cwsi: Map, ndvi: Map, disease: Map}} "ring,sector" -> value
 */
export function makeField(o) {
  const rand = rng(o.seed ?? 1);
  const cwsi = new Map(), ndvi = new Map(), disease = new Map();
  const growth = o.growth ?? 1;
  for (let ring = 0; ring < RINGS; ring++) {
    const n = sectorsInRing(ring);
    for (let s = 0; s < n; s++) {
      const deg = ((s + 0.5) / n) * 360;
      const k = `${ring},${s}`;
      // ---- disease: max detection score >= 0.5 in the cell, else 0 (hub rule) ----
      let d = rand() < 0.0015 ? 0.5 + rand() * 0.2 : 0;          // stray single detections
      if (o.blight) {
        const dr = ring - o.blight.ring;
        const da = (angDist(deg, o.blight.deg) / 360) * 2 * Math.PI * (ring + 0.5);   // cells along the arc
        const dist = Math.hypot(dr, da);
        const radius = o.blight.r * (0.55 + 0.45 * growth);
        if (dist <= radius) d = Math.max(d, 0.62 + 0.33 * (1 - dist / (radius + 0.01)) * (0.8 + 0.2 * rand()));
      }
      disease.set(k, Math.round(d * 1000) / 1000);
      // ---- water stress and vigour only where a smart unit passes ----
      if (!SMART_RINGS.includes(ring)) continue;
      let c = 0.32 + (rand() - 0.5) * 0.12;
      let v = 0.72 + (rand() - 0.5) * 0.08;
      if (o.dryRing === ring) c += 0.38;
      if (o.wedge && deg >= o.wedge.from && deg <= o.wedge.to) { c += 0.3; v -= 0.22; }
      cwsi.set(k, Math.round(Math.min(1, Math.max(0, c)) * 1000) / 1000);
      ndvi.set(k, Math.round(v * 1000) / 1000);
    }
  }
  return { cwsi, ndvi, disease };
}

/** Where to walk: nearest tower and distance toward the end or the centre, plus compass. */
export function directions(cells) {
  const meanR = cells.reduce((a, [r]) => a + (r + 0.5) * CELL_M, 0) / cells.length;
  let x = 0, y = 0;
  for (const [r, s] of cells) {
    const a = (((s + 0.5) / sectorsInRing(r)) * 2 * Math.PI);
    x += Math.sin(a); y += Math.cos(a);
  }
  const spread = Math.hypot(x, y) / cells.length;   // ~0 for a ring that goes all the way round
  const bearing = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
  let tower = 0;
  TOWERS_M.forEach((t, i) => { if (Math.abs(t - meanR) < Math.abs(TOWERS_M[tower] - meanR)) tower = i; });
  const off = Math.round(meanR - TOWERS_M[tower]);
  const where = Math.abs(off) < 5 ? "at" : `about ${Math.abs(off)} m toward the ${off > 0 ? "end" : "centre"} from`;
  const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(bearing / 45) % 8];
  return { tower: tower + 1, radius: Math.round(meanR), bearing, ring: spread < 0.35,
    text: spread < 0.35 ? `${Math.round(meanR)} m from the centre, all the way round` : `${where === "at" ? "At" : where.charAt(0).toUpperCase() + where.slice(1)} tower ${tower + 1}, heading ${compass}` };
}
