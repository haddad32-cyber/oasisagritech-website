// PivotEye field lab: one rotation of a simulated 450 m pivot, then the same hot-spot
// and water logic the office hub runs (pivoteye-core.js, checked against the Python by
// tests/pivoteye-parity.test.mjs). Everything stays in the browser.
import { findHotspots, sectorsInRing, et0Fao56, irrigationAdvice, KC_POTATO } from "./pivoteye-core.js";
import { makeField, directions, SCENARIOS, RINGS, SMART_RINGS } from "./field-sim.js";
import { ironbowCss, reducedMotion } from "../../assets/js/ironbow.js";
import { esc } from "../../assets/js/kit.js";

const $ = (id) => document.getElementById(id);

// ===================== field scan =====================
const scenarioEl = $("pe-scenario"), layerEl = $("pe-layer"), passBtn = $("pe-pass"), weekBtn = $("pe-week");
const map = $("pe-map"), ctx = map.getContext("2d");
const listEl = $("pe-spots"), status = $("pe-status"), noteEl = $("pe-note");
scenarioEl.replaceChildren(...SCENARIOS.map((s) => new Option(s.name, s.id)));

const LAYERS = {
  disease: { name: "Suspected disease", hiw: true, metric: "disease" },
  cwsi: { name: "Water stress", hiw: true, metric: "cwsi" },
  ndvi: { name: "Plant vigour", hiw: false, metric: "ndvi" },
};
let week = 0, cur = null, prev = null, spots = [], sweep = 360, anim = 0;

function scenario() { return SCENARIOS.find((s) => s.id === scenarioEl.value); }

function colourFor(layer, v) {
  if (v === undefined) return null;
  if (layer === "disease") return v > 0 ? ironbowCss(0.55 + 0.45 * v) : "rgba(70,128,64,0.85)";
  if (layer === "cwsi") return ironbowCss(0.15 + v * 0.85);
  return ironbowCss(1.05 - v);                                   // low vigour = hot colour
}

function draw() {
  const dpr = Math.min(devicePixelRatio, 2);
  const size = map.clientWidth * dpr;
  if (map.width !== size) { map.width = size; map.height = size; }
  const c = size / 2, scale = (size / 2 - 6 * dpr) / RINGS;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#3b2c22";
  ctx.beginPath(); ctx.arc(c, c, RINGS * scale, 0, Math.PI * 2); ctx.fill();
  const layer = layerEl.value;
  const values = cur ? cur[layer] : null;
  const hot = new Set(spots.flatMap((s) => s.cells.map(([r, t]) => `${r},${t}`)));
  for (let ring = 0; ring < RINGS; ring++) {
    const n = sectorsInRing(ring);
    for (let s = 0; s < n; s++) {
      const a0 = (s / n) * 360, a1 = ((s + 1) / n) * 360;
      if (a0 >= sweep) continue;
      const k = `${ring},${s}`;
      let fill = values ? colourFor(layer, values.get(k)) : null;
      if (!fill) fill = "rgba(70,128,64,0.35)";                  // this layer isn't measured on this ring
      const r0 = ring * scale, r1 = (ring + 1) * scale - 0.6 * dpr;
      ctx.beginPath();
      ctx.arc(c, c, r1, ((a0 - 90) * Math.PI) / 180, ((Math.min(a1, sweep) - 90) * Math.PI) / 180);
      ctx.arc(c, c, r0, ((Math.min(a1, sweep) - 90) * Math.PI) / 180, ((a0 - 90) * Math.PI) / 180, true);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (sweep >= 360 && hot.has(k)) { ctx.strokeStyle = "#ffebb0"; ctx.lineWidth = 1.6 * dpr; ctx.stroke(); }
    }
  }
  // smart-pod rings and the arm
  ctx.setLineDash([4 * dpr, 5 * dpr]);
  ctx.strokeStyle = "rgba(246,164,58,0.55)"; ctx.lineWidth = 1 * dpr;
  for (const r of SMART_RINGS) { ctx.beginPath(); ctx.arc(c, c, (r + 0.5) * scale, 0, Math.PI * 2); ctx.stroke(); }
  ctx.setLineDash([]);
  if (sweep < 360) {
    const a = ((sweep - 90) * Math.PI) / 180;
    ctx.strokeStyle = "#eee6d6"; ctx.lineWidth = 3 * dpr;
    ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.cos(a) * RINGS * scale, c + Math.sin(a) * RINGS * scale); ctx.stroke();
  }
  ctx.fillStyle = "#eee6d6"; ctx.font = `${12 * dpr}px IBM Plex Sans, sans-serif`;
  ctx.fillText("N", c - 4 * dpr, 14 * dpr);
}

const TITLES = {
  ring: () => "Possible sprinkler fault",
  disease: () => "Suspected disease, please check",
  cwsi: () => "Water stress patch",
  ndvi: () => "Weak crop patch",
};
const TREND = { new: "New", growing: "Growing since last pass", stable: "Same as last pass", shrinking: "Shrinking" };

function renderSpots() {
  const rings = spots.filter((s) => s.kind === "ring").length;
  $("pe-cells").textContent = cur ? [...cur.disease.keys()].length.toLocaleString() : "–";
  $("pe-count").textContent = spots.length;
  $("pe-rings").textContent = rings;
  if (!spots.length) {
    listEl.innerHTML = `<div class="verdict" data-level="OK"><strong>No hot spots</strong>Nothing in this pass is clearly worse than the rest of the field or than last pass. No alarm is raised.</div>`;
    return;
  }
  listEl.innerHTML = spots.map((s) => {
    const d = directions(s.cells);
    const title = s.kind === "ring" ? TITLES.ring() : TITLES[s.metric]();
    const level = s.metric === "disease" ? "HIGH" : "INFO";
    const area = (s.cells.length * 100).toLocaleString();
    return `<div class="verdict" data-level="${level}"><strong>${esc(title)}</strong>${esc(d.text)} · about ${esc(area)} m² · ${esc(TREND[s.trend])}<br><span class="muted small">${esc(LAYERS[s.metric].name)} layer, ${s.cells.length} cells, ${s.severity.toFixed(2)} above the field median</span></div>`;
  }).join("");
}

function analyse() {
  spots = [];
  for (const [key, L] of Object.entries(LAYERS)) {
    spots.push(...findHotspots(cur[key], prev ? prev[key] : null, L.hiw, { metric: L.metric }));
  }
  spots.sort((a, b) => b.severity - a.severity);
  renderSpots();
}

function runPass(nextWeek) {
  const sc = scenario();
  if (nextWeek && cur) { prev = cur; week += 1; } else { prev = null; week = 0; }
  cur = makeField({ ...sc, seed: 11 + week * 7, growth: Math.min(1.8, week * 0.6) });
  noteEl.textContent = sc.note;
  spots = [];
  renderSpots();
  listEl.innerHTML = `<p class="muted small">Scanning…</p>`;
  status.textContent = `Pass ${week + 1}${prev ? ", compared with last week's pass" : ""}.`;
  cancelAnimationFrame(anim);
  if (reducedMotion()) { sweep = 360; draw(); analyse(); draw(); return; }
  sweep = 0;
  const start = performance.now();
  const step = (now) => {
    sweep = Math.min(360, ((now - start) / 2600) * 360);
    draw();
    if (sweep < 360) anim = requestAnimationFrame(step);
    else { analyse(); draw(); }
  };
  anim = requestAnimationFrame(step);
}

passBtn.addEventListener("click", () => runPass(false));
weekBtn.addEventListener("click", () => runPass(true));
scenarioEl.addEventListener("change", () => runPass(false));
layerEl.addEventListener("change", draw);
new ResizeObserver(draw).observe(map);
scenarioEl.value = "everything";
runPass(false);

// ===================== water calculator =====================
const PRESETS = {
  winter: { name: "Winter day (January)", tmax: 20, tmin: 8, rhmax: 92, rhmin: 45, wind: 2.2, solar: 12, doy: 20 },
  spring: { name: "Warm spring day (March)", tmax: 27, tmin: 13, rhmax: 85, rhmin: 30, wind: 2.8, solar: 20, doy: 80 },
  khamsin: { name: "Khamsin: hot, dry, windy (April)", tmax: 39, tmin: 20, rhmax: 45, rhmin: 10, wind: 6.5, solar: 22, doy: 105 },
};
const W = ["tmax", "tmin", "rhmax", "rhmin", "wind", "solar", "doy", "soil", "m100", "rot"].reduce((o, k) => ((o[k] = $(`pw-${k}`)), o), {});
const presetEl = $("pw-preset"), stageEl = $("pw-stage");
presetEl.replaceChildren(...Object.entries(PRESETS).map(([k, p]) => new Option(p.name, k)));
const STAGES = { pre_emergence: "Before emergence", emergence: "Emergence", canopy_development: "Canopy developing", tuber_bulking: "Tuber bulking", flowering: "Flowering", senescence: "Senescence" };
stageEl.replaceChildren(...Object.entries(STAGES).map(([k, n]) => new Option(`${n} (Kc ${KC_POTATO[k]})`, k)));
stageEl.value = "tuber_bulking";

function setPreset() {
  const p = PRESETS[presetEl.value];
  for (const k of ["tmax", "tmin", "rhmax", "rhmin", "wind", "solar", "doy"]) W[k].value = p[k];
  water();
}

function water() {
  const n = (k) => Number(W[k].value);
  const soil = W.soil.value === "" ? null : n("soil");
  const et0 = et0Fao56(n("tmax"), n("tmin"), n("rhmax"), n("rhmin"), n("wind"), n("solar"), 30, 30.4, n("doy"));
  const kc = KC_POTATO[stageEl.value];
  const a = irrigationAdvice(et0, kc, soil, { mmAt100: n("m100"), rotationHoursAt100: n("rot") });
  $("pw-et0").textContent = et0.toFixed(1) + " mm";
  $("pw-crop").textContent = (et0 * kc).toFixed(1) + " mm";
  $("pw-mm").textContent = a.mm.toFixed(1) + " mm";
  $("pw-pct").textContent = a.pivotPercent == null ? "–" : a.pivotPercent + " %";
  $("pw-hours").textContent = a.runHours == null ? "–" : a.runHours + " h";
  const v = $("pw-verdict");
  if (a.wet) {
    v.dataset.level = "OK";
    v.innerHTML = `<strong>No irrigation today</strong>The soil probes read at or above field capacity (22 %).`;
  } else {
    v.dataset.level = a.overApplies ? "INFO" : "OK";
    v.innerHTML = `<strong>Give ${a.mm.toFixed(1)} mm${a.pivotPercent != null ? `: set the pivot to ${a.pivotPercent} %` : ""}</strong>` +
      `The crop uses about ${(et0 * kc).toFixed(1)} mm today; ÷ 85 % application efficiency.` +
      (a.refill ? " +20 % because the soil is below the refill point (16 %)." : "") +
      (a.overApplies ? ` One full pass at 100 % already applies ${n("m100")} mm, more than today's need, so consider skipping a day.` : "");
  }
}
presetEl.addEventListener("change", setPreset);
for (const el of [...Object.values(W), stageEl]) el.addEventListener("input", water);
presetEl.value = "spring";
setPreset();
