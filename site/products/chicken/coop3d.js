// 3D barn corner: hens pecking at a feeder, a ventilation fan, and the sound node on a post.
// Each peck sends a ring of sound out toward the microphone grille.
import { createViewer, mats, THREE } from "../../assets/js/viewer.js";

const v = createViewer(document.getElementById("viewer"), { cameraPos: [5.4, 3.6, 5.8], target: [0, 0.8, 0] });

// Floor of litter
const floor = new THREE.Mesh(new THREE.CircleGeometry(3.6, 48), new THREE.MeshStandardMaterial({ color: 0x3a2f55, roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = 0.005;
v.scene.add(floor);

// Feeder pan
const feeder = new THREE.Group();
feeder.position.set(0.2, 0, 0.2);
v.scene.add(feeder);
const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 0.12, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9c2d6, metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }));
pan.position.y = 0.12;
feeder.add(pan);
const feed = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshStandardMaterial({ color: 0xf6a43a, roughness: 0.9 }));
feed.rotation.x = -Math.PI / 2;
feed.position.y = 0.14;
feeder.add(feed);
const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 12), mats.metal());
tube.position.y = 1.4;
feeder.add(tube);

// Hens
const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.8 });
const combMat = new THREE.MeshStandardMaterial({ color: 0xe2457e, roughness: 0.6 });
const beakMat = new THREE.MeshStandardMaterial({ color: 0xf6a43a, roughness: 0.5 });
function hen() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), bodyMat);
  body.scale.set(1.25, 0.95, 0.9);
  body.position.y = 0.28;
  g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 10), bodyMat);
  tail.position.set(-0.27, 0.38, 0);
  tail.rotation.z = 0.9;
  g.add(tail);
  const neck = new THREE.Group();
  neck.position.set(0.2, 0.38, 0);
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), bodyMat);
  head.position.set(0.08, 0.12, 0);
  neck.add(head);
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.025), combMat);
  comb.position.set(0.08, 0.23, 0);
  neck.add(comb);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 8), beakMat);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.19, 0.11, 0);
  neck.add(beak);
  for (const z of [-0.07, 0.07]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6), beakMat);
    leg.position.set(0, 0.07, z);
    g.add(leg);
  }
  return { g, neck };
}
const hens = Array.from({ length: 7 }, (_, i) => {
  const h = hen();
  const a = (i / 7) * Math.PI * 2;
  h.g.position.set(feeder.position.x + Math.cos(a) * 0.95, 0, feeder.position.z + Math.sin(a) * 0.95);
  h.g.lookAt(feeder.position.x, 0, feeder.position.z);
  h.g.rotateY(-Math.PI / 2);
  v.scene.add(h.g);
  return { ...h, phase: Math.random() * 10, rate: 0.6 + Math.random() * 0.8, pecked: false };
});

// Fan on a wall panel
const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 0.08), new THREE.MeshStandardMaterial({ color: 0x2b2559, roughness: 0.9 }));
wall.position.set(-1.6, 1.0, -2.2);
v.scene.add(wall);
const fan = new THREE.Group();
fan.position.set(-1.6, 1.15, -2.12);
v.scene.add(fan);
const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 10, 40), mats.metal());
fan.add(ring);
const blades = new THREE.Group();
fan.add(blades);
for (let i = 0; i < 5; i++) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.02), mats.dark());
  b.position.x = 0.23;
  const holder = new THREE.Group();
  holder.rotation.z = (i / 5) * Math.PI * 2;
  holder.add(b);
  blades.add(holder);
}

// Sound node on a post
const node = new THREE.Group();
node.position.set(1.9, 1.55, -1.1);
v.scene.add(node);
const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.9, 0.1), mats.metal());
post.position.set(1.9, 0.95, -1.32);
v.scene.add(post);
const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.36, 0.4), mats.shell());
node.add(box);
const lid = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 0.46), mats.dark());
lid.position.y = 0.2;
node.add(lid);
const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 24), new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.6, wireframe: false }));
grille.position.set(0.12, -0.39, 0);
node.add(grille);
for (let i = 0; i < 6; i++) {
  const slot = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.008, 6, 24), mats.dark());
  slot.rotation.x = Math.PI / 2;
  slot.position.set(0.12, -0.25 - i * 0.05, 0);
  node.add(slot);
}
const shtPocket = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.12), mats.pcb());
shtPocket.position.set(0.31, 0, 0.08);
node.add(shtPocket);

// Sound rings
const ringMat = () => new THREE.MeshBasicMaterial({ color: 0xffebb0, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
const waves = Array.from({ length: 14 }, () => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.0, 48), ringMat());
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  v.scene.add(m);
  return { m, age: 99 };
});
let wi = 0;
function emit(pos, color) {
  const w = waves[wi++ % waves.length];
  w.m.position.set(pos.x, 0.3, pos.z);
  w.m.material.color.setHex(color);
  w.age = 0;
  w.m.visible = true;
}

let fanOn = true;
const fanBtn = document.getElementById("fan3d");
fanBtn?.addEventListener("click", () => { fanOn = !fanOn; fanBtn.textContent = fanOn ? "Turn the fan off" : "Turn the fan on"; });

let last = 0, fanTimer = 0;
v.onFrame((t) => {
  const dt = Math.min(0.05, t - last); last = t;
  for (const h of hens) {
    const p = Math.sin((t + h.phase) * h.rate * 4);
    const dip = Math.max(0, p);
    h.neck.rotation.z = -dip * 1.1;
    if (p > 0.97 && !h.pecked) { h.pecked = true; emit(h.g.position, 0xffebb0); }
    if (p < 0.5) h.pecked = false;
  }
  if (fanOn) {
    blades.rotation.z += dt * 14;
    fanTimer += dt;
    if (fanTimer > 0.9) { fanTimer = 0; emit(new THREE.Vector3(-1.6, 0, -1.9), 0x7b3fe4); }
  }
  for (const w of waves) {
    if (!w.m.visible) continue;
    w.age += dt;
    const s = 0.1 + w.age * 1.6;
    w.m.scale.set(s, s, s);
    w.m.material.opacity = Math.max(0, 0.55 - w.age * 0.3);
    if (w.age > 1.9) w.m.visible = false;
  }
});

v.addHotspot(grille, [0, -0.1, 0.12], "Microphone chamber", "USB microphone in a louvred grille below the box, so the Pi and power supply stay out of the recording.");
v.addHotspot(shtPocket, [0.02, 0, 0], "Climate sensor", "SHT45 in a side pocket open to barn air. Temperature and humidity are logged with every clip.");
v.addHotspot(box, [0, 0.1, 0.21], "Electronics box", "Raspberry Pi 4 or Zero 2 W. Records 30 s every 5 minutes and keeps the original WAV.");
v.addHotspot(fan, [0, 0.6, 0.05], "Background noise", "Fans and feeder motors are recorded on purpose, labelled, and used as negative examples.");
