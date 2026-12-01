// Browser feature extractors must match the Python monitors on the same data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import * as fish from "../site/products/fish/fish-features.js";
import * as audio from "../site/products/chicken/audio-features.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PYTHON = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

test("fish: upper-half movement", () => {
  const W = 8, H = 4;
  const a = new Uint8Array(W * H).fill(80);
  const b = a.slice();
  b.fill(200, 0, W * 2);
  const r = fish.measure([a, b], W, H);
  assert.equal(r.moving_fraction, 0.5);
  assert.equal(r.upper_half_activity, 1);
});

test("fish: threshold is strictly greater than 15", () => {
  const a = new Uint8Array(16).fill(100);
  assert.equal(fish.measure([a, a.map((v) => v + 15)], 4, 4).moving_fraction, 0);
  assert.equal(fish.measure([a, a.map((v) => v + 16)], 4, 4).moving_fraction, 1);
});

test("fish: matches monitor.py on random frames", () => {
  const W = 40, H = 30, N = 6;
  let x = 3;
  const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) % 256;
  const frames = Array.from({ length: N }, () => Uint8Array.from({ length: W * H }, rnd));
  const dir = mkdtempSync(path.join(tmpdir(), "fish-"));
  const raw = path.join(dir, "frames.bin");
  writeFileSync(raw, Buffer.concat(frames.map((f) => Buffer.from(f))));
  const code = `
import sys, json, numpy as np
sys.path.insert(0, sys.argv[1])
import monitor
a = np.fromfile(sys.argv[2], dtype=np.uint8).reshape(${N}, ${H}, ${W})
np.save(sys.argv[2] + ".npy", a)
from pathlib import Path
print(json.dumps(monitor.measure(Path(sys.argv[2] + ".npy"))))`;
  const py = JSON.parse(execFileSync(PYTHON, ["-c", code, path.join(ROOT, "site/products/fish/kit/software"), raw], { encoding: "utf-8" }));
  const js = fish.measure(frames, W, H);
  assert.ok(Math.abs(js.moving_fraction - py.moving_fraction) < 1e-12);
  assert.ok(Math.abs(js.upper_half_activity - py.upper_half_activity) < 1e-12);
});

test("audio: WAV round trip and match with monitor.py", () => {
  const rate = 16000;
  const samples = audio.synthBarn(rate, 2, { pecks: 12 });
  const wav = audio.encodeWav(samples, rate);
  const parsed = audio.parseWav(wav);
  assert.equal(parsed.rate, rate);
  assert.equal(parsed.samples.length, samples.length);
  const dir = mkdtempSync(path.join(tmpdir(), "audio-"));
  const file = path.join(dir, "clip.wav");
  writeFileSync(file, Buffer.from(wav));
  const code = `
import sys, json
sys.path.insert(0, sys.argv[1])
import monitor
print(json.dumps(monitor.measure(sys.argv[2])))`;
  const py = JSON.parse(execFileSync(PYTHON, ["-c", code, path.join(ROOT, "site/products/chicken/kit/software"), file], { encoding: "utf-8" }));
  const js = audio.measure(parsed.samples, parsed.rate);
  assert.ok(Math.abs(js.rms - py.rms) < 1e-6, `rms ${js.rms} vs ${py.rms}`);
  assert.equal(Math.round(js.crossings_per_second * 1e6), Math.round(py.crossings_per_second * 1e6));
  assert.equal(js.clipped_fraction, py.clipped_fraction);
});

test("audio: rejects stereo", () => {
  const wav = new Uint8Array(audio.encodeWav(new Float32Array(10), 8000));
  new DataView(wav.buffer).setUint16(22, 2, true);
  assert.throws(() => audio.parseWav(wav.buffer), /mono 16-bit/);
});
