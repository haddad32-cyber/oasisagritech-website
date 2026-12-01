// PivotEye decision logic, ported line for line from the device software
// (kit/software/pivoteye: geo.py, node/indices.py, hub/hotspots.py, hub/water.py).
// tests/pivoteye-parity.test.mjs runs both on the same fields and weather and
// requires identical answers.

// ---------- helpers matching Python semantics ----------
const mod = (a, n) => ((a % n) + n) % n;

/** Python's round() for one value: ties go to the even neighbour. */
export function pyRound(x, digits = 0) {
  const k = 10 ** digits;
  const y = x * k;
  const f = Math.floor(y);
  const d = y - f;
  const r = d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1);
  return r / k;
}

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const n = v.length;
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

// ---------- geometry (geo.py) ----------
export function sectorsInRing(ring) {
  return Math.max(1, pyRound(2 * Math.PI * (ring + 0.5)));
}

export function cellOf(angleDeg, radiusM, cellM) {
  const ring = Math.floor(radiusM / cellM);
  const n = sectorsInRing(ring);
  const sector = mod(Math.floor((mod(angleDeg, 360) / 360) * n), n);
  return [ring, sector];
}

// ---------- water stress (node/indices.py) ----------
export function vpdKpa(airC, rhPct) {
  const es = 0.6108 * Math.exp((17.27 * airC) / (airC + 237.3));
  return es * (1 - rhPct / 100);
}

/** Crop Water Stress Index in [0,1], or null when the reading can't be trusted. */
export function cwsi(canopyC, airC, rhPct, a = 2.0, b = -1.9, upper = 5.0) {
  if (![canopyC, airC, rhPct].every(Number.isFinite)) return null;
  if (canopyC < airC - 8 || rhPct > 90 || rhPct < 0) return null;
  const lower = a + b * vpdKpa(airC, rhPct);
  const denom = upper - lower;
  if (denom <= 0) return null;
  return Math.min(1, Math.max(0, (canopyC - airC - lower) / denom));
}

// ---------- hot spots (hub/hotspots.py) ----------
export const MIN_THRESHOLD = 0.05, RING_FRACTION = 0.6, MAD_TO_SIGMA = 1.4826;
export const MIN_GROUP_CELLS = 2, MIN_RING_CELLS = 6;
const key = (r, s) => `${r},${s}`;
const unkey = (k) => k.split(",").map(Number);
const worse = (v, ref, higherIsWorse) => (higherIsWorse ? v - ref : ref - v);

/** values: Map "ring,sector" -> number */
function flagByField(values, higherIsWorse, z) {
  if (!values.size) return new Set();
  const vals = [...values.values()];
  const med = median(vals);
  const mad = median(vals.map((v) => Math.abs(v - med)));
  const limit = Math.max(z * MAD_TO_SIGMA * mad, MIN_THRESHOLD);
  return new Set([...values].filter(([, v]) => worse(v, med, higherIsWorse) > limit).map(([k]) => k));
}

function* neighbours([ring, s], byRing) {
  const n1 = sectorsInRing(ring);
  for (const r2 of [ring - 1, ring, ring + 1]) {
    const pool = byRing.get(r2);
    if (!pool) continue;
    const n2 = sectorsInRing(r2);
    const lo = -Math.floor((-s * n2) / n1) - 1;
    const hi = Math.floor(((s + 1) * n2) / n1);
    const seen = new Set();
    for (let x = lo; x <= hi; x++) {
      const t = mod(x, n2);
      if (seen.has(t)) continue;
      seen.add(t);
      if (pool.has(t) && !(r2 === ring && t === s)) yield [r2, t];
    }
  }
}

function group(flagged) {
  const byRing = new Map();
  for (const k of flagged) {
    const [r, s] = unkey(k);
    if (!byRing.has(r)) byRing.set(r, new Set());
    byRing.get(r).add(s);
  }
  const left = new Set(flagged);
  const groups = [];
  for (const start of flagged) {
    if (!left.has(start)) continue;
    left.delete(start);
    const comp = [start], stack = [start];
    while (stack.length) {
      for (const [r, t] of neighbours(unkey(stack.pop()), byRing)) {
        const k = key(r, t);
        if (left.has(k)) { left.delete(k); comp.push(k); stack.push(k); }
      }
    }
    groups.push(comp.map(unkey).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  }
  return groups;
}

function isRing(g) {
  if (g.length < MIN_RING_CELLS) return false;
  const count = new Map();
  for (const [r] of g) count.set(r, (count.get(r) || 0) + 1);
  return [...count].some(([r, c]) => c >= RING_FRACTION * sectorsInRing(r));
}

/**
 * Hot spots, worst first. current/previous: Map "ring,sector" -> value.
 * Returns [{cells:[[ring,sector],...], metric, severity, kind:"patch"|"ring", trend}]
 */
export function findHotspots(current, previous, higherIsWorse, { z = 3.0, jump = 0.15, metric = "", maxSpots = 10 } = {}) {
  if (!current.size) return [];
  const med = median([...current.values()]);
  const flagged = flagByField(current, higherIsWorse, z);
  if (previous && previous.size) {
    for (const [k, v] of current) if (previous.has(k) && worse(v, previous.get(k), higherIsWorse) > jump) flagged.add(k);
  }
  let prevGroups = [];
  const prevIndex = new Map();
  if (previous && previous.size) {
    prevGroups = group(flagByField(previous, higherIsWorse, z));
    prevGroups.forEach((g, i) => g.forEach(([r, s]) => prevIndex.set(key(r, s), i)));
  }
  const spots = [];
  for (const g of group(flagged)) {
    if (g.length < MIN_GROUP_CELLS) continue;
    const hit = new Set(g.map(([r, s]) => prevIndex.get(key(r, s))).filter((i) => i !== undefined));
    let trend = "new";
    if (hit.size) {
      const ratio = g.length / [...hit].reduce((n, i) => n + prevGroups[i].length, 0);
      trend = ratio > 1.2 ? "growing" : ratio < 0.8 ? "shrinking" : "stable";
    }
    const severity = g.reduce((s, [r, t]) => s + Math.abs(current.get(key(r, t)) - med), 0) / g.length;
    spots.push({ cells: g, metric, severity, kind: isRing(g) ? "ring" : "patch", trend });
  }
  spots.sort((a, b) => b.severity - a.severity);
  return spots.slice(0, maxSpots);
}

// ---------- water need (hub/water.py) ----------
const GSC = 0.082, SIGMA = 4.903e-9;
export const KC_POTATO = { pre_emergence: 0.5, emergence: 0.5, canopy_development: 0.825, tuber_bulking: 1.15, flowering: 1.15, senescence: 0.95 };
const e0 = (t) => 0.6108 * Math.exp((17.27 * t) / (t + 237.3));

/** FAO-56 Penman-Monteith daily reference evapotranspiration, mm/day. */
export function et0Fao56(tmax, tmin, rhMax, rhMin, u2, rsMj, elevM, latDeg, doy) {
  const tmean = (tmax + tmin) / 2;
  const pressure = 101.3 * ((293 - 0.0065 * elevM) / 293) ** 5.26;
  const gamma = 0.000665 * pressure;
  const es = (e0(tmax) + e0(tmin)) / 2;
  const ea = ((e0(tmin) * rhMax) / 100 + (e0(tmax) * rhMin) / 100) / 2;
  const delta = (4098 * e0(tmean)) / (tmean + 237.3) ** 2;
  const phi = (latDeg * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
  const decl = 0.409 * Math.sin((2 * Math.PI * doy) / 365 - 1.39);
  const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(decl))));
  const ra = ((24 * 60) / Math.PI) * GSC * dr * (ws * Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.sin(ws));
  const rso = (0.75 + 2e-5 * elevM) * ra;
  const rns = 0.77 * rsMj;
  const rel = rso > 0 ? Math.min(rsMj / rso, 1) : 0;
  const tk4 = ((tmax + 273.16) ** 4 + (tmin + 273.16) ** 4) / 2;
  const rnl = SIGMA * tk4 * (0.34 - 0.14 * Math.sqrt(Math.max(ea, 0))) * (1.35 * rel - 0.35);
  const rn = rns - rnl;
  const num = 0.408 * delta * rn + ((gamma * 900) / (tmean + 273)) * u2 * (es - ea);
  return Math.max(num / (delta + gamma * (1 + 0.34 * u2)), 0);
}

export function pivotPercent(mm, mmAt100) {
  if (mm <= 0) return null;
  return Math.max(5, Math.min(100, pyRound((100 * mmAt100) / mm)));
}

/** {mm, pivotPercent, runHours, wet, refill, overApplies} — the same numbers as irrigation_advice. */
export function irrigationAdvice(et0, kc, soilVwc, { fieldCapacity = 22, refill = 16, efficiency = 0.85, mmAt100 = null, rotationHoursAt100 = null } = {}) {
  if (soilVwc != null && soilVwc >= fieldCapacity) return { mm: 0, pivotPercent: null, runHours: null, wet: true, refill: false, overApplies: false, cropUse: et0 * kc };
  let mm = (et0 * kc) / efficiency;
  const needsRefill = soilVwc != null && soilVwc < refill;
  if (needsRefill) mm *= 1.2;
  mm = pyRound(mm, 1);
  const pct = mmAt100 != null ? pivotPercent(mm, mmAt100) : null;
  const runHours = pct != null && rotationHoursAt100 != null ? pyRound((rotationHoursAt100 * 100) / pct, 1) : null;
  return { mm, pivotPercent: pct, runHours, wet: false, refill: needsRefill, overApplies: pct != null && mm < mmAt100, cropUse: et0 * kc };
}
