// Fish activity features: a port of measure() in kit/software/monitor.py.
// A pixel "moves" when its grey level changes by more than 15 between frames.
// moving_fraction     = mean share of moving pixels over the clip
// upper_half_activity = the same, counted only in the top half of the frame (surface feeding)

export const THRESHOLD = 15;

// RGBA bytes -> grey bytes using the OpenCV BGR2GRAY weights.
export function toGray(rgba, out = new Uint8Array(rgba.length / 4)) {
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  }
  return out;
}

// Moving share for one pair of frames, whole frame and upper half.
export function frameActivity(prev, cur, width, height) {
  if (prev.length !== cur.length || prev.length !== width * height) throw new Error("Expected equal-size grayscale frames");
  const half = Math.floor(height / 2) * width;
  let moving = 0, upper = 0;
  for (let i = 0; i < cur.length; i++) {
    if (Math.abs(cur[i] - prev[i]) > THRESHOLD) {
      moving++;
      if (i < half) upper++;
    }
  }
  return { moving: moving / cur.length, upper: half ? upper / half : 0 };
}

// Whole clip: an iterable of grey frames.
export function measure(frames, width, height) {
  let previous = null;
  const activity = [], upper = [];
  for (const frame of frames) {
    if (previous) {
      const a = frameActivity(previous, frame, width, height);
      activity.push(a.moving);
      upper.push(a.upper);
    }
    previous = frame;
  }
  if (!activity.length) throw new Error("Need at least two decoded frames");
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  return { moving_fraction: mean(activity), upper_half_activity: mean(upper) };
}

// Running averages for live sources (camera, simulation).
export class LiveMeter {
  constructor(width, height, window = 45) {
    Object.assign(this, { width, height, window, prev: null, history: [] });
  }
  push(gray) {
    if (this.prev) {
      this.history.push(frameActivity(this.prev, gray, this.width, this.height));
      if (this.history.length > this.window) this.history.shift();
    }
    this.prev = gray.slice();
    return this.value();
  }
  value() {
    if (!this.history.length) return null;
    const n = this.history.length;
    return {
      moving_fraction: this.history.reduce((s, h) => s + h.moving, 0) / n,
      upper_half_activity: this.history.reduce((s, h) => s + h.upper, 0) / n,
    };
  }
}
