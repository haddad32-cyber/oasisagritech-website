// 3D centre pivot over a potato circle. Camera pods ride 1.5–2 m ahead of the drop hoses;
// as the arm turns, the field map paints itself in behind it (water stress, a clogged
// nozzle's dry ring, a weak wedge and a blight patch).
import { createViewer, mats, THREE } from "../../assets/js/viewer.js";
import { ironbowCss, reducedMotion } from "../../assets/js/ironbow.js";

const v = createViewer(document.getElementById("viewer"), { cameraPos: [4.6, 3.6, 4.9], target: [0, 0.25, 0] });
const R = 3.0;                       // field radius in scene units (= 450 m)
const M = R / 450;                   // metres -> scene units
const SPAN_Y = 0.42;
const TOWERS_M = [55, 110, 165, 220, 275, 330, 385, 440];
const SMART_M = [100, 250, 440];
const CHEAP_M = Array.from({ length: 36 }, (_, i) => 12 + i * 12).filter((m) => !SMART_M.some((s) => Math.abs(s - m) < 7));

// ---------- field: soil and potato ridges ----------
const soil = document.createElement("canvas");
soil.width = soil.height = 1024;
{
  const g = soil.getContext("2d");
  g.fillStyle = "#6b4a33"; g.fillRect(0, 0, 1024, 1024);
  for (let x = 0; x < 1024; x += 9) {
    g.fillStyle = `rgb(${52 + (x * 7) % 18},${108 + (x * 13) % 28},${50 + (x * 5) % 14})`;
    g.fillRect(x, 0, 5, 1024);
  }
  g.globalAlpha = 0.18;
  for (let i = 0; i < 1400; i++) { g.fillStyle = i % 2 ? "#2d5a2a" : "#8a6a48"; g.fillRect(Math.random() * 1024, Math.random() * 1024, 3, 3); }
}
const soilTex = new THREE.CanvasTexture(soil);
soilTex.colorSpace = THREE.SRGBColorSpace;
const field = new THREE.Mesh(new THREE.CircleGeometry(R, 128), new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.95 }));
field.rotation.x = -Math.PI / 2;
field.position.y = 0.002;
v.scene.add(field);
const sand = new THREE.Mesh(new THREE.RingGeometry(R, R + 0.9, 128), new THREE.MeshStandardMaterial({ color: 0xc9a46b, roughness: 1, transparent: true, opacity: 0.55 }));
sand.rotation.x = -Math.PI / 2;
v.scene.add(sand);

// ---------- the map that builds behind the arm ----------
const MAP = 512;
const mapCanvas = document.createElement("canvas");
mapCanvas.width = mapCanvas.height = MAP;
const mctx = mapCanvas.getContext("2d");
const mapTex = new THREE.CanvasTexture(mapCanvas);
mapTex.colorSpace = THREE.SRGBColorSpace;
const overlay = new THREE.Mesh(new THREE.CircleGeometry(R, 128), new THREE.MeshBasicMaterial({ map: mapTex, transparent: true, depthWrite: false, opacity: 0.85 }));
overlay.rotation.x = -Math.PI / 2;
overlay.position.y = 0.012;
v.scene.add(overlay);

// Field health value at (radius m, bearing deg): calm noise + three planted problems.
function health(rm, deg) {
  let s = 0.28 + 0.06 * Math.sin(rm * 0.05 + deg * 0.09) + 0.04 * Math.sin(deg * 0.31 - rm * 0.02);
  if (Math.abs(rm - 255) < 6) s += 0.45;                                              // clogged nozzle ring
  if (deg > 205 && deg < 245 && rm > 60) s += 0.28;                                   // sandy wedge
  const bx = 330 * Math.sin((120 * Math.PI) / 180), by = 330 * Math.cos((120 * Math.PI) / 180);
  const px = rm * Math.sin((deg * Math.PI) / 180), py = rm * Math.cos((deg * Math.PI) / 180);
  s += 0.6 * Math.exp(-((px - bx) ** 2 + (py - by) ** 2) / (2 * 22 ** 2));           // blight patch
  return s;
}
// Canvas: x = east, y = south (texture v runs downward); bearing 0 = north.
function paintWedge(fromDeg, toDeg) {
  const c = MAP / 2, scale = c / 450;
  for (let rm = 5; rm < 450; rm += 10) {
    for (let d = fromDeg; d < toDeg; d += 2) {
      mctx.fillStyle = ironbowCss(health(rm, d + 1), 0.92);
      mctx.beginPath();
      const a0 = ((d - 90) * Math.PI) / 180, a1 = ((d + 2.2 - 90) * Math.PI) / 180;
      mctx.arc(c, c, (rm + 5) * scale, a0, a1);
      mctx.arc(c, c, (rm - 5) * scale, a1, a0, true);
      mctx.fill();
    }
  }
  mapTex.needsUpdate = true;
}

// ---------- pivot structure ----------
const pipeMat = mats.metal();
const centre = new THREE.Group();
v.scene.add(centre);
for (let i = 0; i < 4; i++) {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.62, 8), pipeMat);
  const a = (i * Math.PI) / 2 + Math.PI / 4;
  leg.position.set(Math.cos(a) * 0.09, 0.29, Math.sin(a) * 0.09);
  leg.rotation.z = Math.cos(a) * 0.28; leg.rotation.x = -Math.sin(a) * 0.28;
  centre.add(leg);
}
const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 16), pipeMat);
riser.position.y = 0.3;
centre.add(riser);
const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.06), mats.dark());
panel.position.set(0.12, 0.2, 0);
centre.add(panel);

const arm = new THREE.Group();
v.scene.add(arm);
const span = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, R, 12), pipeMat);
span.rotation.z = Math.PI / 2;
span.position.set(R / 2, SPAN_Y, 0);
arm.add(span);
let prev = 0;
for (const t of TOWERS_M) {
  const x = t * M;
  // truss under the span between towers
  const mid = (prev + x) / 2, len = x - prev;
  const truss = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 6), pipeMat);
  truss.rotation.z = Math.PI / 2;
  truss.position.set(mid, SPAN_Y - 0.09, 0);
  arm.add(truss);
  for (const end of [prev, x]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, Math.hypot(len / 2, 0.09), 6), pipeMat);
    strut.position.set((end + mid) / 2, SPAN_Y - 0.045, 0);
    strut.rotation.z = Math.atan2(0.09, (mid - end)) + Math.PI / 2;
    arm.add(strut);
  }
  prev = x;
  // A-frame tower and wheels
  for (const z of [-0.09, 0.09]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, SPAN_Y + 0.02, 6), pipeMat);
    leg.position.set(x, SPAN_Y / 2, z / 2);
    leg.rotation.x = z > 0 ? -0.2 : 0.2;
    arm.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18), mats.dark());
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 0.05, z);
    arm.add(wheel);
  }
}

// drop hoses and spray, behind the arm (the arm turns toward its local +z, so behind is -z)
const sprayGeo = new THREE.BufferGeometry();
const DROPS = [];
for (let m = 15; m < 450; m += 15) DROPS.push(m * M);
const SPRAY_N = DROPS.length * 14;
const sprayPos = new Float32Array(SPRAY_N * 3);
sprayGeo.setAttribute("position", new THREE.BufferAttribute(sprayPos, 3));
const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ color: 0x9fe6ff, size: 0.018, transparent: true, opacity: 0.75, depthWrite: false }));
arm.add(spray);
const sprayState = Array.from({ length: SPRAY_N }, (_, i) => ({ x: DROPS[Math.floor(i / 14)], t: Math.random() }));
for (const x of DROPS) {
  const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, SPAN_Y - 0.14, 4), mats.dark());
  hose.position.set(x, (SPAN_Y + 0.14) / 2, -0.02);
  arm.add(hose);
}

// ---------- camera pods (ahead of the sprinklers, on short arms) ----------
const AHEAD = 0.16;                 // local +z = the way the arm is moving
function pod(xm, smart) {
  const g = new THREE.Group();
  g.position.set(xm * M, SPAN_Y + 0.02, AHEAD);
  const outrigger = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, AHEAD), pipeMat);
  outrigger.position.z = -AHEAD / 2;
  g.add(outrigger);
  const size = smart ? [0.13, 0.07, 0.09] : [0.07, 0.05, 0.06];
  const box = new THREE.Mesh(new THREE.BoxGeometry(...size), mats.shell());
  g.add(box);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(size[0] + 0.04, 0.008, size[2] + 0.04), mats.shell());
  hood.position.y = size[1] / 2 + 0.02;
  g.add(hood);
  const lenses = smart ? [-0.035, 0, 0.035] : [0];
  lenses.forEach((dx, i) => {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 12), smart && i === 2 ? mats.glow(0xf6a43a) : mats.lens());
    lens.position.set(dx, -size[1] / 2 - 0.004, 0);
    g.add(lens);
  });
  // view footprint on the crop: 10–12 m wide strip
  const h = SPAN_Y + 0.02;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, h, 4, 1, true),
    new THREE.MeshBasicMaterial({ color: smart ? 0xf6a43a : 0x5fd4cf, transparent: true, opacity: smart ? 0.16 : 0.08, side: THREE.DoubleSide, depthWrite: false }));
  cone.position.y = -h / 2;
  cone.rotation.y = Math.PI / 4;
  g.add(cone);
  arm.add(g);
  return g;
}
const smartPods = SMART_M.map((m) => pod(m, true));
const cheapPods = CHEAP_M.map((m) => pod(m, false));
const gps = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 16), mats.dark());
gps.position.set(0, 0.07, 0.02);
smartPods[2].add(gps);

// ---------- around the field ----------
const mast = new THREE.Group();
mast.position.set(-R - 0.35, 0, 1.1);
v.scene.add(mast);
const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8), pipeMat);
pole.position.y = 0.3;
mast.add(pole);
const head = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.06, 16), mats.shell());
head.position.y = 0.62;
mast.add(head);
const cups = new THREE.Group();
cups.position.y = 0.68;
mast.add(cups);
for (let i = 0; i < 3; i++) {
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), mats.shell());
  c.position.set(Math.cos((i * 2 * Math.PI) / 3) * 0.06, 0, Math.sin((i * 2 * Math.PI) / 3) * 0.06);
  cups.add(c);
}
const trap = new THREE.Group();
trap.position.set(2.05, 0, 2.05);
v.scene.add(trap);
const tpost = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 6), pipeMat);
tpost.position.y = 0.18;
trap.add(tpost);
const card = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.004), new THREE.MeshStandardMaterial({ color: 0xf2d230, roughness: 0.6 }));
card.position.y = 0.22;
trap.add(card);
const tcam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.04), mats.shell());
tcam.position.set(0, 0.36, 0.02);
trap.add(tcam);
const office = new THREE.Group();
office.position.set(-R - 0.6, 0, -2.3);
v.scene.add(office);
const hut = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.38), new THREE.MeshStandardMaterial({ color: 0xe9e0cf, roughness: 0.8 }));
hut.position.y = 0.15;
office.add(hut);
const roof = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.44), mats.dark());
roof.position.y = 0.315;
office.add(roof);
const ap = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), pipeMat);
ap.position.set(0, 0.73, 0);
centre.add(ap);

// ---------- motion ----------
const DEG_PER_S = reducedMotion() ? 0 : 9;      // one turn in 40 s
let bearing = 0, painted = 0, last = 0, running = true;
paintWedge(0, 2);
const btn = document.getElementById("scan3d");
btn?.addEventListener("click", () => {
  overlay.visible = !overlay.visible;
  btn.textContent = overlay.visible ? "Hide the map" : "Show the map";
});
const pauseBtn = document.getElementById("pause3d");
pauseBtn?.addEventListener("click", () => {
  running = !running;
  pauseBtn.textContent = running ? "Stop the pivot" : "Start the pivot";
});
if (!DEG_PER_S) paintWedge(0, 360);

v.onFrame((t) => {
  const dt = Math.min(0.05, t - last); last = t;
  if (running && DEG_PER_S) {
    bearing += DEG_PER_S * dt;
    const target = Math.floor(bearing);
    if (Math.floor(target / 360) > Math.floor(painted / 360)) {   // a new rotation: start a fresh map
      mctx.clearRect(0, 0, MAP, MAP);
      painted = Math.floor(target / 360) * 360;
    }
    if (target > painted) {
      paintWedge(painted % 360, (painted % 360) + (target - painted));
      painted = target;
    }
  }
  // scene: bearing 0 = north (-z), clockwise from above; the arm's local +x points outward
  arm.rotation.y = Math.PI / 2 - (bearing * Math.PI) / 180;
  cups.rotation.y = t * 3;
  for (let i = 0; i < SPRAY_N; i++) {
    const s = sprayState[i];
    s.t += dt * (running ? 1.6 : 0);
    if (s.t > 1) s.t -= 1;
    const spread = 0.12 * s.t;
    const ang = (i * 2.4) % (2 * Math.PI);
    sprayPos[i * 3] = s.x + Math.cos(ang) * spread * 0.5;
    sprayPos[i * 3 + 1] = 0.14 - 0.13 * s.t * s.t;
    sprayPos[i * 3 + 2] = -(0.05 + Math.abs(Math.sin(ang)) * spread);
  }
  sprayGeo.attributes.position.needsUpdate = true;
  spray.visible = running;
});

v.addHotspot(smartPods[2], [0, 0.05, 0], "Smart pod · end tower", "Pi 5 with colour, near-infrared and FLIR Lepton thermal cameras, an air sensor and the only GPS. Water stress and vigour.");
v.addHotspot(cheapPods[20], [0, 0.04, 0], "Cheap pod", "Pi Zero 2 W and one wide camera, every ~12 m. Photographs every ring for disease and pest damage.");
v.addHotspot(arm, [DROPS[18], 0.1, -0.05], "Sprinklers behind the pods", "Pods ride 1.5–2 m ahead of the drop hoses, so forward passes see dry leaves. Wet leaves read cool and would hide water stress.");
v.addHotspot(overlay, [-1.6, 1.6, 0.02], "The map", "Builds as the arm turns: a thin hot ring is a clogged nozzle, a growing round patch may be disease, a wedge is usually soil.");
v.addHotspot(mast, [0, 0.66, 0], "Weather station", "Ecowitt station and soil probes. Daily water need from FAO-56 and the potato crop coefficient for today's growth stage.");
v.addHotspot(trap, [0, 0.24, 0.01], "Trap camera", "A cheap pod over a yellow sticky card counts aphids, whitefly and leafminer flies twice a day.");
v.addHotspot(office, [0, 0.35, 0], "Office hub", "Raspberry Pi 5 with a 1 TB SSD: stores the photos, runs the AI and serves the Arabic/English dashboard. No internet needed.");
