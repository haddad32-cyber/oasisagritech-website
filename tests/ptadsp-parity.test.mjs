// The browser lab must make exactly the decisions the Python bench makes.
// Runs every scenario (and sample.csv) through both and compares event by event.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { SCENARIOS, fixture, replay, parseCsvText } from "../site/products/ptadsp/ptadsp-rules.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BENCH = path.join(ROOT, "site/products/ptadsp/kit/software/bench");
const PYTHON = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

const shape = (events) => events.map((e) => ({
  type: e.event_type, t: e.timestamp, severity: e.severity ?? null, reason: e.reason ?? null,
  minutes: e.persistence_minutes ?? null,
}));

function python(scenario, csvPath) {
  const code = `
import csv, json, sys
sys.path.insert(0, ${JSON.stringify(BENCH)})
import ptadsp
db = ptadsp.connect(":memory:")
src = sys.argv[1]
if src == "csv":
    with open(sys.argv[2], encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
else:
    rows = list(ptadsp.fixture(src))
run = ptadsp.replay(db, "parity", rows)
p = ptadsp.packet(db, run)
print(json.dumps({"events": p["events"], "coverage": p["minute_coverage"]}))
`;
  const args = csvPath ? ["-c", code, "csv", csvPath] : ["-c", code, scenario];
  return JSON.parse(execFileSync(PYTHON, args, { encoding: "utf-8" }));
}

for (const scenario of SCENARIOS) {
  test(`parity: ${scenario}`, () => {
    const py = python(scenario);
    const js = replay([...fixture(scenario)]);
    assert.deepEqual(shape(js.events), shape(py.events));
    assert.deepEqual(js.coverage, py.coverage);
  });
}

test("parity: sample.csv import", () => {
  const csvPath = path.join(BENCH, "sample.csv");
  const py = python(null, csvPath);
  const js = replay(parseCsvText(readFileSync(csvPath, "utf-8")));
  assert.deepEqual(shape(js.events), shape(py.events));
});

test("documented expectations", () => {
  const s = (name) => replay([...fixture(name)]).summary;
  assert.deepEqual(s("Persistent dual signal"), { observations: 61, advisories: 1, notices: 0 });
  assert.deepEqual(s("Normal"), { observations: 61, advisories: 0, notices: 0 });
  assert.equal(replay([...fixture("Hot and humid")]).events.find((e) => e.event_type === "anomaly.advisory").severity, "INFO");
  assert.deepEqual(s("Calibration expired"), { observations: 61, advisories: 0, notices: 31 });
  assert.deepEqual(s("Missing minute"), { observations: 60, advisories: 0, notices: 1 });
});

test("rejects bad input like the bench", () => {
  const rows = [...fixture("Normal")];
  assert.throws(() => replay([rows[0], rows[0]]), /duplicate or reversed/);
  assert.throws(() => replay([{ ...rows[0], extra: "1" }]), /Expected exactly the columns/);
  assert.throws(() => replay([{ ...rows[0], device_id: "farm-1" }]), /Invalid device_id/);
  assert.throws(() => replay([{ ...rows[0], timestamp: "2026-01-01T00:00:30Z" }]), /whole minute/);
  assert.throws(() => replay([{ ...rows[0], relative_humidity_pct: "140" }]), /outside bench input range/);
  assert.throws(() => replay([]), /no observations/);
});
