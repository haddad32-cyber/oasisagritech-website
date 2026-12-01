// 3D model of the PTADSP field node, built from primitives so it loads instantly.
// Dimensions follow kit/hardware/enclosure.scad (1 unit = 100 mm).
import { createViewer, mats, THREE } from "../../assets/js/viewer.js";
import { ironbow } from "../../assets/js/ironbow.js";

const v = createViewer(document.getElementById("viewer"), { cameraPos: [5.6, 3.4, 6.4], target: [0, 1.0, 1.0] });
const node = new THREE.Group();
node.position.y = 1.6;
v.scene.add(node);

// Pole and bracket
const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 20), mats.metal());
pole.position.set(0, -0.1, -0.85);
v.scene.add(pole);
pole.position.y = 1.7;
const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.7), mats.metal());
arm.position.set(0, 0.1, -0.5);
node.add(arm);

// Main IP66 enclosure 200 × 150 × 100 mm, tilted down toward the pen
const body = new THREE.Group();
body.rotation.x = 0.42;
node.add(body);
const shell = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 2.0), mats.shell());
body.add(shell);
const lid = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 2.06), mats.dark());
lid.position.y = 0.53;
body.add(lid);
// sun hood
const hood = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.55), mats.shell());
hood.position.set(0, 0.58, 1.18);
body.add(hood);

// Front face: germanium window for the Boson+ thermal core
const front = new THREE.Group();
front.position.z = 1.0;
body.add(front);
const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 40), mats.metal());
bezel.rotation.x = Math.PI / 2;
bezel.position.set(-0.35, 0.18, 0.02);
front.add(bezel);
const ge = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 40), new THREE.MeshStandardMaterial({ color: 0x3a3550, metalness: 0.95, roughness: 0.08 }));
ge.rotation.x = Math.PI / 2;
ge.position.set(-0.35, 0.18, 0.03);
front.add(ge);

// OAK-D Pro depth camera bar below the window
const oak = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 0.25), mats.dark());
oak.position.set(0.05, -0.25, 0.1);
front.add(oak);
for (const [x, r] of [[-0.38, 0.06], [0.05, 0.075], [0.48, 0.06]]) {
  const l = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 24), mats.lens());
  l.rotation.x = Math.PI / 2;
  l.position.set(x, -0.25, 0.24);
  front.add(l);
}
const ir = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), mats.glow(0xe2457e));
ir.rotation.x = Math.PI / 2;
ir.position.set(0.27, -0.25, 0.24);
front.add(ir);

// Status LED
const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), mats.glow(0x5fd4cf));
led.position.set(0.55, 0.3, 0.03);
front.add(led);

// SHT45 radiation shield (stacked louvres) on the side
const shield = new THREE.Group();
shield.position.set(0.95, -0.2, -0.3);
for (let i = 0; i < 5; i++) {
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.18 - i * 0.01, 0.2 - i * 0.01, 0.04, 28), mats.shell());
  plate.position.y = i * 0.07;
  shield.add(plate);
}
node.add(shield);

// Cable glands underneath
for (const x of [-0.4, 0.4]) {
  const g = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 16), mats.dark());
  g.position.set(x, -0.56, -0.6);
  body.add(g);
}
const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.4, -0.65, -0.6), new THREE.Vector3(0.4, -1.0, -0.9), new THREE.Vector3(0.1, -1.4, -1.0), new THREE.Vector3(0.05, -2.2, -0.92),
]), 30, 0.025, 8), mats.dark());
body.add(cable);

// Field of view: a soft cone to a pen of animals rendered in thermal colours
const penTex = (() => {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 96;
  const ctx = c.getContext("2d");
  return { c, ctx, tex: new THREE.CanvasTexture(c) };
})();
penTex.tex.colorSpace = THREE.SRGBColorSpace;
const pen = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.1), new THREE.MeshBasicMaterial({ map: penTex.tex, transparent: true, opacity: 0.92 }));
pen.rotation.x = -Math.PI / 2;
pen.position.set(0, 0.01, 2.6);
v.scene.add(pen);

const cone = new THREE.Mesh(
  new THREE.ConeGeometry(2.1, 2.9, 4, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xf6a43a, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }),
);
cone.position.set(0, 1.0, 1.75);
cone.rotation.x = -Math.PI / 2 + 0.55;
cone.rotation.y = Math.PI / 4;
v.scene.add(cone);

const herd = Array.from({ length: 9 }, (_, i) => ({ x: 20 + (i % 3) * 40 + Math.random() * 10, y: 18 + Math.floor(i / 3) * 28, p: i * 1.3 }));
v.onFrame((t) => {
  const { ctx, c, tex } = penTex;
  const img = ctx.createImageData(c.width, c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    let val = 0.1;
    for (const a of herd) {
      const ax = a.x + Math.sin(t * 0.3 + a.p) * 6, ay = a.y + Math.cos(t * 0.25 + a.p) * 4;
      val += 0.6 * Math.exp(-((x - ax) ** 2 / 40 + (y - ay) ** 2 / 18));
    }
    const [r, g, b] = ironbow(val);
    const k = (y * c.width + x) * 4;
    img.data[k] = r * 255; img.data[k + 1] = g * 255; img.data[k + 2] = b * 255; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  tex.needsUpdate = true;
  led.material.color.setHex(Math.sin(t * 3) > 0 ? 0x5fd4cf : 0x2a6f6c);
});

v.addHotspot(front, [-0.35, 0.18, 0.06], "Thermal core", "Teledyne FLIR Boson+ 320 radiometric behind an AR-coated germanium window. Ordinary glass blocks long-wave infrared.");
v.addHotspot(front, [0.05, -0.25, 0.26], "Depth camera", "Luxonis OAK-D Pro measures group posture and flow. Only aggregate features leave the node.");
v.addHotspot(shield, [0, 0.3, 0], "Climate sensor", "Sensirion SHT45 in a louvred shield. Temperature and humidity drive the heat downgrade rule.");
v.addHotspot(body, [0.4, -0.65, -0.6], "Power and data", "One PoE+ cable through an IP68 gland powers the Raspberry Pi 5 inside and carries data out.");
v.addHotspot(front, [0.55, 0.3, 0.05], "Health light", "Blinks cyan while sensors and calibration are valid. Invalid minutes never count toward an advisory.");
