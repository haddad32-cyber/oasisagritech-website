// Barn audio analyser: computes the monitor.py features on a synthetic barn clip,
// a WAV file, or a 10-second recording from the visitor's microphone. A live
// spectrogram shows what the microphone hears. Nothing is uploaded.
import { measure, parseWav, encodeWav, synthBarn } from "./audio-features.js";
import { ironbow } from "../../assets/js/ironbow.js";

const $ = (id) => document.getElementById(id);
const spec = $("spec"), sctx = spec.getContext("2d");
const status = $("a-status");
let ctx = null, analyser = null, drawing = false;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0;
  }
  return ctx;
}

function fitSpec() {
  spec.width = spec.clientWidth * devicePixelRatio;
  spec.height = spec.clientHeight * devicePixelRatio;
  sctx.fillStyle = "#15122e";
  sctx.fillRect(0, 0, spec.width, spec.height);
}
fitSpec();

function drawSpectrogram() {
  if (drawing) return;
  drawing = true;
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const useful = Math.floor(bins.length * 0.5); // up to ~11 kHz at 44.1 kHz
  const step = 2 * devicePixelRatio;
  const tick = () => {
    analyser.getByteFrequencyData(bins);
    const w = spec.width, h = spec.height;
    sctx.drawImage(spec, -step, 0);
    const img = sctx.createImageData(step, h);
    for (let y = 0; y < h; y++) {
      const b = Math.floor((1 - y / h) * useful);
      const [r, g, bl] = ironbow(bins[b] / 255);
      for (let x = 0; x < step; x++) {
        const k = (y * step + x) * 4;
        img.data[k] = r * 255; img.data[k + 1] = g * 255; img.data[k + 2] = bl * 255; img.data[k + 3] = 255;
      }
    }
    sctx.putImageData(img, w - step, 0);
    requestAnimationFrame(tick);
  };
  tick();
}

function show(f, note = "") {
  $("a-rms").textContent = `${f.rms.toFixed(4)} (${(20 * Math.log10(Math.max(f.rms, 1e-9))).toFixed(1)} dBFS)`;
  $("a-zcr").textContent = Math.round(f.crossings_per_second).toLocaleString("en-US");
  $("a-clip").textContent = (f.clipped_fraction * 100).toFixed(3) + " %";
  const verdict = $("a-verdict");
  if (f.clipped_fraction > 0.001) {
    verdict.dataset.level = "INFO";
    verdict.innerHTML = "<strong>Gain too high</strong>More than 0.1 % of samples hit full scale. Lower the capture gain in alsamixer before starting a study.";
  } else if (f.rms < 0.002) {
    verdict.dataset.level = "INFO";
    verdict.innerHTML = "<strong>Very quiet</strong>The clip is near silence. Check the microphone and gain.";
  } else {
    verdict.dataset.level = "OK";
    verdict.innerHTML = "<strong>Usable level</strong>No clipping. This clip would be accepted by the field protocol." + (note ? " " + note : "");
  }
}

function playBuffer(samples, rate) {
  const c = audio();
  const buf = c.createBuffer(1, samples.length, rate);
  buf.copyToChannel(samples, 0);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(analyser);       // analyser only measures; it is never routed to the speakers,
  src.connect(c.destination);  // so a live microphone can't feed back
  src.start();
  drawSpectrogram();
  return src;
}

function offerDownload(samples, rate, name) {
  const blob = new Blob([encodeWav(samples, rate)], { type: "audio/wav" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name, textContent: "Download this clip as WAV" });
  status.append(" ", a);
}

$("a-demo").addEventListener("click", async () => {
  await audio().resume();
  const rate = 44100;
  const samples = synthBarn(rate, 10, { pecks: Number($("a-pecks").value), motor: $("a-motor").checked });
  show(measure(samples, rate), "Pecks raise the crossing rate; the motor burst between 3 and 6 s raises the level.");
  status.textContent = "Playing a synthetic 10 s barn clip: fan hum, feeder motor and pecks.";
  offerDownload(samples, rate, "synthetic-barn.wav");
  playBuffer(samples, rate);
});

$("a-file").addEventListener("change", async () => {
  const file = $("a-file").files[0];
  if (!file) return;
  await audio().resume();
  const bytes = await file.arrayBuffer();
  try {
    const { rate, samples } = parseWav(bytes);
    show(measure(samples, rate));
    status.textContent = `${file.name}: ${(samples.length / rate).toFixed(1)} s at ${rate} Hz, measured exactly as monitor.py does.`;
    playBuffer(samples, rate);
  } catch (e) {
    try {
      const decoded = await audio().decodeAudioData(bytes.slice(0));
      const samples = decoded.getChannelData(0);
      show(measure(samples, decoded.sampleRate));
      status.textContent = `${e.message}. Decoded with the browser instead, so values are approximate; convert with arecord settings for exact results.`;
      playBuffer(samples, decoded.sampleRate);
    } catch {
      status.textContent = "This file could not be read. Use a mono 16-bit PCM WAV.";
    }
  }
});

const TAP = `class Tap extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('tap',Tap)`;
$("a-mic").addEventListener("click", async () => {
  const btn = $("a-mic");
  const c = audio();
  await c.resume();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  } catch {
    status.textContent = "Microphone access was blocked. Allow it in the browser's site settings and try again.";
    return;
  }
  btn.disabled = true;
  await c.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: "text/javascript" })));
  const src = c.createMediaStreamSource(stream);
  const tap = new AudioWorkletNode(c, "tap");
  const chunks = [];
  tap.port.onmessage = (e) => chunks.push(e.data);
  src.connect(analyser);
  src.connect(tap);
  drawSpectrogram();
  for (let s = 10; s > 0; s--) {
    status.textContent = `Recording… ${s} s left. Automatic gain and noise suppression are off.`;
    await new Promise((r) => setTimeout(r, 1000));
  }
  src.disconnect(); tap.disconnect();
  stream.getTracks().forEach((t) => t.stop());
  const total = chunks.reduce((n, ch) => n + ch.length, 0);
  const samples = new Float32Array(total);
  let o = 0;
  for (const ch of chunks) { samples.set(ch, o); o += ch.length; }
  // Quantise to 16-bit so the numbers match what arecord + monitor.py would produce.
  for (let i = 0; i < samples.length; i++) samples[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))) / 32768;
  show(measure(samples, c.sampleRate));
  status.textContent = `Recorded ${(total / c.sampleRate).toFixed(1)} s at ${c.sampleRate} Hz.`;
  offerDownload(samples, c.sampleRate, "barn-recording.wav");
  btn.disabled = false;
});
