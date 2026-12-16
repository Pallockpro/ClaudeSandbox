// ============================================================
//  Renders little 3D pictures (fish, rods, hats, characters) for the UI
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { buildFish, buildRod, buildHat, Character } from './models.js';
import { FISH, RODS, HATS } from './data.js';

let renderer, scene, camera;
const cache = new Map();

function setup() {
  if (renderer) return;
  const canvas = document.createElement('canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8899aa', 1.6));
  const d = new THREE.DirectionalLight('#ffffff', 2.2);
  d.position.set(2, 4, 5);
  scene.add(d);
  const d2 = new THREE.DirectionalLight('#aaccff', 0.8);
  d2.position.set(-3, 1, -2);
  scene.add(d2);
  // simple env so metal looks shiny
  const envScene = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 16, 8);
  envScene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#cfe6ff', side: THREE.BackSide })));
  const blob = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5) }));
  blob.position.set(3, 6, 5);
  envScene.add(blob);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(envScene, 0.04).texture;
  pm.dispose();
  camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
}

function shoot(obj, w, h, { dir = new THREE.Vector3(0, 0.15, 1), pad = 1.15, box = null } = {}) {
  setup();
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  scene.add(obj);
  obj.updateMatrixWorld(true);
  box = box || new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.x / camera.aspect, size.y, size.z * 0.6) * 0.5 * pad;
  const dist = radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.copy(center).add(dir.clone().normalize().multiplyScalar(dist + size.z * 0.5));
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  return url;
}

export function fishThumb(def) {
  const key = 'fish:' + def.id;
  if (cache.has(key)) return cache.get(key);
  const f = buildFish(def);
  if (f.userData.thumbRot) f.rotation.copy(f.userData.thumbRot);
  else f.rotation.set(0, -0.25, 0);
  const url = shoot(f, 160, 112, { dir: new THREE.Vector3(0.1, 0.25, 1) });
  cache.set(key, url);
  return url;
}

export function rodThumb(def) {
  const key = 'rod:' + def.id;
  if (cache.has(key)) return cache.get(key);
  const r = buildRod(def);
  r.bend(0.3, 0);
  r.group.rotation.set(0, 0, -0.85);
  const url = shoot(r.group, 160, 112, { dir: new THREE.Vector3(0, 0, 1), pad: 1.05 });
  cache.set(key, url);
  return url;
}

export function hatThumb(id) {
  const key = 'hat:' + id;
  if (cache.has(key)) return cache.get(key);
  const g = new THREE.Group();
  const hat = buildHat(id);
  if (!hat) return null;
  g.add(hat);
  g.rotation.set(0.25, -0.5, 0);
  const url = shoot(g, 112, 112, { dir: new THREE.Vector3(0, 0.25, 1), pad: 1.1 });
  cache.set(key, url);
  return url;
}

export function characterThumb(look, w = 180, h = 220) {
  const c = new Character(look);
  c.root.rotation.y = -0.35;
  c.update(0.016, 0);
  const url = shoot(c.root, w, h, { dir: new THREE.Vector3(0, 0.15, 1), pad: 1.08 });
  return url;
}

export function headThumb(look) {
  const key = 'head:' + JSON.stringify(look);
  if (cache.has(key)) return cache.get(key);
  const c = new Character(look);
  c.update(0.016, 0);
  if (c.human) {
    // adult model: frame the head (and hat) on the whole body
    c.root.rotation.y = -0.3;
    c.root.updateMatrixWorld(true);
    const hp = c.parts.head.getWorldPosition(new THREE.Vector3());
    const r = c.parts.head.getWorldScale(new THREE.Vector3()).x * 0.46;
    const box = new THREE.Box3(new THREE.Vector3(hp.x - r * 1.3, hp.y - r * 1.5, hp.z - r), new THREE.Vector3(hp.x + r * 1.3, hp.y + r * 1.4, hp.z + r));
    const url = shoot(c.root, 96, 96, { dir: new THREE.Vector3(0, 0.1, 1), pad: 1.0, box });
    cache.set(key, url);
    return url;
  }
  const head = c.parts.head;
  head.updateMatrixWorld(true);
  const g = new THREE.Group();
  c.body.remove(head);
  head.position.set(0, 0, 0);
  g.add(head);
  g.rotation.y = -0.3;
  const url = shoot(g, 96, 96, { dir: new THREE.Vector3(0, 0.1, 1), pad: 1.0 });
  cache.set(key, url);
  return url;
}

// Pre-render everything the menus need (keeps menus snappy)
export async function prewarm(onProgress) {
  const jobs = [
    ...FISH.map(f => () => fishThumb(f)),
    ...RODS.map(r => () => rodThumb(r)),
    ...HATS.filter(h => h.id !== 'none').map(h => () => hatThumb(h.id)),
  ];
  for (let i = 0; i < jobs.length; i++) {
    jobs[i]();
    if (i % 4 === 3) {
      onProgress?.((i + 1) / jobs.length);
      await new Promise(r => setTimeout(r, 0));
    }
  }
  onProgress?.(1);
}
