// Home hero: desert dunes rendered as a thermal point field.
// Sensor nodes sit on the dunes; each one sends out a warm pulse that rolls across the sand.
import * as THREE from "../vendor/three.min.js";
import { reducedMotion } from "./ironbow.js";

const canvas = document.querySelector("canvas.field");
if (canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x15122e, 0.055);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  camera.position.set(0, 2.6, 9);

  const COLS = 260, ROWS = 140, W = 34, D = 22;
  const count = COLS * ROWS;
  const pos = new Float32Array(count * 3);
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const k = (j * COLS + i) * 3;
    pos[k] = (i / (COLS - 1) - 0.5) * W;
    pos[k + 2] = (j / (ROWS - 1) - 0.5) * D - 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));

  // Sensor nodes (x,z) on the field.
  const nodes = [[-8.5, -8.5], [3.5, -11], [9.5, -6], [-1.5, -5.5]];

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uNodes: { value: nodes.map(([x, z]) => new THREE.Vector2(x, z)) },
      uPixel: { value: renderer.getPixelRatio() },
      uMouse: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec2 uNodes[4]; uniform float uPixel; uniform vec2 uMouse;
      varying float vHeat; varying float vFade;
      float dune(vec2 p, float t){
        float h = 0.0;
        h += 0.9 * sin(p.x * 0.28 + p.y * 0.12 + t * 0.05);
        h += 0.55 * sin(p.x * 0.11 - p.y * 0.31 + 1.7);
        h += 0.25 * sin(p.x * 0.65 + p.y * 0.45 - t * 0.12);
        h += 0.12 * sin(p.x * 1.6 - p.y * 1.1 + t * 0.2);
        return h;
      }
      void main(){
        vec3 p = position;
        float h = dune(p.xz, uTime);
        p.y = h - 1.2;
        float heat = (h + 1.8) / 3.6 * 0.55;
        for(int i = 0; i < 4; i++){
          float d = distance(p.xz, uNodes[i]);
          float phase = mod(uTime * 0.55 + float(i) * 1.7, 6.0);
          float ring = exp(-pow((d - phase * 2.2) * 1.4, 2.0)) * (1.0 - phase / 6.0);
          heat += ring * 0.75 + exp(-d * d * 0.9) * 0.6;
          p.y += ring * 0.18;
        }
        heat += exp(-distance(p.xz, uMouse) * 0.35) * 0.35;
        vHeat = clamp(heat, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFade = smoothstep(-30.0, -4.0, mv.z);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.2 + vHeat * 2.6) * uPixel * (7.0 / -mv.z);
      }`,
    fragmentShader: /* glsl */ `
      varying float vHeat; varying float vFade;
      vec3 ironbow(float t){
        vec3 c0 = vec3(0.10,0.06,0.24), c1 = vec3(0.48,0.25,0.89), c2 = vec3(0.89,0.27,0.49), c3 = vec3(0.96,0.64,0.23), c4 = vec3(1.0,0.92,0.69);
        if(t < 0.22) return mix(c0,c1,t/0.22);
        if(t < 0.52) return mix(c1,c2,(t-0.22)/0.30);
        if(t < 0.78) return mix(c2,c3,(t-0.52)/0.26);
        return mix(c3,c4,(t-0.78)/0.22);
      }
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if(r > 0.5) discard;
        float a = smoothstep(0.5, 0.1, r) * (0.35 + vHeat * 0.75) * vFade;
        gl_FragColor = vec4(ironbow(vHeat), a);
      }`,
  });
  scene.add(new THREE.Points(geo, mat));

  // Node beacons: thin vertical light masts
  const mastGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6);
  const mastMat = new THREE.MeshBasicMaterial({ color: 0xffebb0, transparent: true, opacity: 0.85 });
  const headGeo = new THREE.SphereGeometry(0.09, 16, 12);
  for (const [x, z] of nodes) {
    const h = 0.9 * Math.sin(x * 0.28 + z * 0.12) + 0.55 * Math.sin(x * 0.11 - z * 0.31 + 1.7) + 0.25 * Math.sin(x * 0.65 + z * 0.45) - 1.2;
    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.set(x, h + 0.7, z);
    const head = new THREE.Mesh(headGeo, mastMat);
    head.position.set(x, h + 1.45, z);
    scene.add(mast, head);
  }

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener("pointermove", (e) => {
    pointer.tx = e.clientX / window.innerWidth - 0.5;
    pointer.ty = e.clientY / window.innerHeight - 0.5;
  });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < 700 ? 70 : 55;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
  const start = performance.now();
  const still = reducedMotion();
  const ray = new THREE.Vector3();

  function frame() {
    const t = still ? 8 : (performance.now() - start) / 1000;
    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;
    camera.position.x = pointer.x * 2.2;
    camera.position.y = 2.6 - pointer.y * 0.8;
    camera.lookAt(0, -0.6, -4);
    // project pointer onto the ground plane to warm the sand under the cursor
    ray.set(pointer.x * 2, -pointer.y * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const k = (-1.2 - camera.position.y) / ray.y;
    if (k > 0) mat.uniforms.uMouse.value.set(camera.position.x + ray.x * k, camera.position.z + ray.z * k);
    mat.uniforms.uTime.value = t;
    renderer.render(scene, camera);
  }
  if (still) frame();
  else renderer.setAnimationLoop(() => visible && frame());
}
