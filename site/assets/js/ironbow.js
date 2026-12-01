// Ironbow thermal colour ramp shared by every visual on the site.
// t in [0,1] -> [r,g,b] in [0,1].
const STOPS = [
  [0.0, [0.10, 0.06, 0.24]],
  [0.22, [0.48, 0.25, 0.89]],
  [0.52, [0.89, 0.27, 0.49]],
  [0.78, [0.96, 0.64, 0.23]],
  [1.0, [1.0, 0.92, 0.69]],
];

export function ironbow(t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i];
    if (t <= p1) {
      const [p0, c0] = STOPS[i - 1];
      const k = (t - p0) / (p1 - p0);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export function ironbowCss(t, alpha = 1) {
  const [r, g, b] = ironbow(t);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${alpha})`;
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Run a draw loop only while the element is on screen.
export function loopWhileVisible(el, frame) {
  let raf = 0, visible = false, last = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frame(now / 1000, dt);
    if (visible && !reducedMotion()) raf = requestAnimationFrame(tick);
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }).observe(el);
  frame(0, 0);
}
