// Fish activity analyser: runs the monitor.py features on a simulated tank, the
// visitor's camera or a video file. Everything stays in the browser.
import { toGray, LiveMeter, measure } from "./fish-features.js";
import { ironbowCss } from "../../assets/js/ironbow.js";

const W = 320, H = 180;
const $ = (id) => document.getElementById(id);
const view = $("fish-view"), vctx = view.getContext("2d", { willReadFrequently: true });
const chart = $("fish-chart"), cctx = chart.getContext("2d");
const sourceEl = $("fish-source"), fileEl = $("fish-file"), feedBtn = $("fish-feed"), status = $("fish-status");
view.width = W; view.height = H;

let meter = new LiveMeter(W, H);
let series = [];
let video = null, stream = null, feeding = false;

// ---- simulated tank (same picture a fixed camera would see) ----
const sim = Array.from({ length: 36 }, (_, i) => ({ x: Math.random() * W, y: H * (0.5 + Math.random() * 0.4), vx: (Math.random() - 0.5) * 1.5, vy: 0, a: i }));
function drawSim(t) {
  const g = vctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#1c4f6b"); g.addColorStop(1, "#0e2236");
  vctx.fillStyle = g; vctx.fillRect(0, 0, W, H);
  for (const f of sim) {
    const target = feeding ? H * (0.1 + 0.12 * Math.abs(Math.sin(f.a + t))) : H * (0.6 + 0.25 * Math.sin(f.a + t * 0.2));
    f.vy += (target - f.y) * (feeding ? 0.03 : 0.01);
    f.vx += Math.sin(t * 2 + f.a) * (feeding ? 0.35 : 0.05);
    f.vx *= 0.96; f.vy *= 0.88;
    f.x = (f.x + f.vx + W) % W; f.y += f.vy;
    vctx.fillStyle = "#c9d6de";
    vctx.beginPath(); vctx.ellipse(f.x, f.y, 6, 2.4, Math.atan2(f.vy, f.vx), 0, Math.PI * 2); vctx.fill();
  }
  if (feeding) { vctx.fillStyle = "#e8b86b"; for (let i = 0; i < 18; i++) vctx.fillRect((i * 53 + t * 20) % W, (t * 14 + i * 9) % (H * 0.25), 2, 2); }
}

function drawChart() {
  const w = (chart.width = chart.clientWidth * devicePixelRatio), h = (chart.height = chart.clientHeight * devicePixelRatio);
  cctx.clearRect(0, 0, w, h);
  const max = Math.max(0.05, ...series.map((s) => Math.max(s.moving_fraction, s.upper_half_activity))) * 1.15;
  const line = (key, color) => {
    cctx.strokeStyle = color; cctx.lineWidth = 2 * devicePixelRatio; cctx.beginPath();
    series.forEach((s, i) => { const x = (i / 299) * w, y = h - (s[key] / max) * h; i ? cctx.lineTo(x, y) : cctx.moveTo(x, y); });
    cctx.stroke();
  };
  line("moving_fraction", ironbowCss(0.45));
  line("upper_half_activity", ironbowCss(0.85));
}

function show(v) {
  if (!v) return;
  $("f-moving").textContent = (v.moving_fraction * 100).toFixed(1) + " %";
  $("f-upper").textContent = (v.upper_half_activity * 100).toFixed(1) + " %";
  const ratio = v.moving_fraction ? v.upper_half_activity / v.moving_fraction : 0;
  $("f-ratio").textContent = ratio.toFixed(2);
  series.push(v);
  if (series.length > 300) series.shift();
}

let raf = 0;
function loop(ms) {
  const t = ms / 1000;
  if (sourceEl.value === "sim") drawSim(t);
  else if (video && video.readyState >= 2) vctx.drawImage(video, 0, 0, W, H);
  else { raf = requestAnimationFrame(loop); return; }
  show(meter.push(toGray(vctx.getImageData(0, 0, W, H).data)));
  drawChart();
  raf = requestAnimationFrame(loop);
}

function stopSource() {
  stream?.getTracks().forEach((tr) => tr.stop());
  stream = null;
  if (video) { video.pause(); video.remove(); video = null; }
  meter = new LiveMeter(W, H); series = [];
}

async function setSource() {
  stopSource();
  feedBtn.hidden = sourceEl.value !== "sim";
  fileEl.closest("label").hidden = sourceEl.value !== "file";
  status.textContent = "";
  if (sourceEl.value === "camera") {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: false });
      video = Object.assign(document.createElement("video"), { srcObject: stream, muted: true, playsInline: true });
      await video.play();
      status.textContent = "Camera on. Point it at the tank and keep it still.";
    } catch {
      status.textContent = "Camera access was blocked. Allow it in the browser's site settings, or use a video file.";
      sourceEl.value = "sim";
      feedBtn.hidden = false;
    }
  }
}

fileEl.addEventListener("change", async () => {
  const file = fileEl.files[0];
  if (!file) return;
  stopSource();
  status.textContent = "Measuring the whole clip at 15 frames per second…";
  video = Object.assign(document.createElement("video"), { src: URL.createObjectURL(file), muted: true, playsInline: true });
  await new Promise((r) => (video.onloadedmetadata = r));
  // Whole-clip measurement, frame by frame, matching monitor.py's per-recording row.
  const frames = [];
  for (let t = 0; t < video.duration && frames.length < 1800; t += 1 / 15) {
    video.currentTime = t;
    await new Promise((r) => (video.onseeked = r));
    vctx.drawImage(video, 0, 0, W, H);
    frames.push(toGray(vctx.getImageData(0, 0, W, H).data));
  }
  try {
    const result = measure(frames, W, H);
    const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
    show(result);
    drawChart();
    const csv = `sha256,group,label,moving_fraction,upper_half_activity\n${digest},${$("fish-group").value || "tank1-day1"},,${result.moving_fraction},${result.upper_half_activity}\n`;
    status.innerHTML = `Measured ${frames.length} frames. `;
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: file.name.replace(/\.[^.]+$/, "") + "-features.csv", textContent: "Download the feature row (CSV)" });
    status.append(a);
  } catch (e) {
    status.textContent = e.message;
  }
  video.play().catch(() => {});
  video.loop = true;
});

sourceEl.addEventListener("change", setSource);
feedBtn.addEventListener("click", () => {
  feeding = !feeding;
  feedBtn.textContent = feeding ? "Stop feeding" : "Start feeding";
});
setSource();
new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) raf = requestAnimationFrame(loop); }).observe(view);
