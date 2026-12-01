// PTADSP replay lab: scenario replay with a minute scrubber, and CSV import that
// runs the same rules as the Python bench on the visitor's own file (nothing is uploaded).
import { SCENARIOS, fixture, replay, parseCsvText, evidencePacket, PERSISTENCE_MINUTES } from "./ptadsp-rules.js";
import { esc } from "../../assets/js/kit.js";

const $ = (id) => document.getElementById(id);
const scenarioEl = $("scenario"), minuteEl = $("minute"), clockEl = $("clock");
const tracksEl = $("tracks"), verdictEl = $("verdict");

scenarioEl.replaceChildren(...SCENARIOS.map((s) => new Option(s, s)));
scenarioEl.value = "Persistent dual signal";

const explain = {
  "Normal": "Neither channel flags the group, so no clock starts.",
  "Persistent dual signal": "Thermal and behaviour agree every minute. The advisory fires once the clock reaches 45 minutes.",
  "Hot and humid": "Above 30 °C and 70 % humidity, a sustained signal is downgraded to INFO because heat stress alone can explain it.",
  "Thermal signal only": "Heat without a behaviour change never starts the clock.",
  "Sensor failure": "The sensor fails at minute 30. The clock restarts and cannot reach 45 minutes again within the hour.",
  "Calibration expired": "From minute 30 every observation is invalid. Each one raises a maintenance notice instead of counting.",
  "Missing minute": "Minute 30 never arrived. The gap restarts the clock and is recorded as missing coverage.",
};

let current;

function runScenario() {
  current = replay([...fixture(scenarioEl.value)]);
  draw();
}

function draw() {
  const minute = Number(minuteEl.value);
  clockEl.textContent = `00:${String(minute).padStart(2, "0")}`;
  const tel = new Map();
  const faults = new Set();
  let advisory = null;
  for (const e of current.events) {
    const m = new Date(e.timestamp).getUTCMinutes() + (new Date(e.timestamp).getUTCHours() ? 60 : 0);
    if (e.event_type === "system.telemetry") tel.set(m, e);
    if (e.event_type === "maintenance.notice") faults.add(m);
    if (e.event_type === "anomaly.advisory" && m <= minute && !advisory) advisory = { ...e, minute: m };
  }
  const rows = [
    ["Thermal", (e) => e.thermal_flag],
    ["Behaviour", (e) => e.behavior_flag],
    ["Device health", (e) => e.sensor_ok && e.calibration_ok],
    ["Clock", (e) => e.persistence_minutes > 0 || (e.thermal_flag && e.behavior_flag && e.sensor_ok && e.calibration_ok)],
  ];
  tracksEl.replaceChildren(...rows.map(([name, test], idx) => {
    const track = document.createElement("div");
    track.className = "track";
    const strip = document.createElement("div");
    strip.className = "strip";
    strip.setAttribute("aria-hidden", "true");
    for (let t = 0; t <= 60; t++) {
      const i = document.createElement("i");
      const e = tel.get(t);
      if (!e) i.className = "gap";
      else if (idx === 2 && !test(e)) i.className = "fault";
      else i.className = test(e) ? "on" : "off";
      if (t > minute) i.classList.add("future");
      strip.append(i);
    }
    track.append(name, strip);
    return track;
  }));
  const e = tel.get(minute);
  const clock = e ? e.persistence_minutes : 0;
  $("r-clock").textContent = `${clock} / ${PERSISTENCE_MINUTES} min`;
  $("r-env").textContent = e ? `${e.temperature_c} °C · ${e.relative_humidity_pct} %` : "No data";
  $("r-notices").textContent = [...faults].filter((m) => m <= minute).length;
  if (advisory) {
    verdictEl.dataset.level = advisory.severity;
    verdictEl.innerHTML = `<strong>${advisory.severity} advisory at 00:${String(advisory.minute).padStart(2, "0")} UTC</strong>${esc(explain[scenarioEl.value])}`;
  } else {
    verdictEl.dataset.level = "OK";
    verdictEl.innerHTML = `<strong>No advisory at this minute</strong>${esc(explain[scenarioEl.value])}`;
  }
}

scenarioEl.addEventListener("change", runScenario);
minuteEl.addEventListener("input", draw);
runScenario();

// ---------- CSV import ----------
const fileEl = $("csv"), csvOut = $("csv-result");
let lastPacket = null;

fileEl.addEventListener("change", async () => {
  const file = fileEl.files[0];
  if (!file) return;
  try {
    const result = replay(parseCsvText(await file.text()));
    lastPacket = evidencePacket(result, file.name);
    const { observations, advisories, notices } = result.summary;
    const rows = result.events.filter((e) => e.event_type !== "system.telemetry")
      .map((e) => `<tr><td>${esc(e.timestamp)}</td><td>${esc(e.device_id)}</td><td>${esc(e.group_id)}</td><td>${e.event_type === "anomaly.advisory" ? `<strong>${esc(e.severity)}</strong> advisory` : esc(e.reason)}</td></tr>`).join("");
    const cov = result.coverage.map((c) => `${esc(c.group_id)} on ${esc(c.device_id)}: ${c.coverage_pct}% (${c.missing_minutes} missing)`).join("<br>");
    csvOut.innerHTML = `
      <div class="verdict" data-level="${advisories ? "HIGH" : "OK"}"><strong>${observations} observations · ${advisories} advisories · ${notices} maintenance notices</strong>${cov}</div>
      ${rows ? `<div class="events table-scroll"><table class="data"><thead><tr><th>Time (UTC)</th><th>Device</th><th>Group</th><th>Event</th></tr></thead><tbody>${rows}</tbody></table></div>` : ""}
      <div class="actions"><button class="btn" id="dl-evidence" type="button">Download evidence JSON</button></div>`;
    $("dl-evidence").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(lastPacket, null, 2)], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name.replace(/\.csv$/i, "") + "-evidence.json" });
      a.click();
      URL.revokeObjectURL(a.href);
    });
  } catch (err) {
    csvOut.innerHTML = `<div class="verdict" data-level="ERROR"><strong>No run created</strong>${esc(err.message)}. Compare your header and values with sample.csv.</div>`;
  }
});
