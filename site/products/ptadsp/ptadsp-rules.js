// PTADSP advisory rules: a line-for-line JavaScript port of replay() in
// kit/software/bench/ptadsp.py, so the browser lab and the Python bench agree.
// Pure module: runs in the browser and under `node --test`.

export const VERSION = "bench-flags-1.0.0";
export const FIELDS = ["timestamp", "device_id", "group_id", "thermal_flag", "behavior_flag", "temperature_c", "relative_humidity_pct", "sensor_ok", "calibration_ok"];
export const SCENARIOS = ["Normal", "Persistent dual signal", "Hot and humid", "Thermal signal only", "Sensor failure", "Calibration expired", "Missing minute"];
export const PERSISTENCE_MINUTES = 45;

const MINUTE = 60_000;
const TS = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

export function stamp(ms) {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function parseTimestamp(value) {
  const m = TS.exec(String(value).trim());
  if (!m) throw new Error("Timestamp must include timezone and fall on a whole minute");
  const [, y, mo, d, h, mi, s = "00", frac = "", tz] = m;
  if (Number(s) !== 0 || (frac && Number(frac) !== 0)) throw new Error("Timestamp must include timezone and fall on a whole minute");
  let offset = 0;
  if (tz !== "Z") {
    const sign = tz[0] === "-" ? -1 : 1;
    const digits = tz.slice(1).replace(":", "");
    offset = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60_000;
  }
  const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi) - offset;
  if (Number.isNaN(ms)) throw new Error("Invalid timestamp");
  return ms;
}

function toFloat(v) {
  const s = String(v).trim();
  if (s === "" || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$|^[+-]?(nan|inf|infinity)$/i.test(s)) throw new Error("could not convert string to float: '" + v + "'");
  return Number(s);
}

export function parseRow(row) {
  const keys = Object.keys(row);
  if (keys.length !== FIELDS.length || !FIELDS.every((f) => keys.includes(f)) || keys.some((k) => row[k] == null))
    throw new Error("Expected exactly the columns in sample.csv");
  const t = parseTimestamp(row.timestamp);
  const r = { ...row, timestamp: stamp(t) };
  for (const [k, prefix] of [["device_id", "EG-FARM-"], ["group_id", "EG-GROUP-"]]) {
    if (!new RegExp("^" + prefix + "[A-Z0-9]{4}$").test(r[k])) throw new Error("Invalid " + k);
  }
  for (const k of ["sensor_ok", "calibration_ok", "thermal_flag", "behavior_flag"]) {
    if (!["0", "1"].includes(String(r[k]))) throw new Error(k + " must be 0 or 1");
    r[k] = Number(r[k]);
  }
  for (const [k, low, high] of [["temperature_c", -60, 100], ["relative_humidity_pct", 0, 100]]) {
    r[k] = toFloat(r[k]);
    if (!Number.isFinite(r[k]) || !(low <= r[k] && r[k] <= high)) throw new Error(k + " outside bench input range");
  }
  return [t, r];
}

export function* fixture(name) {
  if (!SCENARIOS.includes(name)) throw new Error("Unknown scenario");
  const start = Date.UTC(2026, 0, 1);
  const hot = name === "Hot and humid";
  for (let minute = 0; minute <= 60; minute++) {
    if (name === "Missing minute" && minute === 30) continue;
    yield {
      timestamp: stamp(start + minute * MINUTE),
      device_id: "EG-FARM-T001",
      group_id: "EG-GROUP-G001",
      thermal_flag: Number(name !== "Normal"),
      behavior_flag: Number(!["Normal", "Thermal signal only"].includes(name)),
      temperature_c: hot ? 33 : 25,
      relative_humidity_pct: hot ? 75 : 55,
      sensor_ok: Number(name !== "Sensor failure" || minute !== 30),
      calibration_ok: Number(name !== "Calibration expired" || minute < 30),
    };
  }
}

const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : "00000000-0000-4000-8000-" + Math.random().toString(16).slice(2, 14).padEnd(12, "0"));

export function replay(inputs, { artifactHash = "browser-port" } = {}) {
  const states = new Map();
  const events = [];
  const normalized = [];
  let line = 1;
  for (const raw of inputs) {
    line++;
    let t, r;
    try { [t, r] = parseRow(raw); }
    catch (e) { throw new Error(`Row ${line}: ${e.message}`); }
    const key = r.device_id + "|" + r.group_id;
    let [prev, since, emitted] = states.get(key) || [null, null, false];
    if (prev !== null && t <= prev) throw new Error(`Row ${line}: duplicate or reversed timestamp for this group`);
    const base = { timestamp: r.timestamp, device_id: r.device_id, group_id: r.group_id };
    if (prev !== null && t - prev !== MINUTE) {
      since = null; emitted = false;
      events.push({ ...base, event_type: "maintenance.notice", reason: "observation gap" });
    }
    const healthy = r.sensor_ok && r.calibration_ok;
    if (!healthy) events.push({ ...base, event_type: "maintenance.notice", reason: "sensor or calibration invalid" });
    const eligible = healthy && r.thermal_flag && r.behavior_flag;
    if (eligible) since = since ?? t;
    else { since = null; emitted = false; }
    const duration = since !== null ? Math.trunc((t - since) / MINUTE) : 0;
    events.push({ ...r, event_type: "system.telemetry", persistence_minutes: duration });
    if (duration >= PERSISTENCE_MINUTES && !emitted) {
      const heat = r.temperature_c > 30 && r.relative_humidity_pct > 70;
      events.push({
        ...base, event_type: "anomaly.advisory", event_id: uuid(), severity: heat ? "INFO" : "HIGH",
        persistence_minutes: duration, model_version: VERSION, artifact_hash: artifactHash,
        environment: { temperature_c: r.temperature_c, relative_humidity_pct: r.relative_humidity_pct },
      });
      emitted = true;
    }
    states.set(key, [t, since, emitted]);
    normalized.push(r);
  }
  if (!normalized.length) throw new Error("The replay contains no observations");
  return { events, normalized, coverage: coverage(events), summary: summarize(events) };
}

export function coverage(events) {
  const spans = new Map();
  for (const e of events) {
    if (e.event_type !== "system.telemetry") continue;
    const key = e.device_id + "|" + e.group_id;
    const t = parseTimestamp(e.timestamp);
    const [first, , n] = spans.get(key) || [t, t, 0];
    spans.set(key, [first, t, n + 1]);
  }
  return [...spans].map(([key, [first, last, n]]) => {
    const [device_id, group_id] = key.split("|");
    const expected = Math.trunc((last - first) / MINUTE) + 1;
    return { device_id, group_id, observed_minutes: n, expected_minutes: expected, missing_minutes: expected - n, coverage_pct: Math.round((10000 * n) / expected) / 100 };
  });
}

export function summarize(events) {
  const count = (type) => events.filter((e) => e.event_type === type).length;
  return { observations: count("system.telemetry"), advisories: count("anomaly.advisory"), notices: count("maintenance.notice") };
}

export function parseCsvText(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!lines.length) throw new Error("The file is empty");
  const head = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const cells = l.split(",");
    if (cells.length !== head.length) return { __bad: true };
    return Object.fromEntries(head.map((h, i) => [h, cells[i].trim()]));
  });
}

export function evidencePacket(result, label) {
  return { scope: "Historical replay / audit only", label, created: stamp(Date.now()), minute_coverage: result.coverage, events: result.events, reviews: [] };
}
