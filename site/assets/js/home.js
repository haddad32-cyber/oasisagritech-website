// Builds the product list on the homepage from /data/products.json and gives each
// product a small live visual that shows what its sensor actually sees.
import { ironbow, ironbowCss, loopWhileVisible } from "./ironbow.js";
import { esc } from "./kit.js";

const list = document.getElementById("product-list");
const countEl = document.getElementById("product-count");

const visuals = {
  // 32×24 thermal frame of a pen: warm bodies drift, one group heats up.
  thermal(canvas) {
    const ctx = canvas.getContext("2d");
    const C = 32, R = 22;
    const animals = Array.from({ length: 7 }, (_, i) => ({ x: 5 + i * 3.6, y: 6 + (i % 3) * 5, p: i }));
    return (t) => {
      const w = canvas.width, h = canvas.height, cw = w / C, ch = h / R;
      for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
        let v = 0.12 + 0.05 * Math.sin(x * 0.4 + y * 0.3);
        for (const a of animals) {
          const ax = a.x + Math.sin(t * 0.4 + a.p) * 1.8, ay = a.y + Math.cos(t * 0.3 + a.p * 2) * 1.2;
          const fever = a.p === 3 ? 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(t * 0.6)) : 0;
          v += (0.55 + fever) * Math.exp(-((x - ax) ** 2 / 5 + (y - ay) ** 2 / 3.2));
        }
        ctx.fillStyle = ironbowCss(v);
        ctx.fillRect(x * cw, y * ch, cw + 1, ch + 1);
      }
    };
  },
  // Fish as particles; activity in the top half rises at "feeding time".
  fish(canvas) {
    const ctx = canvas.getContext("2d");
    const fish = Array.from({ length: 70 }, () => ({ x: Math.random(), y: 0.3 + Math.random() * 0.6, vx: (Math.random() - 0.5) * 0.002, vy: 0, a: Math.random() * 6 }));
    return (t) => {
      const w = canvas.width, h = canvas.height;
      const feeding = Math.sin(t * 0.35) > 0.35;
      ctx.fillStyle = "rgba(15,12,36,0.35)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(95,212,207,0.25)";
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
      ctx.setLineDash([]);
      if (feeding) for (let i = 0; i < 12; i++) { ctx.fillStyle = ironbowCss(0.85, 0.8); ctx.fillRect(((i * 97 + t * 40) % w), (t * 30 + i * 13) % (h * 0.2), 3, 3); }
      for (const f of fish) {
        const targetY = feeding ? 0.12 + 0.15 * Math.sin(f.a + t) : 0.55 + 0.3 * Math.sin(f.a + t * 0.2);
        f.vy += (targetY - f.y) * 0.0008;
        f.vx += Math.sin(t + f.a) * 0.00008;
        f.vx *= 0.99; f.vy *= 0.96;
        f.x = (f.x + f.vx + 1) % 1; f.y += f.vy;
        const speed = Math.min(1, Math.hypot(f.vx, f.vy) * 280);
        ctx.fillStyle = ironbowCss(0.35 + speed * 0.65);
        ctx.save(); ctx.translate(f.x * w, f.y * h); ctx.rotate(Math.atan2(f.vy, f.vx));
        ctx.beginPath(); ctx.ellipse(0, 0, 7, 2.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = "#eee6d6"; ctx.font = "13px IBM Plex Sans, sans-serif";
      ctx.fillText(feeding ? "Feeding: upper-half activity high" : "Routine swimming", 14, 22);
    };
  },
  // Scrolling spectrogram: pecks are short broadband clicks, the fan is a steady low band.
  audio(canvas) {
    const ctx = canvas.getContext("2d");
    const bins = 64;
    let col = 0;
    return (t, dt) => {
      const w = canvas.width, h = canvas.height;
      const step = Math.max(1, Math.round(dt * 120));
      ctx.drawImage(canvas, -step, 0);
      for (let s = 0; s < step; s++) {
        col++;
        const peck = Math.random() < 0.05 ? 1 : 0;
        const motor = Math.sin(t * 0.25) > 0.6 ? 1 : 0;
        for (let b = 0; b < bins; b++) {
          const f = b / bins;
          let v = 0.08 + Math.random() * 0.06;
          v += 0.45 * Math.exp(-((f - 0.08) ** 2) / 0.002); // fan hum
          if (motor) v += 0.5 * Math.exp(-((f - 0.22) ** 2) / 0.0015) + 0.2 * Math.exp(-((f - 0.44) ** 2) / 0.001);
          if (peck) v += 0.7 * (1 - f * 0.4);
          if (Math.sin(t * 1.3 + col * 0.01) > 0.97) v += 0.5 * Math.exp(-((f - 0.6) ** 2) / 0.004); // a call
          ctx.fillStyle = ironbowCss(v);
          ctx.fillRect(w - step + s, h - (b + 1) * (h / bins), 1, h / bins + 1);
        }
      }
    };
  },
  // Top-down pivot: the arm sweeps and the stress map paints in behind it,
  // showing a clogged-nozzle ring and a blight patch.
  pivot(canvas) {
    const ctx = canvas.getContext("2d");
    const rings = 30;
    const value = (r, a) => {
      let v = 0.25 + 0.06 * Math.sin(r * 0.7 + a * 3) + 0.04 * Math.sin(a * 11 - r);
      if (r === 17) v += 0.5;                                                  // dry ring
      const dx = r * Math.sin(a) - 21 * Math.sin(2.1), dy = r * Math.cos(a) - 21 * Math.cos(2.1);
      v += 0.65 * Math.exp(-(dx * dx + dy * dy) / 10);                         // blight patch
      return v;
    };
    const map = document.createElement("canvas"), mctx = map.getContext("2d");
    const step = 0.05;
    let done = 0;                                                              // wedges painted this turn
    return (t) => {
      const w = canvas.width, h = canvas.height, c = Math.min(w, h) / 2 - 8, cx = w / 2, cy = h / 2;
      const sweep = (t * 0.45) % (Math.PI * 2);
      if (map.width !== w || map.height !== h) { map.width = w; map.height = h; done = 0; }
      const upto = Math.floor(sweep / step);
      if (upto < done) { mctx.clearRect(0, 0, w, h); done = 0; }                // new rotation
      for (; done < upto; done++) {
        const a = done * step;
        for (let r = 1; r <= rings; r++) {
          mctx.fillStyle = ironbowCss(value(r, a), 0.92);
          mctx.beginPath();
          mctx.arc(cx, cy, (r / rings) * c, a - Math.PI / 2, a + step + 0.01 - Math.PI / 2);
          mctx.arc(cx, cy, ((r - 1) / rings) * c, a + step + 0.01 - Math.PI / 2, a - Math.PI / 2, true);
          mctx.fill();
        }
      }
      ctx.fillStyle = "#15122e"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#3d5e34";
      ctx.beginPath(); ctx.arc(cx, cy, c, 0, Math.PI * 2); ctx.fill();
      ctx.drawImage(map, 0, 0);
      ctx.strokeStyle = "#eee6d6"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(sweep) * c, cy - Math.cos(sweep) * c); ctx.stroke();
      for (let i = 1; i <= 8; i++) {
        ctx.fillStyle = i % 3 ? "#5fd4cf" : "#f6a43a";
        const r = (i / 8) * c;
        ctx.beginPath(); ctx.arc(cx + Math.sin(sweep) * r, cy - Math.cos(sweep) * r, i % 3 ? 2.5 : 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#eee6d6"; ctx.font = "13px IBM Plex Sans, sans-serif";
      ctx.fillText("Map builds as the pivot turns", 14, 22);
    };
  },
};

function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio, 2);
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
}

async function main() {
  const { products } = await (await fetch("/data/products.json")).json();
  countEl.textContent = `${products.length} products`;
  for (const p of products) {
    const row = document.createElement("article");
    row.className = "product-row";
    const facts = Object.entries(p.facts || {}).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
    row.innerHTML = `
      <a class="product-visual" href="${esc(p.url)}" aria-label="Open ${esc(p.name)}"><canvas></canvas><span class="tag">${esc(p.subject)}</span></a>
      <div>
        <p class="stage" style="--dot:${esc(p.stageColor || "#f6a43a")}">${esc(p.stage)}</p>
        <h3>${esc(p.name)}</h3>
        <p class="subject">${esc(p.subject)}</p>
        <p class="muted">${esc(p.summary)}</p>
        <dl class="kit-facts">${facts}</dl>
        <div class="actions"><a class="btn btn-heat" href="${esc(p.url)}">Open ${esc(p.name)}</a><a class="btn" href="${esc(p.url)}#build">Build kit</a></div>
      </div>`;
    list.append(row);
    const canvas = row.querySelector("canvas");
    fit(canvas);
    new ResizeObserver(() => fit(canvas)).observe(canvas);
    const draw = (visuals[p.visual] || visuals.thermal)(canvas);
    loopWhileVisible(canvas, draw);
  }
}
main();

// Paint the brand mark ramp once (used in header svg gradient fallback).
export { ironbow };
