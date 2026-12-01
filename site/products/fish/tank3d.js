// 3D tank with a schooling fish group, the camera node clamped to the front glass
// and the water-temperature probe. Fish rise toward the surface during feeding.
import { createViewer, mats, THREE } from "../../assets/js/viewer.js";
import { ironbow } from "../../assets/js/ironbow.js";

const v = createViewer(document.getElementById("viewer"), { cameraPos: [5.2, 3.2, 6.2], target: [0, 1.1, 0] });
const TANK = { w: 4.4, h: 2.4, d: 2.2 };

// Glass and water
const glass = new THREE.Mesh(new THREE.BoxGeometry(TANK.w, TANK.h, TANK.d), new THREE.MeshPhysicalMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.12, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
glass.position.y = TANK.h / 2;
v.scene.add(glass);
const edges = new THREE.LineSegments(new THREE.EdgesGeometry(glass.geometry), new THREE.LineBasicMaterial({ color: 0x5fd4cf, transparent: true, opacity: 0.6 }));
edges.position.copy(glass.position);
v.scene.add(edges);
const water = new THREE.Mesh(new THREE.BoxGeometry(TANK.w - 0.04, TANK.h * 0.88, TANK.d - 0.04), new THREE.MeshPhysicalMaterial({ color: 0x1b5a7a, transparent: true, opacity: 0.22, roughness: 0.2, depthWrite: false }));
water.position.y = (TANK.h * 0.88) / 2;
v.scene.add(water);
const surfaceY = TANK.h * 0.88;

// Analysis split line across the front glass (upper half vs lower half of the camera image)
const split = new THREE.Mesh(new THREE.PlaneGeometry(TANK.w, 0.012), new THREE.MeshBasicMaterial({ color: 0xf6a43a, transparent: true, opacity: 0.7 }));
split.position.set(0, surfaceY / 2, TANK.d / 2 + 0.01);
v.scene.add(split);

// Camera node on a clamp, 0.9 units in front of the glass
const node = new THREE.Group();
node.position.set(0, surfaceY / 2, TANK.d / 2 + 0.95);
v.scene.add(node);
const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.36), mats.shell());
node.add(box);
const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 24), mats.lens());
lens.rotation.x = Math.PI / 2;
lens.position.z = -0.2;
node.add(lens);
const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.95), mats.metal());
arm.position.set(0, surfaceY / 2 + 0.25, TANK.d / 2 + 0.47);
v.scene.add(arm);
const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, surfaceY / 2 + 0.3, 0.08), mats.metal());
post.position.set(0, (surfaceY / 2 + 0.3) / 2 + surfaceY / 2 - 0.05, TANK.d / 2 + 0.95);
v.scene.add(post);
const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.2), mats.dark());
clamp.position.set(0, TANK.h + 0.05, TANK.d / 2);
v.scene.add(clamp);
const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.95), mats.metal());
arm2.position.set(0, TANK.h + 0.05, TANK.d / 2 + 0.47);
v.scene.add(arm2);
const fov = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.0, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0x5fd4cf, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
fov.rotation.x = Math.PI / 2;
fov.rotation.z = Math.PI / 4;
fov.position.set(0, surfaceY / 2, TANK.d / 2 + 0.45);
fov.scale.set(1.25, 1, 0.65);
v.scene.add(fov);

// DS18B20 probe hanging into the water
const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 16), mats.metal());
probe.position.set(-1.7, surfaceY - 0.5, -0.6);
v.scene.add(probe);
const lead = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
  new THREE.Vector3(-1.7, surfaceY - 0.33, -0.6), new THREE.Vector3(-1.7, TANK.h + 0.25, -0.6), new THREE.Vector3(-0.8, TANK.h + 0.35, 0.6), new THREE.Vector3(-0.3, surfaceY / 2 + 0.2, TANK.d / 2 + 0.95),
]), 40, 0.014, 6), mats.dark());
v.scene.add(lead);

// Fish: instanced, coloured by speed on the thermal ramp
const N = 46;
const fishGeo = new THREE.ConeGeometry(0.06, 0.26, 8);
fishGeo.rotateZ(-Math.PI / 2);
const fishMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 });
const fish = new THREE.InstancedMesh(fishGeo, fishMat, N);
v.scene.add(fish);
const state = Array.from({ length: N }, () => ({
  p: new THREE.Vector3((Math.random() - 0.5) * 3.6, 0.3 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6),
  vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4),
}));
const pellets = Array.from({ length: 24 }, () => new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), mats.glow(0xf6a43a)));
pellets.forEach((m) => { m.visible = false; v.scene.add(m); });

const dummy = new THREE.Object3D();
const col = new THREE.Color();
let feeding = false;
const feedBtn = document.getElementById("feed3d");
feedBtn?.addEventListener("click", () => {
  feeding = !feeding;
  feedBtn.textContent = feeding ? "Stop feeding" : "Feed the tank";
  pellets.forEach((m) => { m.visible = feeding; m.position.set((Math.random() - 0.5) * 3, surfaceY, (Math.random() - 0.5) * 1.6); });
});

let last = 0;
v.onFrame((t) => {
  const dt = Math.min(0.05, t - last); last = t;
  const centre = new THREE.Vector3();
  state.forEach((s) => centre.add(s.p));
  centre.multiplyScalar(1 / N);
  state.forEach((s, i) => {
    const targetY = feeding ? surfaceY - 0.25 : 0.7 + 0.35 * Math.sin(t * 0.3 + i);
    s.vel.y += (targetY - s.p.y) * 0.9 * dt;
    s.vel.addScaledVector(centre.clone().sub(s.p), 0.15 * dt);
    s.vel.x += Math.sin(t * 0.7 + i * 1.3) * 0.25 * dt;
    s.vel.z += Math.cos(t * 0.6 + i) * 0.2 * dt;
    const limit = feeding ? 1.1 : 0.55;
    if (s.vel.length() > limit) s.vel.setLength(limit);
    s.p.addScaledVector(s.vel, dt);
    const bx = TANK.w / 2 - 0.25, bz = TANK.d / 2 - 0.2;
    if (Math.abs(s.p.x) > bx) { s.p.x = Math.sign(s.p.x) * bx; s.vel.x *= -1; }
    if (Math.abs(s.p.z) > bz) { s.p.z = Math.sign(s.p.z) * bz; s.vel.z *= -1; }
    s.p.y = Math.min(surfaceY - 0.1, Math.max(0.15, s.p.y));
    dummy.position.copy(s.p);
    dummy.lookAt(s.p.clone().add(s.vel));
    dummy.rotateY(-Math.PI / 2);
    dummy.updateMatrix();
    fish.setMatrixAt(i, dummy.matrix);
    const [r, g, b] = ironbow(0.3 + Math.min(1, s.vel.length() / 1.1) * 0.7);
    fish.setColorAt(i, col.setRGB(r, g, b));
  });
  fish.instanceMatrix.needsUpdate = true;
  fish.instanceColor.needsUpdate = true;
  pellets.forEach((m, i) => { if (m.visible) { m.position.y -= dt * 0.12; if (m.position.y < surfaceY - 0.6) m.position.y = surfaceY; } });
});

v.addHotspot(node, [0, 0.0, -0.22], "Camera node", "Raspberry Pi with Camera Module 3 NoIR, fixed 30 cm from the glass so framing never changes between sessions.");
v.addHotspot(v.scene, [0, surfaceY / 2, TANK.d / 2 + 0.02], "Upper-half line", "The analyser counts movement above this line separately. Surface feeding shows up here first.");
v.addHotspot(probe, [0, -0.15, 0], "Water temperature", "Waterproof DS18B20 probe on the 1-Wire bus, logged with every clip.");
v.addHotspot(clamp, [0, 0.1, 0], "Rim clamp", "Printed clamp grips tank walls 6–12 mm thick. Prints from camera-mount.scad.");
