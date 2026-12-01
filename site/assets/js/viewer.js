// Shared 3D device viewer for product pages: scene, lights, orbit controls and
// HTML hotspots pinned to points on the model.
import * as THREE from "../vendor/three.min.js";
import { reducedMotion } from "./ironbow.js";

export { THREE };

export function createViewer(container, { cameraPos = [3.2, 2.2, 3.6], target = [0, 0.4, 0], autoRotate = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(...cameraPos);

  scene.add(new THREE.HemisphereLight(0xcfc4ff, 0x1a1230, 1.1));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.2);
  key.position.set(4, 6, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe2457e, 1.6);
  rim.position.set(-4, 2, -4);
  scene.add(rim);

  // floor grid in heat-violet
  const grid = new THREE.GridHelper(8, 24, 0x7b3fe4, 0x3a2f73);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(...target);
  controls.enableDamping = true;
  controls.minDistance = 1.5;
  controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.autoRotate = autoRotate && !reducedMotion();
  controls.autoRotateSpeed = 0.8;
  renderer.domElement.addEventListener("pointerdown", () => (controls.autoRotate = false), { once: true });

  const hotspots = [];
  const tmp = new THREE.Vector3();

  function addHotspot(object3d, localPos, title, text) {
    const el = document.createElement("div");
    el.className = "hotspot";
    el.innerHTML = `<button type="button" aria-label="${title}"></button><span class="label" role="tooltip"><strong></strong><span></span></span>`;
    el.querySelector("strong").textContent = title;
    el.querySelector(".label > span").textContent = text;
    el.querySelector("button").addEventListener("click", () => el.classList.toggle("open"));
    container.append(el);
    hotspots.push({ el, object3d, local: new THREE.Vector3(...localPos) });
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const updaters = [];
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(container);
  const start = performance.now();

  renderer.setAnimationLoop(() => {
    if (!visible) return;
    const t = (performance.now() - start) / 1000;
    for (const fn of updaters) fn(t);
    controls.update();
    renderer.render(scene, camera);
    const w = container.clientWidth, h = container.clientHeight;
    for (const hs of hotspots) {
      tmp.copy(hs.local);
      hs.object3d.localToWorld(tmp);
      tmp.project(camera);
      const hidden = tmp.z > 1;
      hs.el.style.display = hidden ? "none" : "";
      hs.el.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * w}px, ${(-tmp.y * 0.5 + 0.5) * h}px) translate(-50%, -50%)`;
    }
  });

  return { THREE, scene, camera, renderer, controls, addHotspot, onFrame: (fn) => updaters.push(fn) };
}

// Small material helpers so every device uses the same visual language.
export const mats = {
  shell: () => new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.55, metalness: 0.05 }),
  dark: () => new THREE.MeshStandardMaterial({ color: 0x24203d, roughness: 0.45, metalness: 0.3 }),
  metal: () => new THREE.MeshStandardMaterial({ color: 0x9a96a8, roughness: 0.3, metalness: 0.85 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x5fd4cf, roughness: 0.05, transmission: 0.85, thickness: 0.1, transparent: true, opacity: 0.35 }),
  lens: () => new THREE.MeshStandardMaterial({ color: 0x120e24, roughness: 0.1, metalness: 0.9 }),
  glow: (hex) => new THREE.MeshBasicMaterial({ color: hex }),
  pcb: () => new THREE.MeshStandardMaterial({ color: 0x1f6f55, roughness: 0.6 }),
};
