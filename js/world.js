// ============================================================
//  The 3D world: sky, day/night, water, island, dock, buildings,
//  decorations, particles.
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { M, addMesh as add, GEO as G, canvasTex, buildFish, animateFish, Character, mergeStatic, mergeDirectChildren } from './models.js';
import { FISH_BY_ID, DAY_LENGTH } from './data.js';

export const ISLAND_R = 16;          // grass radius
export const WALK_R = 17.6;          // walkable radius (onto the beach)
export const DOCK = { x0: -1.5, x1: 1.5, z0: 12.5, z1: 30, y: 0.66 };
export const FISH_SPOT = new THREE.Vector3(0, DOCK.y, 28.8);

// ---------- shared wave function (must match the water shader) ----------
const WAVES = [
  [0.12, 0.08, 0.9, 0.12],
  [-0.09, 0.15, 1.1, 0.09],
  [0.25, -0.21, 1.7, 0.04],
  [-0.31, -0.37, 2.3, 0.02],
];
export function waveHeight(x, z, t) {
  let h = 0;
  const r = Math.sqrt(x * x + z * z);
  const damp = Math.min(1, Math.max(0.25, (r - 16) / 10));
  for (const [kx, kz, w, a] of WAVES) h += Math.sin(kx * x + kz * z + t * w) * a;
  return h * damp;
}

const waterVert = /* glsl */`
  uniform float uTime;
  varying vec3 vWorld;
  float damp(vec2 p){ return clamp((length(p) - 16.0) / 10.0, 0.25, 1.0); }
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float h = 0.0;
    h += sin(dot(wp.xz, vec2(0.12, 0.08)) + uTime*0.9) * 0.12;
    h += sin(dot(wp.xz, vec2(-0.09, 0.15)) + uTime*1.1) * 0.09;
    h += sin(dot(wp.xz, vec2(0.25, -0.21)) + uTime*1.7) * 0.04;
    h += sin(dot(wp.xz, vec2(-0.31, -0.37)) + uTime*2.3) * 0.02;
    h += sin(dot(wp.xz, vec2(0.71, 0.52)) + uTime*2.0) * 0.05;
    h += sin(dot(wp.xz, vec2(-0.56, 0.83)) + uTime*2.6) * 0.04;
    wp.y += h * damp(wp.xz);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const waterFrag = /* glsl */`
  uniform float uTime;
  uniform vec3 uDeep, uShallow, uSky, uSunDir, uSunColor, uFogColor;
  uniform float uFogNear, uFogFar, uSunStrength, uNight;
  uniform vec3 uMoonDir;
  varying vec3 vWorld;
  vec2 grad(vec2 p, float t){
    vec2 g = vec2(0.0);
    vec4 W[8];
    W[0]=vec4(0.12,0.08,0.9,0.12); W[1]=vec4(-0.09,0.15,1.1,0.09);
    W[2]=vec4(0.25,-0.21,1.7,0.04); W[3]=vec4(-0.31,-0.37,2.3,0.02);
    W[4]=vec4(0.9,0.4,3.1,0.012); W[5]=vec4(-0.7,1.1,3.7,0.01);
    W[6]=vec4(1.9,-1.3,5.3,0.006); W[7]=vec4(-2.3,-1.7,6.1,0.005);
    for(int i=0;i<8;i++){ float c = cos(dot(p, W[i].xy) + t*W[i].z) * W[i].w; g += W[i].xy * c; }
    return g;
  }
  void main(){
    float r = length(vWorld.xz);
    // low-poly water: flat per-triangle normal (exaggerated) plus a little ripple detail
    vec3 fn = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (fn.y < 0.0) fn = -fn;
    fn = normalize(vec3(fn.x * 4.0, fn.y, fn.z * 4.0));
    vec2 g = grad(vWorld.xz, uTime);
    vec3 n = normalize(fn + vec3(-g.x, 0.0, -g.y) * 0.6);
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
    vec3 base = mix(uShallow, uDeep, smoothstep(18.5, 48.0, r));
    vec3 col = mix(base, uSky, clamp(fres * 0.75, 0.0, 0.85));
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(n, H), 0.0), 220.0) * uSunStrength;
    col += uSunColor * spec * 2.5;
    col += uSunColor * pow(max(dot(n, H), 0.0), 30.0) * 0.08 * uSunStrength;
    vec3 Hm = normalize(uMoonDir + V);
    col += vec3(0.75, 0.85, 1.0) * pow(max(dot(n, Hm), 0.0), 300.0) * 1.6 * uNight;
    // foam ring around the beach
    float ang = atan(vWorld.z, vWorld.x);
    float edge = 19.3 + sin(ang*9.0 + uTime*0.6)*0.25 + sin(ang*23.0)*0.12;
    float foam = smoothstep(edge + 1.1, edge - 0.2, r) * (0.55 + 0.45 * sin(r*5.0 - uTime*2.2 + sin(ang*14.0)*2.0));
    col = mix(col, vec3(0.95, 0.98, 1.0) * (0.55 + 0.45*(1.0-uNight)), clamp(foam, 0.0, 1.0) * 0.75);
    float d = length(vWorld - cameraPosition);
    col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, d));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const skyVert = /* glsl */`
  varying vec3 vDir;
  void main(){
    vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
    vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;
const skyFrag = /* glsl */`
  uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor, uMoonDir;
  uniform float uNight, uTime;
  varying vec3 vDir;
  float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  void main(){
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
    col = mix(col, uBottom, smoothstep(0.0, -0.25, h));
    float sd = max(dot(d, uSunDir), 0.0);
    col += uSunColor * (smoothstep(0.9985, 0.9993, sd) * 3.0 + pow(sd, 10.0) * 0.3 + pow(sd, 200.0) * 0.6);
    float md = max(dot(d, uMoonDir), 0.0);
    col += vec3(0.95, 0.97, 1.0) * (smoothstep(0.9990, 0.9994, md) * 1.6 + pow(md, 50.0) * 0.12) * uNight;
    vec3 sp = floor(d * 260.0);
    float s = hash(sp);
    float tw = 0.6 + 0.4 * sin(uTime * 3.0 + s * 100.0);
    float star = step(0.9975, s) * smoothstep(0.02, 0.25, h) * uNight * tw;
    col += vec3(star) * 1.4;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Day/night keyframes by hour
const KEYS = [
  { h: 0,    top: '#070b24', hor: '#16204a', sun: '#8aa0ff', sunI: 0.35, hemi: 0.35, deep: '#06142e', shallow: '#0d3a55', fogN: 60 },
  { h: 5,    top: '#0d1640', hor: '#2a3570', sun: '#8aa0ff', sunI: 0.35, hemi: 0.4,  deep: '#081a38', shallow: '#12425e', fogN: 60 },
  { h: 6.2,  top: '#3d5fa8', hor: '#ffae7a', sun: '#ffb27a', sunI: 1.4,  hemi: 0.7,  deep: '#1a4a7a', shallow: '#3aa0a8', fogN: 80 },
  { h: 8,    top: '#3a8fe0', hor: '#cfeaff', sun: '#fff4e0', sunI: 2.6,  hemi: 1.0,  deep: '#0f5ea8', shallow: '#2fd0c8', fogN: 90 },
  { h: 16,   top: '#3a8fe0', hor: '#cfeaff', sun: '#fff4e0', sunI: 2.6,  hemi: 1.0,  deep: '#0f5ea8', shallow: '#2fd0c8', fogN: 90 },
  { h: 18.3, top: '#3a4fa0', hor: '#ff8a5a', sun: '#ff9a5a', sunI: 1.5,  hemi: 0.7,  deep: '#1a3a70', shallow: '#3a8aa0', fogN: 80 },
  { h: 19.6, top: '#141c4a', hor: '#5a3a70', sun: '#8aa0ff', sunI: 0.4,  hemi: 0.45, deep: '#0a1a3a', shallow: '#143e5a', fogN: 65 },
  { h: 24,   top: '#070b24', hor: '#16204a', sun: '#8aa0ff', sunI: 0.35, hemi: 0.35, deep: '#06142e', shallow: '#0d3a55', fogN: 60 },
];
const _ca = new THREE.Color(), _cb = new THREE.Color();
function lerpKey(hour, key, out) {
  let i = 0;
  while (i < KEYS.length - 2 && hour > KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = Math.min(1, Math.max(0, (hour - a.h) / (b.h - a.h)));
  if (typeof a[key] === 'number') return a[key] + (b[key] - a[key]) * t;
  _ca.set(a[key]); _cb.set(b[key]);
  return out.copy(_ca).lerp(_cb, t);
}

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 2000);
    this.time = 0;
    this.colliders = [];
    this.interactables = [];
    this.groundMeshes = [];
    this.lanterns = [];
    this.updaters = [];
    this.timeOffset = 0;

    scene.fog = new THREE.Fog('#cfeaff', 90, 600);

    // lights
    this.hemi = new THREE.HemisphereLight('#cfeaff', '#7a6a4a', 1.0);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4e0', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 150;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.sun.target.position.set(0, 0, 6);
    scene.add(this.sun, this.sun.target);

    this.statics = new THREE.Group();
    scene.add(this.statics);
    this._buildEnv();
    this._buildSky();
    this._buildWater();
    this._buildIsland();
    this._buildDock();
    this._buildShop();
    this._buildMarket();
    this._buildWardrobe();
    this._buildIndexBoard();
    this._buildDecor();
    this._buildDistant();
    this._buildClouds();
    this._buildBirds();
    this._buildParticles();
    this._jumpTimer = 3;
    mergeStatic(this.statics);
  }

  // ---------- environment map for nice reflections ----------
  _buildEnv() {
    const envScene = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 32, 16);
    const cols = [];
    const top = new THREE.Color('#9fd0ff'), hor = new THREE.Color('#ffffff'), bot = new THREE.Color('#6a7a5a');
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 10;
      const c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.6)) : hor.clone().lerp(bot, Math.min(1, -y * 3));
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunBlob = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 5) }));
    sunBlob.position.set(4, 7, 5);
    envScene.add(sunBlob);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pm.fromScene(envScene, 0.02).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.6;
    pm.dispose();
  }

  _buildSky() {
    this.skyU = {
      uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uBottom: { value: new THREE.Color('#0d3a55') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uNight: { value: 0 }, uTime: { value: 0 },
    };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
      uniforms: this.skyU, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    this.sky = sky;
    this.scene.add(sky);
  }

  _buildWater() {
    // radial grid: dense near the island, sparse far away
    const rings = 90, segs = 72, R = 1400;   // coarse grid = chunky low-poly facets
    const pos = [], idx = [];
    for (let i = 0; i <= rings; i++) {
      const r = i === 0 ? 0 : R * Math.pow(i / rings, 2.6);
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      }
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + (j + 1) % segs, c = (i + 1) * segs + j, d = (i + 1) * segs + (j + 1) % segs;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    this.waterU = {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() }, uSky: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() }, uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 90 }, uFogFar: { value: 600 }, uSunStrength: { value: 1 }, uNight: { value: 0 }, uMoonDir: { value: new THREE.Vector3() },
    };
    const water = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.waterU, vertexShader: waterVert, fragmentShader: waterFrag }));
    water.frustumCulled = false;
    water.name = 'water';
    this.water = water;
    this.scene.add(water);
  }

  _buildIsland() {
    const sandM = M('#ecd9a0', { r: 1 });
    const prof = [[0, 0.46], [15.6, 0.46], [16.8, 0.4], [18.2, 0.15], [19.5, -0.2], [21.5, -0.9], [24, -2.5], [26, -4]].map(([x, y]) => new THREE.Vector2(x, y));
    const sand = new THREE.Mesh(new THREE.LatheGeometry(prof, 30), sandM);
    sand.receiveShadow = true;
    this.scene.add(sand);
    // seabed
    const bed = new THREE.Mesh(new THREE.CircleGeometry(90, 20), M('#c8b47a', { r: 1 }));
    bed.rotation.x = -Math.PI / 2; bed.position.y = -4;
    this.scene.add(bed);

    // grass top with wobbly edge
    const gGeo = new THREE.CircleGeometry(ISLAND_R, 44, 0, Math.PI * 2);
    const gp = gGeo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), y = gp.getY(i);
      const r = Math.hypot(x, y);
      if (r > ISLAND_R - 0.01) {
        const a = Math.atan2(y, x);
        const k = 1 + Math.sin(a * 7) * 0.025 + Math.sin(a * 13 + 1) * 0.015 - 0.04;
        gp.setXY(i, x * k, y * k);
      }
    }
    const grassTex = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#6cc24a'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        c.fillStyle = ['#5fb33f', '#7bd357', '#63b844', '#86dc62'][i % 4];
        c.fillRect(Math.random() * w, Math.random() * h, 2, 3);
      }
    });
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(4, 4);
    const grass = new THREE.Mesh(gGeo, M('#ffffff', { r: 1, map: grassTex }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = 0.5;
    grass.receiveShadow = true;
    grass.name = 'ground';
    this.scene.add(grass);
    this.groundMeshes.push(grass, sand);

    // sandy path to dock
    const path = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 9), M('#e8d3a0', { r: 1 }));
    path.rotation.x = -Math.PI / 2; path.position.set(0, 0.505, 10.5);
    path.receiveShadow = true;
    this.statics.add(path);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(4.2, 14), M('#e8d3a0', { r: 1 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(-4.5, 0.504, 6.2);
    plaza.receiveShadow = true;
    this.statics.add(plaza);
    // stepping stones
    for (let i = 0; i < 6; i++) {
      const st = add(this.statics, G.cyl, M('#b8b0a0', { r: 1 }), [3 + i * 1.0, 0.52, 5.2 - i * 0.35], [0, 0, 0], [0.38, 0.05, 0.32]);
      st.castShadow = false;
    }
  }

  _buildDock() {
    const d = new THREE.Group();
    const plankTex = canvasTex(128, 512, (c, w, h) => {
      for (let i = 0; i < 16; i++) {
        c.fillStyle = ['#a8784a', '#9c6e42', '#b2825a', '#a17348'][i % 4];
        c.fillRect(0, i * 32, w, 30);
        c.fillStyle = '#5a3a20'; c.fillRect(0, i * 32 + 30, w, 2);
        c.fillStyle = 'rgba(60,30,10,0.25)';
        for (let k = 0; k < 6; k++) c.fillRect(Math.random() * w, i * 32 + Math.random() * 28, 20 + Math.random() * 40, 1);
        c.fillStyle = '#3a2a1a'; c.fillRect(10, i * 32 + 14, 3, 3); c.fillRect(w - 13, i * 32 + 14, 3, 3);
      }
    });
    plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
    plankTex.repeat.set(1, 2.2);
    const len = DOCK.z1 - DOCK.z0;
    const deck = add(d, G.box, M('#ffffff', { r: 0.9, map: plankTex }), [0, DOCK.y - 0.08, (DOCK.z0 + DOCK.z1) / 2], [0, 0, 0], [DOCK.x1 - DOCK.x0, 0.16, len]);
    deck.name = 'ground';
    deck.userData.noMerge = true;
    this.groundMeshes.push(deck);
    const postM = M('#6b4a2a', { r: 0.9 });
    for (let z = DOCK.z0 + 1.5; z <= DOCK.z1; z += 3.3) {
      for (const x of [DOCK.x0 + 0.1, DOCK.x1 - 0.1]) {
        add(d, cylG(0.14, 0.16, 4), postM, [x, -1.4, z]);
        add(d, cylG(0.12, 0.12, 0.7), postM, [x, DOCK.y + 0.3, z]);
      }
    }
    // rope rails
    for (const x of [DOCK.x0 + 0.1, DOCK.x1 - 0.1]) {
      add(d, G.cyl, M('#d8c49a', { r: 1 }), [x, DOCK.y + 0.55, (DOCK.z0 + 1.5 + DOCK.z1 - 0.8) / 2], [Math.PI / 2, 0, 0], [0.03, len - 2.5, 0.03]);
    }
    // end platform
    add(d, G.box, M('#ffffff', { r: 0.9, map: plankTex }), [0, DOCK.y - 0.085, DOCK.z1 - 0.5], [0, 0, 0], [5, 0.15, 3]);
    this.dockEnd = { x0: -2.5, x1: 2.5, z0: DOCK.z1 - 2, z1: DOCK.z1 + 1 };
    // crates, barrels, bucket
    add(d, G.box, M('#a8783a', { r: 1 }), [-1.9, DOCK.y + 0.3, DOCK.z1 - 0.3], [0, 0.3, 0], 0.6);
    add(d, G.box, M('#9a6a30', { r: 1 }), [-1.9, DOCK.y + 0.82, DOCK.z1 - 0.3], [0, -0.2, 0], 0.42);
    add(d, cylG(0.3, 0.26, 0.5, 16), M('#3e8ef7', { r: 0.6 }), [2.0, DOCK.y + 0.25, DOCK.z1 - 0.6]);
    add(d, new THREE.TorusGeometry(0.28, 0.02, 4, 10, Math.PI), M('#cccccc', { m: 0.7, r: 0.3 }), [2.0, DOCK.y + 0.5, DOCK.z1 - 0.6], [0, 0, 0]);
    // life ring
    add(d, new THREE.TorusGeometry(0.32, 0.1, 6, 12), M('#ff5a4a', { r: 0.6 }), [DOCK.x1 + 0.02, DOCK.y + 0.4, 21], [0, Math.PI / 2, 0]);
    this.statics.add(d);
    this.colliders.push({ x: -1.9, z: DOCK.z1 - 0.3, r: 0.55 }, { x: 2.0, z: DOCK.z1 - 0.6, r: 0.4 });

    // lanterns on the dock
    this._lantern(DOCK.x1 - 0.1, 17.5);
    this._lantern(DOCK.x0 + 0.1, 24.2);
    this._lantern(2.3, DOCK.z1 + 0.3, true);

    // fishing spot marker
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 40), new THREE.MeshBasicMaterial({ color: '#ffe37a', transparent: true, opacity: 0.7, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(FISH_SPOT.x, DOCK.y + 0.01, FISH_SPOT.z);
    this.scene.add(ring);
    this.spotRing = ring;
    this.interactables.push({ id: 'fish', label: 'Start Fishing', icon: '🎣', pos: FISH_SPOT.clone(), radius: 1.8, target: FISH_SPOT.clone() });
  }

  _lantern(x, z, light = false) {
    const g = new THREE.Group();
    g.position.set(x, DOCK.y, z);
    add(g, cylG(0.05, 0.06, 1.6, 8), M('#3a2a1a'), [0, 0.8, 0]);
    add(g, G.box, M('#3a2a1a'), [0, 1.65, 0], [0, 0, 0], [0.32, 0.05, 0.32]);
    const glass = add(g, G.box, M('#fff2b0', { e: '#ffcc55', ei: 0.2, op: 0.85 }), [0, 1.82, 0], [0, 0, 0], [0.24, 0.3, 0.24]);
    add(g, G.cone4, M('#3a2a1a'), [0, 2.06, 0], [0, Math.PI / 4, 0], [0.26, 0.2, 0.26]);
    this.statics.add(g);
    let pl = null;
    if (light) {
      pl = new THREE.PointLight('#ffc46a', 0, 14, 1.6);
      pl.position.set(x, DOCK.y + 1.8, z);
      this.scene.add(pl);
    }
    this.lanterns.push({ glass, light: pl });
  }

  _sign(text, w, h, bg = '#6b3f1f', fg = '#fff3d6', font = 'bold 72px "Trebuchet MS", sans-serif') {
    const tex = canvasTex(512, Math.round(512 * h / w), (c, cw, ch) => {
      c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 3;
      for (let y = 18; y < ch; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(cw, y); c.stroke(); }
      c.strokeStyle = '#3a200c'; c.lineWidth = 14; c.strokeRect(7, 7, cw - 14, ch - 14);
      c.fillStyle = fg; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 6; c.shadowOffsetY = 3;
      c.fillText(text, cw / 2, ch / 2 + 4);
    });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), [M('#5a3418'), M('#5a3418'), M('#5a3418'), M('#5a3418'), M('#ffffff', { map: tex, r: 0.8 }), M('#5a3418')]);
    m.castShadow = true;
    return m;
  }

  _npc(look, pos, rotY) {
    const npc = new Character(look);
    npc.root.position.copy(pos);
    npc.root.rotation.y = rotY;
    this.scene.add(npc.root);
    this.updaters.push((dt) => {
      npc.update(dt, 0);
      if (Math.random() < dt * 0.15) npc.setState('wave');
      if (npc.anim.state === 'wave' && npc.anim.stateT > 1.6) npc.setState('idle');
    });
    return npc;
  }

  _buildShop() {
    const g = new THREE.Group();
    g.position.set(-10, 0.5, 3.2);
    g.rotation.y = 0.45;
    const wallTex = canvasTex(256, 256, (c, w, h) => {
      for (let i = 0; i < 8; i++) { c.fillStyle = ['#c98f55', '#bd8449', '#d19a62', '#c4884e'][i % 4]; c.fillRect(0, i * 32, w, 31); c.fillStyle = '#7a4a22'; c.fillRect(0, i * 32 + 31, w, 1); }
    });
    const wall = M('#ffffff', { map: wallTex, r: 0.95 });
    add(g, G.box, wall, [0, 1.6, 0], [0, 0, 0], [5.4, 3.2, 4.2]);
    // roof
    const roofM = M('#d2493a', { r: 0.8 });
    add(g, G.box, roofM, [0, 3.75, -1.15], [0.6, 0, 0], [6.0, 0.18, 2.9]);
    add(g, G.box, roofM, [0, 3.75, 1.15], [-0.6, 0, 0], [6.0, 0.18, 2.9]);
    add(g, new THREE.CylinderGeometry(0.01, 2.2, 1.0, 3), wall, [-2.65, 3.6, 0], [0, 0, Math.PI / 2], [1, 1, 1]).scale.set(1, 1, 1);
    // door + windows
    add(g, G.box, M('#6b3f1f', { r: 0.9 }), [0, 1.0, 2.11], [0, 0, 0], [1.1, 2.0, 0.06]);
    add(g, G.sphere, M('#ffd23f', { m: 0.8, r: 0.3 }), [0.38, 1.0, 2.16], [0, 0, 0], 0.06);
    for (const x of [-1.8, 1.8]) {
      add(g, G.box, M('#8fd0ff', { r: 0.1, m: 0.3, e: '#ffd27a', ei: 0 }), [x, 1.8, 2.11], [0, 0, 0], [0.9, 0.8, 0.05]);
      add(g, G.box, M('#6b3f1f'), [x, 1.8, 2.14], [0, 0, 0], [0.08, 0.85, 0.03]);
      add(g, G.box, M('#6b3f1f'), [x, 1.8, 2.14], [0, 0, 0], [0.95, 0.08, 0.03]);
    }
    const sign = this._sign('TACKLE SHOP', 3.4, 0.8);
    sign.position.set(0, 2.85, 2.2);
    g.add(sign);
    // rods leaning on the wall
    const rodCols = ['#d8c27a', '#f2f2f2', '#333a40', '#ffd34d'];
    rodCols.forEach((c, i) => {
      add(g, cylG(0.02, 0.035, 2.6, 8), M(c, { m: i === 3 ? 0.8 : 0, r: 0.4 }), [-2.5 + i * 0.22, 1.3, 2.25], [0.15, 0, 0.1 - i * 0.05]);
    });
    // outdoor counter
    add(g, G.box, M('#8b5a2b', { r: 0.9 }), [1.6, 0.55, 3.1], [0, 0, 0], [1.8, 1.1, 0.7]);
    add(g, G.box, M('#a8784a', { r: 0.8 }), [1.6, 1.12, 3.1], [0, 0, 0], [2.0, 0.06, 0.85]);
    // bait jars on counter
    ['#8b5a2b', '#ff9a8a', '#7fff7a', '#b45cff'].forEach((c, i) => {
      add(g, cylG(0.1, 0.1, 0.22, 12), M(c, { op: 0.8, r: 0.2 }), [1.0 + i * 0.4, 1.26, 3.1]);
      add(g, cylG(0.105, 0.105, 0.04, 12), M('#d03030'), [1.0 + i * 0.4, 1.39, 3.1]);
    });
    this.statics.add(g);
    this.shop = g;
    g.updateMatrixWorld(true);

    const npcPos = new THREE.Vector3(1.6, 0, 2.4).applyMatrix4(g.matrixWorld);
    this._npc({ gender: 'boy', skin: '#e8b98a', hair: 'short', hairColor: '#f2f2f2', outfit: 'vest', top: '#6b8e23', bottom: '#5a4a3a', hat: 'captain' }, npcPos, g.rotation.y);

    const front = new THREE.Vector3(1.6, 0, 4.4).applyMatrix4(g.matrixWorld);
    this.interactables.push({ id: 'shop', label: 'Tackle Shop', icon: '🛒', pos: front, radius: 2.2, target: front.clone(), object: this._hitbox(g, 6, 4.4, 5.5, 0, 2.2, 0.6) });
    this._addBoxCollider(g, 5.6, 4.4, 0, 0);
    this._addBoxCollider(g, 2.0, 0.9, 1.6, 3.1);
  }

  _hitbox(group, w, h, d, ox, oy, oz) {
    group.updateMatrixWorld(true);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.set(ox, oy, oz).applyMatrix4(group.matrixWorld);
    m.quaternion.copy(group.quaternion);
    this.scene.add(m);
    return m;
  }

  _addBoxCollider(group, w, d, ox, oz) {
    // approximate a rotated box with a row of circles
    const n = Math.max(1, Math.round(w / Math.min(w, d)));
    const r = Math.min(w, d) / 2 + 0.25;
    for (let i = 0; i < n; i++) {
      const lx = ox - w / 2 + (w / n) * (i + 0.5);
      const p = new THREE.Vector3(lx, 0, oz).applyMatrix4(group.matrixWorld);
      this.colliders.push({ x: p.x, z: p.z, r: Math.max(r, (w / n) / 2 * 1.1) });
    }
  }

  _buildMarket() {
    const g = new THREE.Group();
    g.position.set(-4.6, 0.5, 1.6);
    g.rotation.y = 0.12;
    const postM = M('#7a4a22', { r: 0.9 });
    for (const [x, z] of [[-2, -0.9], [2, -0.9], [-2, 1.1], [2, 1.1]]) add(g, cylG(0.1, 0.1, 2.8, 8), postM, [x, 1.4, z]);
    // striped awning
    const stripe = canvasTex(256, 64, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#2a8fd8'; c.fillRect(i * 32, 0, 32, h); } });
    add(g, G.box, M('#ffffff', { map: stripe, r: 0.9 }), [0, 2.95, 0.25], [-0.25, 0, 0], [4.6, 0.08, 2.9]);
    const valance = canvasTex(256, 64, (c, w, h) => {
      for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#2a8fd8'; c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 32, 0); c.lineTo(i * 32 + 32, 30); c.arc(i * 32 + 16, 30, 16, 0, Math.PI); c.fill(); }
    });
    add(g, new THREE.PlaneGeometry(4.6, 0.5), M('#ffffff', { map: valance, ds: true, r: 0.9 }), [0, 2.4, 1.66], [0, 0, 0]).material.transparent = false;
    // back wall
    add(g, G.box, M('#d8c49a', { r: 1 }), [0, 1.3, -1.0], [0, 0, 0], [4.2, 2.6, 0.12]);
    // counter with ice and fish
    add(g, G.box, M('#8b5a2b', { r: 0.9 }), [0, 0.5, 1.0], [0, 0, 0], [4.0, 1.0, 0.9]);
    add(g, G.box, M('#dff6ff', { r: 0.15, m: 0.1 }), [0, 1.03, 1.0], [0.1, 0, 0], [3.8, 0.1, 0.75]);
    ['carp', 'salmon', 'bass', 'mackerel', 'perch'].forEach((id, i) => {
      const f = buildFish(FISH_BY_ID[id]);
      f.position.set(-1.5 + i * 0.75, 1.13, 1.0);
      f.rotation.set(Math.PI / 2, 0, 0.2 * (i % 2 ? 1 : -1));
      f.scale.setScalar(0.42);
      g.add(f);
    });
    const sign = this._sign('FISH MARKET', 3.2, 0.75, '#1f5f9a', '#ffffff');
    sign.position.set(0, 3.45, 1.55);
    sign.rotation.x = -0.1;
    g.add(sign);
    // price board
    const board = this._sign('$ SELL HERE $', 1.6, 0.5, '#2a2a2a', '#ffe37a', 'bold 64px "Trebuchet MS", sans-serif');
    board.position.set(1.4, 1.95, -0.9);
    g.add(board);
    // scale
    add(g, cylG(0.04, 0.04, 0.8, 8), M('#cccccc', { m: 0.8, r: 0.3 }), [-1.3, 2.0, -0.85]);
    add(g, cylG(0.25, 0.2, 0.08, 16), M('#cccccc', { m: 0.8, r: 0.3 }), [-1.3, 1.6, -0.75]);
    this.statics.add(g);
    this.market = g;
    g.updateMatrixWorld(true);

    const npcPos = new THREE.Vector3(0.3, 0, 0.0).applyMatrix4(g.matrixWorld);
    this._npc({ gender: 'girl', skin: '#c98e5d', hair: 'bun', hairColor: '#2a1a10', outfit: 'overalls', top: '#2a8fd8', bottom: '#2b2b2b', hat: 'none' }, npcPos, g.rotation.y);

    const front = new THREE.Vector3(0, 0, 2.3).applyMatrix4(g.matrixWorld);
    this.interactables.push({ id: 'market', label: 'Fish Market', icon: '💰', pos: front, radius: 2.2, target: front.clone(), object: this._hitbox(g, 4.6, 3.8, 2.8, 0, 1.9, 0.2) });
    this._addBoxCollider(g, 4.4, 2.4, 0, 0.1);
  }

  _buildWardrobe() {
    const g = new THREE.Group();
    g.position.set(8.5, 0.5, 2.5);
    g.rotation.y = -0.5;
    const tentTex = canvasTex(256, 64, (c, w, h) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#ffd6f0' : '#b45cff'; c.fillRect(i * 16, 0, 16, h); } });
    const tentM = M('#ffffff', { map: tentTex, r: 0.9 });
    add(g, cylG(1.4, 1.5, 2.2, 16, true), M('#ffffff', { map: tentTex, r: 0.9, ds: true }), [0, 1.1, 0]);
    add(g, new THREE.ConeGeometry(1.7, 1.4, 8), tentM, [0, 2.9, 0]);
    add(g, G.sphere, M('#ffd23f', { m: 0.6, r: 0.3 }), [0, 3.65, 0], [0, 0, 0], 0.12);
    // curtain opening
    add(g, G.box, M('#6a1f9a', { r: 1 }), [0, 1.0, 1.42], [0, 0, 0], [1.0, 2.0, 0.05]);
    // mirror
    add(g, G.box, M('#d0c0a0', { r: 0.6 }), [1.55, 1.2, 1.0], [0, 0.6, 0], [0.7, 1.8, 0.08]);
    add(g, G.box, M('#cfefff', { m: 0.9, r: 0.05 }), [1.57, 1.2, 1.05], [0, 0.6, 0], [0.56, 1.6, 0.05]);
    const sign = this._sign('WARDROBE', 2.2, 0.55, '#6a1f9a', '#ffffff');
    sign.position.set(0, 2.35, 1.55);
    g.add(sign);
    this.statics.add(g);
    g.updateMatrixWorld(true);
    const front = new THREE.Vector3(0, 0, 2.6).applyMatrix4(g.matrixWorld);
    this.interactables.push({ id: 'wardrobe', label: 'Wardrobe', icon: '👕', pos: front, radius: 2.0, target: front.clone(), object: this._hitbox(g, 3.4, 3.8, 3.4, 0, 1.9, 0) });
    this.colliders.push({ x: g.position.x, z: g.position.z, r: 1.75 });
  }

  _buildIndexBoard() {
    const g = new THREE.Group();
    g.position.set(4.2, 0.5, 0.2);
    g.rotation.y = -0.25;
    add(g, cylG(0.08, 0.08, 2.4, 8), M('#6b4a2a'), [-1.1, 1.2, 0]);
    add(g, cylG(0.08, 0.08, 2.4, 8), M('#6b4a2a'), [1.1, 1.2, 0]);
    const tex = canvasTex(512, 320, (c, w, h) => {
      c.fillStyle = '#c9a26a'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#3a200c'; c.font = 'bold 54px "Trebuchet MS", sans-serif'; c.textAlign = 'center';
      c.fillText('FISH INDEX', w / 2, 62);
      const cols = ['#c3ced6', '#5fd068', '#3ea8ff', '#b45cff', '#ffb020', '#ff4d6d', '#222222'];
      for (let i = 0; i < 14; i++) {
        const x = 50 + (i % 7) * 66, y = 110 + Math.floor(i / 7) * 95;
        c.fillStyle = '#f4ead2'; c.fillRect(x - 25, y - 20, 56, 76);
        c.fillStyle = cols[i % 7]; c.beginPath(); c.ellipse(x + 3, y + 14, 18, 9, 0, 0, 7); c.fill();
        c.beginPath(); c.moveTo(x - 14, y + 14); c.lineTo(x - 24, y + 5); c.lineTo(x - 24, y + 23); c.fill();
        c.fillStyle = '#d03030'; c.beginPath(); c.arc(x + 3, y - 15, 4, 0, 7); c.fill();
      }
    });
    add(g, G.box, M('#ffffff', { map: tex, r: 0.9 }), [0, 1.55, 0], [0, 0, 0], [2.3, 1.45, 0.08]);
    add(g, G.box, M('#d2493a'), [0, 2.35, 0], [0, 0, 0], [2.5, 0.14, 0.3]);
    this.statics.add(g);
    g.updateMatrixWorld(true);
    const front = new THREE.Vector3(0, 0, 1.3).applyMatrix4(g.matrixWorld);
    this.interactables.push({ id: 'index', label: 'Fish Index', icon: '📖', pos: front, radius: 1.8, target: front.clone(), object: this._hitbox(g, 2.6, 2.6, 0.6, 0, 1.3, 0) });
    this._addBoxCollider(g, 2.4, 0.4, 0, 0);
  }

  _palm(x, z, s = 1, lean = 0.2, rot = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0.45, z);
    g.rotation.y = rot;
    const trunkM = M('#9a7048', { r: 1, flat: true });
    let y = 0, px = 0;
    for (let i = 0; i < 7; i++) {
      const seg = add(g, cylG(0.17 - i * 0.012, 0.2 - i * 0.012, 0.75, 7), trunkM, [px, y + 0.35, 0], [0, 0, -lean * (i / 7)], [s, s, s]);
      seg.position.y = (y + 0.35) * s;
      y += 0.7; px += lean * 0.18 * i * s;
      seg.position.x = px;
    }
    const top = new THREE.Vector3(px, y * s, 0);
    const leafM = M('#3fae4a', { r: 0.8, ds: true, flat: true });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const leaf = new THREE.Group();
      leaf.position.copy(top);
      leaf.rotation.y = a;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.quadraticCurveTo(1.0, 0.45, 2.2, 0); shape.quadraticCurveTo(1.0, -0.45, 0, 0);
      const lg = new THREE.ShapeGeometry(shape, 6);
      const lm = add(leaf, lg, leafM, [0, 0, 0], [Math.PI / 2, 0.35, 0], s);
      lm.rotation.set(-Math.PI / 2 + 0.0, 0, 0);
      leaf.rotation.z = -0.35;
      leaf.children[0].rotation.x = -Math.PI / 2;
      leaf.children[0].rotation.y = 0.45;
      g.add(leaf);
    }
    for (let i = 0; i < 3; i++) add(g, G.sphereLo, M('#6b4a20', { r: 0.8 }), [top.x + Math.cos(i * 2) * 0.2, top.y - 0.2, Math.sin(i * 2) * 0.2], [0, 0, 0], 0.16 * s);
    this.statics.add(g);
    this.colliders.push({ x, z, r: 0.45 });
  }

  _buildDecor() {
    const palms = [[-13, -6, 1.1], [-7, -11, 1], [2, -13.5, 1.2], [10, -10, 1], [13.5, -3, 1.1], [14, 8, 1], [-14.5, 8.5, 1.15], [-5, 13.8, 0.9], [7, 13, 1.05], [-1, -7, 0.95]];
    palms.forEach(([x, z, s], i) => this._palm(x, z, s, 0.15 + (i % 3) * 0.08, i * 1.3));
    // rocks
    const rockM = M('#9a958c', { r: 1, flat: true });
    const rocks = [[-15.5, 2, 0.9], [15.8, 2.5, 0.7], [11, -13, 1.1], [-11, -12.5, 0.8], [5, 15.8, 0.6], [-8, 15, 0.7], [17.5, 12, 1.3], [-18, -5, 1.4]];
    rocks.forEach(([x, z, s]) => {
      const r = add(this.statics, new THREE.DodecahedronGeometry(1, 0), rockM, [x, 0.3, z], [Math.random(), Math.random(), Math.random()], [s, s * 0.7, s]);
      if (Math.hypot(x, z) < WALK_R) this.colliders.push({ x, z, r: s * 0.9 });
    });
    // bushes + flowers
    const bushM = M('#3f9a3a', { r: 1, flat: true });
    [[-12, -2], [12, 4], [-3, -10], [6, -8], [-9, 9.5], [11, -5]].forEach(([x, z]) => {
      for (let k = 0; k < 3; k++) add(this.statics, G.sphereLo, bushM, [x + (k - 1) * 0.45, 0.75, z + (k % 2) * 0.3], [0, 0, 0], 0.55 - k * 0.05);
      this.colliders.push({ x, z, r: 0.9 });
    });
    const flowerCols = ['#ff5c8a', '#ffd23f', '#ffffff', '#b45cff', '#ff8a3d'];
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 12;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) < 2 && z > 4) continue;
      add(this.statics, G.cyl, M('#3a8a2a'), [x, 0.6, z], [0, 0, 0], [0.015, 0.2, 0.015]).castShadow = false;
      add(this.statics, G.sphereLo, M(flowerCols[i % 5]), [x, 0.72, z], [0, 0, 0], 0.07).castShadow = false;
    }
    // grass tufts
    const tuftM = M('#4caa38', { r: 1, ds: true });
    for (let i = 0; i < 120; i++) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 13.5;
      const t = add(this.statics, G.cone4, tuftM, [Math.cos(a) * r, 0.6, Math.sin(a) * r], [0, Math.random() * 3, 0], [0.12, 0.25, 0.04]);
      t.castShadow = false;
    }
    // campfire (lights up at night)
    const fire = new THREE.Group();
    fire.position.set(6.5, 0.5, 8.5);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(fire, new THREE.DodecahedronGeometry(0.18, 0), rockM, [Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55]); }
    for (let i = 0; i < 4; i++) add(fire, cylG(0.06, 0.06, 0.8, 6), M('#5a3a1e'), [0, 0.15, 0], [Math.PI / 2 - 0.3, i * 0.8, 0]);
    const flame = add(fire, G.cone, M('#ffb020', { e: '#ff7a10', ei: 2, op: 0.9 }), [0, 0.45, 0], [0, 0, 0], [0.22, 0.6, 0.22]);
    const flame2 = add(fire, G.cone, M('#fff2a8', { e: '#ffd23f', ei: 2, op: 0.9 }), [0, 0.38, 0], [0, 0, 0], [0.12, 0.4, 0.12]);
    flame.castShadow = flame2.castShadow = false;
    flame.userData.noMerge = flame2.userData.noMerge = true;
    const fl = new THREE.PointLight('#ff9a40', 0, 12, 1.5);
    fl.position.set(6.5, 1.3, 8.5);
    this.statics.add(fire);
    this.scene.add(fl);
    this.colliders.push({ x: 6.5, z: 8.5, r: 0.9 });
    // logs to sit on
    add(this.statics, cylG(0.22, 0.22, 1.6, 10), M('#7a5230', { r: 1 }), [6.5, 0.72, 10.2], [0, 0, Math.PI / 2]);
    add(this.statics, cylG(0.22, 0.22, 1.6, 10), M('#7a5230', { r: 1 }), [8.3, 0.72, 8.3], [0, 0.4, Math.PI / 2]).rotation.set(Math.PI / 2, 0, 0.4);
    this.fire = { flame, flame2, light: fl };
  }

  _buildDistant() {
    const mk = (x, z, s, h) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      add(g, cylG(s * 1.0, s * 1.3, 1.2, 24), M('#ecd9a0', { r: 1 }), [0, -0.2, 0]);
      const hill = new THREE.DodecahedronGeometry(1, 1);
      add(g, hill, M('#4f9a45', { r: 1, flat: true }), [0, 0.3, 0], [0, s, 0], [s * 0.95, h * 0.75, s * 0.95]);
      add(g, hill, M('#5aa84e', { r: 1, flat: true }), [s * 0.45, 0.3, s * 0.2], [0, s * 2, 0], [s * 0.6, h * 0.5, s * 0.6]);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        add(g, cylG(0.4, 0.5, 6, 6), M('#8a6a48'), [Math.cos(a) * s * 0.7, 3, Math.sin(a) * s * 0.7], [0, 0, 0.1]);
        add(g, G.sphereLo, M('#3f9a3a', { flat: true }), [Math.cos(a) * s * 0.7, 6.5, Math.sin(a) * s * 0.7], [0, 0, 0], [2.4, 0.9, 2.4]);
      }
      this.statics.add(g);
    };
    mk(-160, 230, 26, 34);
    mk(190, 260, 34, 48);
    mk(320, 60, 22, 20);
    mk(-300, 90, 30, 40);
    mk(-120, -260, 28, 30);
    mk(250, -200, 24, 26);
    // lighthouse
    const lh = new THREE.Group();
    lh.position.set(70, 0, 120);
    add(lh, new THREE.DodecahedronGeometry(6, 0), M('#8a857c', { flat: true, r: 1 }), [0, 0, 0], [0, 0, 0], [1, 0.5, 1]);
    const stripes = canvasTex(64, 256, (c, w, h) => { for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#e0403a'; c.fillRect(0, i * h / 6, w, h / 6); } });
    add(lh, cylG(1.3, 2.0, 14, 20), M('#ffffff', { map: stripes }), [0, 9, 0]);
    add(lh, cylG(1.5, 1.5, 0.4, 20), M('#333333'), [0, 16.2, 0]);
    const lamp = add(lh, cylG(1.0, 1.0, 1.6, 16), M('#fff2b0', { e: '#ffe27a', ei: 0.3, op: 0.8 }), [0, 17.2, 0]);
    add(lh, new THREE.ConeGeometry(1.5, 1.4, 8), M('#e0403a'), [0, 18.7, 0]);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 60, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#fff6c0', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.geometry.translate(0, -30, 0);
    beam.rotation.z = Math.PI / 2;
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 17.2, 0);
    beamPivot.add(beam);
    beamPivot.userData.noMerge = true;
    lh.add(beamPivot);
    this.statics.add(lh);
    this.lighthouse = { lamp, beam, beamPivot };
  }

  _buildClouds() {
    this.clouds = new THREE.Group();
    const cm = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25, transparent: true, opacity: 0.95, fog: false, flatShading: true });
    this.cloudMat = cm;
    for (let i = 0; i < 18; i++) {
      const c = new THREE.Group();
      const n = 4 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(G.sphereLo, cm);
        m.position.set((k - n / 2) * 6 + Math.random() * 3, Math.random() * 3, Math.random() * 5);
        m.scale.setScalar(5 + Math.random() * 5);
        m.scale.y *= 0.6;
        c.add(m);
      }
      const a = Math.random() * Math.PI * 2, r = 220 + Math.random() * 280;
      c.position.set(Math.cos(a) * r, 70 + Math.random() * 60, Math.sin(a) * r);
      c.userData.speed = 0.6 + Math.random() * 0.8;
      c.children.forEach(m => { m.castShadow = false; });
      mergeDirectChildren(c);
      c.children.forEach(m => { m.castShadow = false; m.receiveShadow = false; });
      this.clouds.add(c);
    }
    this.scene.add(this.clouds);
  }

  _buildBirds() {
    this.birds = [];
    const bm = M('#ffffff', { r: 0.8 });
    const wm = M('#e8e8e8', { r: 0.8, ds: true });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Group();
      add(b, G.sphereLo, bm, [0, 0, 0], [0, 0, 0], [0.18, 0.15, 0.4]);
      add(b, G.cone, M('#ffb020'), [0, 0, 0.45], [Math.PI / 2, 0, 0], [0.04, 0.12, 0.04]);
      const wl = new THREE.Group(), wr = new THREE.Group();
      add(wl, G.box, wm, [0.45, 0, 0], [0, 0, 0], [0.9, 0.03, 0.3]);
      add(wr, G.box, wm, [-0.45, 0, 0], [0, 0, 0], [0.9, 0.03, 0.3]);
      add(wl, G.box, M('#333'), [0.85, 0.01, 0], [0, 0, 0], [0.2, 0.035, 0.3]);
      add(wr, G.box, M('#333'), [-0.85, 0.01, 0], [0, 0, 0], [0.2, 0.035, 0.3]);
      b.add(wl, wr);
      b.userData = { wl, wr, r: 18 + i * 7, h: 10 + i * 2.5, sp: 0.18 + i * 0.04, ph: i * 1.7, cx: (i % 2 ? 6 : -4), cz: 12 + i * 3 };
      this.scene.add(b);
      this.birds.push(b);
    }
  }

  // ---------- particles: splashes, sparkles, ripples ----------
  _buildParticles() {
    const N = 600;
    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(N * 3);
    this.pCol = new Float32Array(N * 3);
    this.pVel = new Float32Array(N * 3);
    this.pLife = new Float32Array(N);
    this.pGrav = new Float32Array(N);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    const dot = canvasTex(32, 32, (c) => {
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    });
    dot.colorSpace = THREE.NoColorSpace;
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.22, map: dot, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
    pts.frustumCulled = false;
    this.particles = pts;
    this.pIdx = 0;
    for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = -999;
    this.scene.add(pts);
    // glow sparkles (additive)
    const geo2 = geo.clone();
    this.sPos = new Float32Array(N * 3); this.sCol = new Float32Array(N * 3); this.sVel = new Float32Array(N * 3); this.sLife = new Float32Array(N);
    for (let i = 0; i < N; i++) this.sPos[i * 3 + 1] = -999;
    geo2.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3));
    geo2.setAttribute('color', new THREE.BufferAttribute(this.sCol, 3));
    const spk = new THREE.Points(geo2, new THREE.PointsMaterial({ size: 0.35, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    spk.frustumCulled = false;
    this.sparks = spk; this.sIdx = 0;
    this.scene.add(spk);
    // ripples
    this.ripples = [];
    const rg = new THREE.RingGeometry(0.8, 1, 40);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this.ripples.push({ m, life: 0, max: 1, size: 1 });
    }
    this.rIdx = 0;
  }

  splash(pos, count = 30, power = 1, color = '#ffffff') {
    const c = new THREE.Color(color);
    const N = this.pLife.length;
    for (let k = 0; k < count; k++) {
      const i = this.pIdx = (this.pIdx + 1) % N;
      const a = Math.random() * Math.PI * 2, s = (0.5 + Math.random() * 1.8) * power;
      this.pPos[i * 3] = pos.x + Math.cos(a) * 0.15; this.pPos[i * 3 + 1] = pos.y + 0.05; this.pPos[i * 3 + 2] = pos.z + Math.sin(a) * 0.15;
      this.pVel[i * 3] = Math.cos(a) * s; this.pVel[i * 3 + 1] = (2.5 + Math.random() * 3.5) * power; this.pVel[i * 3 + 2] = Math.sin(a) * s;
      const shadeK = 0.8 + Math.random() * 0.2;
      this.pCol[i * 3] = c.r * shadeK; this.pCol[i * 3 + 1] = c.g * shadeK; this.pCol[i * 3 + 2] = c.b * shadeK;
      this.pLife[i] = 0.8 + Math.random() * 0.6;
    }
    this.ripple(pos, 0.6 * power + 0.4);
  }

  sparkle(pos, color = '#ffe37a', count = 30, spread = 1, up = 1) {
    const c = new THREE.Color(color);
    const N = this.sLife.length;
    for (let k = 0; k < count; k++) {
      const i = this.sIdx = (this.sIdx + 1) % N;
      this.sPos[i * 3] = pos.x + (Math.random() - 0.5) * spread; this.sPos[i * 3 + 1] = pos.y + (Math.random() - 0.5) * spread; this.sPos[i * 3 + 2] = pos.z + (Math.random() - 0.5) * spread;
      this.sVel[i * 3] = (Math.random() - 0.5) * 2; this.sVel[i * 3 + 1] = Math.random() * 2 * up; this.sVel[i * 3 + 2] = (Math.random() - 0.5) * 2;
      const hueShift = color === 'rainbow' ? new THREE.Color().setHSL(Math.random(), 0.9, 0.6) : c;
      this.sCol[i * 3] = hueShift.r; this.sCol[i * 3 + 1] = hueShift.g; this.sCol[i * 3 + 2] = hueShift.b;
      this.sLife[i] = 0.8 + Math.random() * 0.8;
    }
  }

  ripple(pos, size = 1) {
    const r = this.ripples[this.rIdx = (this.rIdx + 1) % this.ripples.length];
    r.m.position.set(pos.x, waveHeight(pos.x, pos.z, this.time) + 0.03, pos.z);
    r.life = 0; r.max = 1.2; r.size = size; r.m.visible = true;
  }

  _updateParticles(dt) {
    const N = this.pLife.length;
    for (let i = 0; i < N; i++) {
      if (this.pLife[i] > 0) {
        this.pLife[i] -= dt;
        this.pVel[i * 3 + 1] -= 12 * dt;
        this.pPos[i * 3] += this.pVel[i * 3] * dt;
        this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
        this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
        if (this.pPos[i * 3 + 1] < -0.2 || this.pLife[i] <= 0) { this.pLife[i] = 0; this.pPos[i * 3 + 1] = -999; }
      }
      if (this.sLife[i] > 0) {
        this.sLife[i] -= dt;
        this.sVel[i * 3 + 1] -= 0.5 * dt;
        this.sPos[i * 3] += this.sVel[i * 3] * dt;
        this.sPos[i * 3 + 1] += this.sVel[i * 3 + 1] * dt;
        this.sPos[i * 3 + 2] += this.sVel[i * 3 + 2] * dt;
        const f = Math.max(0, Math.min(1, this.sLife[i]));
        this.sCol[i * 3] *= 0.985; this.sCol[i * 3 + 1] *= 0.985; this.sCol[i * 3 + 2] *= 0.985;
        if (this.sLife[i] <= 0 || f <= 0) { this.sLife[i] = 0; this.sPos[i * 3 + 1] = -999; }
      }
    }
    this.particles.geometry.attributes.position.needsUpdate = true;
    this.particles.geometry.attributes.color.needsUpdate = true;
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.color.needsUpdate = true;
    for (const r of this.ripples) {
      if (!r.m.visible) continue;
      r.life += dt;
      const k = r.life / r.max;
      if (k >= 1) { r.m.visible = false; continue; }
      const s = r.size * (0.3 + k * 1.6);
      r.m.scale.set(s, s, s);
      r.m.material.opacity = (1 - k) * 0.6;
    }
  }

  // ---------- ambient jumping fish ----------
  _ambientFish(dt) {
    this._jumpTimer -= dt;
    if (!this._jumper && this._jumpTimer <= 0) {
      const ids = ['minnow', 'sardine', 'mackerel', 'trout', 'salmon'];
      const f = buildFish(FISH_BY_ID[ids[Math.floor(Math.random() * ids.length)]]);
      const a = (Math.random() - 0.5) * 2.2 + Math.PI / 2, r = 26 + Math.random() * 30;
      const start = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      const dir = Math.random() * Math.PI * 2;
      f.rotation.y = dir;
      f.position.copy(start);
      f.scale.setScalar(0.8);
      this.scene.add(f);
      this._jumper = { f, t: 0, start, dir };
      this.splash(start, 10, 0.5);
      this.onAmbientSplash?.(start, 0.25);
    }
    if (this._jumper) {
      const j = this._jumper;
      j.t += dt;
      const k = j.t / 0.9;
      const dx = Math.cos(j.dir) * 2.2 * k, dz = -Math.sin(j.dir) * 2.2 * k;
      j.f.position.set(j.start.x + dx, Math.sin(k * Math.PI) * 1.4 - 0.1, j.start.z + dz);
      j.f.rotation.z = (0.5 - k) * 2.2;
      animateFish(j.f, this.time, 2);
      if (k >= 1) {
        this.splash(j.f.position, 14, 0.6);
        this.onAmbientSplash?.(j.f.position, 0.3);
        this.scene.remove(j.f);
        this._jumper = null;
        this._jumpTimer = 5 + Math.random() * 10;
      }
    }
  }

  // ---------- ground queries ----------
  onDock(x, z) {
    if (x >= DOCK.x0 && x <= DOCK.x1 && z >= DOCK.z0 && z <= DOCK.z1 + 0.6) return true;
    const e = this.dockEnd;
    return x >= e.x0 + 0.3 && x <= e.x1 - 0.3 && z >= e.z0 && z <= e.z1 - 0.3;
  }
  isWalkable(x, z) {
    if (this.onDock(x, z)) return true;
    return Math.hypot(x, z) < WALK_R;
  }
  groundHeight(x, z) {
    if (this.onDock(x, z) && z > 13.2) return DOCK.y;
    const r = Math.hypot(x, z);
    if (r <= 15.6) return 0.5;
    if (r <= 16.8) return 0.5 - (r - 15.6) / 1.2 * 0.06;
    return Math.max(0.15, 0.44 - (r - 16.8) / 1.4 * 0.29);
  }

  // ---------- day / night ----------
  hours() {
    const t = ((Date.now() / 1000 + this.timeOffset) / DAY_LENGTH) % 1;
    return (t * 24 + 8) % 24; // start mornings at 8am-ish
  }
  isNight(h = this.hours()) { return h >= 19.5 || h < 5.5; }
  timeLabel(h = this.hours()) {
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const ampm = hh >= 12 ? 'PM' : 'AM';
    const h12 = ((hh + 11) % 12) + 1;
    return `${h12}:${String(mm).padStart(2, '0')} ${ampm}`;
  }

  _updateDayNight() {
    const h = this.hours();
    const night = this.isNight(h);
    const top = lerpKey(h, 'top', new THREE.Color());
    const hor = lerpKey(h, 'hor', new THREE.Color());
    const sunC = lerpKey(h, 'sun', new THREE.Color());
    const sunI = lerpKey(h, 'sunI');
    const hemiI = lerpKey(h, 'hemi');
    // sun path: rises east (+x), sets west (-x), arcs over the south (+z)
    const th = ((h - 6) / 12) * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(th), Math.sin(th) * 0.9, 0.45 + Math.sin(th) * 0.2).normalize();
    const moonDir = new THREE.Vector3(-Math.cos(th), -Math.sin(th) * 0.9 + 0.05, 0.6).normalize();
    const sunUp = sunDir.y > -0.02;
    const nightK = Math.min(1, Math.max(0, (-sunDir.y + 0.08) / 0.25));
    this.nightK = nightK;

    this.skyU.uTop.value.copy(top);
    this.skyU.uHorizon.value.copy(hor);
    this.skyU.uSunDir.value.copy(sunDir);
    this.skyU.uSunColor.value.copy(sunC).multiplyScalar(sunUp ? 1 : 0);
    this.skyU.uMoonDir.value.copy(moonDir);
    this.skyU.uNight.value = nightK;
    this.skyU.uTime.value = this.time;
    this.skyU.uBottom.value.copy(lerpKey(h, 'deep', new THREE.Color()));

    const lightDir = sunUp ? sunDir : moonDir;
    this.sun.position.copy(lightDir).multiplyScalar(80).add(this.sun.target.position);
    this.sun.color.copy(sunUp ? sunC : new THREE.Color('#9fb4ff'));
    this.sun.intensity = sunUp ? sunI : 0.55;
    this.hemi.intensity = hemiI;
    this.hemi.color.copy(hor).lerp(top, 0.3);
    this.hemi.groundColor.set(night ? '#1a2030' : '#8a7a5a');
    this.scene.environmentIntensity = 0.15 + 0.5 * (1 - nightK);

    const fogN = lerpKey(h, 'fogN');
    this.scene.fog.color.copy(hor);
    this.scene.fog.near = fogN;
    this.scene.fog.far = 650;

    const W = this.waterU;
    W.uDeep.value.copy(lerpKey(h, 'deep', new THREE.Color()));
    W.uShallow.value.copy(lerpKey(h, 'shallow', new THREE.Color()));
    W.uSky.value.copy(hor).lerp(top, 0.35);
    W.uSunDir.value.copy(sunDir);
    W.uSunColor.value.copy(sunC);
    W.uSunStrength.value = sunUp ? Math.min(1, sunDir.y * 4) : 0;
    W.uFogColor.value.copy(hor);
    W.uFogNear.value = fogN; W.uFogFar.value = 650;
    W.uNight.value = nightK;
    W.uMoonDir.value.copy(moonDir);
    W.uTime.value = this.time;

    // lights on at night
    for (const l of this.lanterns) {
      l.glass.material.emissiveIntensity = 0.2 + nightK * 2.2;
      if (l.light) l.light.intensity = nightK * 6;
    }
    this.fire.light.intensity = 1.5 + nightK * 8 + Math.sin(this.time * 13) * 0.6;
    this.cloudMat.color.copy(hor).lerp(new THREE.Color('#ffffff'), 0.6 - nightK * 0.5);
    this.cloudMat.emissiveIntensity = 0.25 - nightK * 0.2;
    this.lighthouse.beam.material.opacity = nightK * 0.18;
    this.lighthouse.lamp.material.emissiveIntensity = 0.3 + nightK * 2;
    this.spotRing.material.color.set(night ? '#7ad7ff' : '#ffe37a');
    return { h, night, nightK };
  }

  update(dt) {
    this.time += dt;
    const info = this._updateDayNight();
    for (const c of this.clouds.children) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 520) c.position.x = -520;
    }
    for (const b of this.birds) {
      const u = b.userData;
      const a = this.time * u.sp + u.ph;
      b.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(a * 2) * 1.2, u.cz + Math.sin(a) * u.r);
      b.rotation.y = -a;
      const flap = Math.sin(this.time * 9 + u.ph) * 0.5;
      u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
    }
    this.fire.flame.scale.set(0.22 + Math.sin(this.time * 17) * 0.02, 0.6 + Math.sin(this.time * 11) * 0.08, 0.22);
    this.fire.flame2.scale.y = 0.4 + Math.sin(this.time * 15 + 1) * 0.06;
    if (Math.random() < dt * 8) this.sparkle(new THREE.Vector3(6.5, 1.1, 8.5), '#ff9a40', 1, 0.3, 1);
    this.lighthouse.beamPivot.rotation.y = this.time * 0.5;
    this.spotRing.material.opacity = 0.45 + Math.sin(this.time * 3) * 0.25;
    this.spotRing.rotation.z = this.time * 0.3;
    for (const u of this.updaters) u(dt, this.time);
    this._ambientFish(dt);
    this._updateParticles(dt);
    return info;
  }
}

function cylG(rt, rb, h, seg = 16, open = false) {
  return new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 9), 1, open);
}
