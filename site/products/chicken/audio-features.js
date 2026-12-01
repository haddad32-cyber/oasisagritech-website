// Barn audio features: a port of measure() in kit/software/monitor.py.
// rms                  root-mean-square level of the clip (full scale = 1)
// crossings_per_second sign changes per second; pecks and clicks push it up, motor hum keeps it low
// clipped_fraction     share of samples at full scale; above ~0.001 the gain is too high

export const CLIP_LEVEL = 32767 / 32768;

export function measure(samples, rate) {
  if (samples.length < 2) throw new Error("Need at least two samples");
  let energy = 0, crossings = 0, clipped = 0;
  let prevNeg = samples[0] < 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    energy += s * s;
    if (Math.abs(s) >= CLIP_LEVEL) clipped++;
    const neg = s < 0;
    if (i > 0 && neg !== prevNeg) crossings++;
    prevNeg = neg;
  }
  const count = samples.length;
  return { rms: Math.sqrt(energy / count), crossings_per_second: (crossings * rate) / count, clipped_fraction: clipped / count };
}

// Parse a mono 16-bit PCM WAV exactly as Python's wave module would read it.
export function parseWav(buffer) {
  const v = new DataView(buffer);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buffer.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= buffer.byteLength;) {
    const id = tag(o), size = v.getUint32(o + 4, true);
    if (id === "fmt ") fmt = { format: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    if (id === "data") data = { offset: o + 8, size: Math.min(size, buffer.byteLength - o - 8) };
    o += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error("WAV file is missing its format or data");
  if (fmt.format !== 1 || fmt.bits !== 16 || fmt.channels !== 1) throw new Error("Use mono 16-bit PCM WAV");
  const n = Math.floor(data.size / 2);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = v.getInt16(data.offset + i * 2, true) / 32768;
  return { rate: fmt.rate, samples };
}

// Encode Float32 samples as a mono 16-bit PCM WAV (for recordings made in the browser).
export function encodeWav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE");
  w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }
  return buf;
}

// A synthetic 10 s barn clip: fan hum, a feeder motor burst and pecks.
export function synthBarn(rate = 44100, seconds = 10, { pecks = 40, motor = true, seed = 7 } = {}) {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const n = rate * seconds;
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    s[i] = 0.05 * Math.sin(2 * Math.PI * 120 * t) + 0.02 * Math.sin(2 * Math.PI * 240 * t) + (rnd() - 0.5) * 0.02;
    if (motor && t > 3 && t < 6) s[i] += 0.12 * Math.sin(2 * Math.PI * 380 * t) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 7 * t));
  }
  for (let p = 0; p < pecks; p++) {
    const start = Math.floor(rnd() * (n - rate * 0.02));
    for (let k = 0; k < rate * 0.012; k++) s[start + k] += (rnd() - 0.5) * 0.7 * Math.exp(-k / (rate * 0.002));
  }
  return s;
}
