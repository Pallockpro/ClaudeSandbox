// ============================================================
//  3D models: characters, hair, outfits, hats, rods, fish
//  Characters use rigged adult GLB models (see humans.js) and fall
//  back to a procedural body; everything else is built from shapes.
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { modelFileFor, getTemplate, loadTemplate, templateState, buildHuman, limbDir, aimBone, dirToPitchRoll, HUMAN_HEIGHT } from './humans.js';

// ---------- material + geometry helpers ----------
const _mats = new Map();
export function M(color, o = {}) {
  const key = [color, o.r, o.m, o.e, o.ei, o.op, o.smooth, o.ds, o.map?.uuid, o.emap?.uuid].join('|');
  let m = _mats.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.8, metalness: o.m ?? 0, flatShading: !o.smooth });   // low-poly: faceted by default
  if (o.map) m.map = o.map;
  if (o.e) { m.emissive = new THREE.Color(o.e); m.emissiveIntensity = o.ei ?? 0.6; }
  if (o.emap) { m.emissiveMap = o.emap; m.emissive = new THREE.Color('#ffffff'); m.emissiveIntensity = o.ei ?? 1; }
  if (o.op !== undefined) { m.transparent = true; m.opacity = o.op; m.depthWrite = o.op > 0.85; }
  if (o.ds) m.side = THREE.DoubleSide;
  _mats.set(key, m);
  return m;
}

const G = {
  // low-poly look: few segments, faceted shading
  sphere: new THREE.SphereGeometry(1, 10, 7),
  sphereLo: new THREE.SphereGeometry(1, 7, 5),
  hemi: new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 9),
  cylOpen: new THREE.CylinderGeometry(1, 1, 1, 9, 1, true),
  cone: new THREE.ConeGeometry(1, 1, 8),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  box: new THREE.BoxGeometry(1, 1, 1),
};
const _caps = new Map();
function capsule(r, len) {
  const k = r + ':' + len;
  if (!_caps.has(k)) _caps.set(k, new THREE.CapsuleGeometry(r, len, 2, 7));
  return _caps.get(k);
}
const _cyls = new Map();
function cylG(rt, rb, h, seg = 20, open = false) {
  seg = Math.min(seg, 10);
  const k = [rt, rb, h, seg, open].join(':');
  if (!_cyls.has(k)) _cyls.set(k, new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
  return _cyls.get(k);
}

function add(parent, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(p[0], p[1], p[2]);
  m.rotation.set(r[0], r[1], r[2]);
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(s[0], s[1], s[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}


// ---------- geometry merging (big performance win on iPad / laptops) ----------
const _m4 = new THREE.Matrix4();
export function mergeGeometries(entries) {
  let total = 0;
  const parts = [];
  for (const { geo, matrix } of entries) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
    total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

function mergeable(o) { return o.isMesh && !Array.isArray(o.material) && !o.userData.noMerge && o.material.visible !== false; }

// Merge the direct mesh children of a rigid group, one mesh per material
export function mergeDirectChildren(group) {
  const byMat = new Map();
  for (const c of [...group.children]) {
    if (!mergeable(c) || c.children.length) continue;
    c.updateMatrix();
    if (!byMat.has(c.material)) byMat.set(c.material, []);
    byMat.get(c.material).push(c);
  }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const geo = mergeGeometries(list.map(c => ({ geo: c.geometry, matrix: c.matrix })));
    const cast = list.some(c => c.castShadow);
    for (const c of list) group.remove(c);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = true;
    group.add(m);
  }
}

// Flatten every static mesh under root into a few merged meshes (in root's space)
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map();
  const skip = (o) => { for (let p = o; p && p !== root; p = p.parent) if (p.userData.noMerge) return true; return false; };
  root.traverse(o => {
    if (!mergeable(o) || skip(o)) return;
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(o);
  });
  for (const [mat, list] of byMat) {
    const geo = mergeGeometries(list.map(o => ({ geo: o.geometry, matrix: _m4.multiplyMatrices(inv, o.matrixWorld).clone() })));
    const cast = list.some(o => o.castShadow);
    for (const o of list) o.parent.remove(o);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = true;
    root.add(m);
  }
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const shade = (hex, amt) => {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
};

// =============================================================
//  CHARACTER
// =============================================================
const SHOE = '#3a302a';
const _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _hq3 = new THREE.Quaternion();
const _hd = new THREE.Vector3(), _hv1 = new THREE.Vector3(), _hv2 = new THREE.Vector3(), _hv3 = new THREE.Vector3();
const _he1 = new THREE.Euler(), _he2 = new THREE.Euler();

export class Character {
  constructor(look) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.rodHolder = new THREE.Group();
    this.holdSlot = new THREE.Group();   // where a caught fish is shown (above head)
    this.anim = { t: Math.random() * 10, walk: 0, state: 'idle', stateT: 0, look: 0 };
    this.rod = null;
    this.setLook(look);
  }

  setLook(look) {
    this.look = Object.assign({}, look);
    const file = modelFileFor(this.look);
    const state = templateState(file);
    const token = this._lookToken = {};
    if (state === 'none' || state === 'loading') {
      // load the model, then rebuild; keep whatever is showing meanwhile
      loadTemplate(file).then(() => { if (this._lookToken === token) { this.setLook(this.look); this.onRebuilt?.(); } });
      if (this.body.children.length) return;
    }
    this._clearBody();
    const info = getTemplate(file);
    if (info) this._buildHuman(info);
    else this._buildProcedural();
  }

  _clearBody() {
    if (this.human) {
      this.human.mixer.stopAllAction();
      this.human.mixer.uncacheRoot(this.human.model);
      this.human.model.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(m => m.dispose()); });
      this.human = null;
    }
    while (this.body.children.length) this.body.remove(this.body.children[0]);
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
  }

  // ---------- adult GLB body ----------
  _buildHuman(info) {
    const L = this.look;
    const h = this.human = buildHuman(info, L, this.body);
    this.parts = { head: h.headAnchor, handR: h.bones.handR || h.bones.lowerArmR };
    this.dangles = [];
    this.hairGroup = null;
    this.hatGroup = new THREE.Group();
    h.headAnchor.add(this.hatGroup);
    const hat = buildHat(L.hat);
    if (hat) {
      this.hatGroup.add(hat);
      const groups = [];
      hat.traverse(o => { if (o.isMesh) o.castShadow = true; else groups.push(o); });
      groups.forEach(mergeDirectChildren);
    }
    this.rodHolder.position.set(0, 0, 0);
    this.rodHolder.rotation.set(0, 0, 0);
    this.body.add(this.rodHolder);
    this.holdSlot.position.set(0, HUMAN_HEIGHT + 0.55, 0.1);
    this.body.add(this.holdSlot);
    h.wR = 0; h.wL = 0; h.current = null;
    Object.assign(this.anim, { sArmR: -0.35, sArmL: 0, sArmRz: 0, sArmLz: 0 });
    this._play('idle', 0);
    h.mixer.update(0);
  }

  _play(name, fade = 0.25) {
    const h = this.human;
    const a = h.actions[name] || h.actions.idle;
    if (!a || h.current === a) return;
    a.reset();
    a.enabled = true;
    a.setEffectiveTimeScale(1);
    a.setEffectiveWeight(1);
    if (h.current && fade > 0) { a.fadeIn(fade); h.current.fadeOut(fade); }
    else if (h.current) h.current.stop();
    a.play();
    h.current = a;
  }

  // ---------- procedural (fallback) body ----------
  _buildProcedural() {
    const L = this.look;
    const skin = M(L.skin, { r: 0.7 });
    const top = M(L.top, { r: 0.85 });
    const bottom = M(L.bottom, { r: 0.85 });
    const parts = this.parts = {};

    // ----- outfit rules -----
    const o = L.outfit;
    let sleeve = 'short', sleeveMat = top, legMat = bottom, torsoMat = top;
    if (['hoodie', 'raincoat', 'tuxedo', 'wetsuit', 'robe', 'vest'].includes(o)) sleeve = 'long';
    if (o === 'dress') legMat = skin;
    if (o === 'wetsuit') legMat = top;
    if (o === 'sailor') { torsoMat = M('#ffffff', { r: 0.85 }); sleeveMat = torsoMat; }
    if (o === 'vest') { torsoMat = M('#f4f1e8', { r: 0.85 }); sleeveMat = torsoMat; }
    if (o === 'tuxedo') { /* jacket = top */ }

    // ----- legs -----
    const legGeo = capsule(0.12, 0.36);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.15 * side, 0.72, 0);
      add(pivot, legGeo, legMat, [0, -0.3, 0]);
      add(pivot, G.sphere, M(SHOE), [0, -0.62, 0.05], [0, 0, 0], [0.14, 0.1, 0.21]);
      this.body.add(pivot);
      parts[side < 0 ? 'legR' : 'legL'] = pivot;
    }

    // ----- torso -----
    const torso = add(this.body, capsule(0.3, 0.3), torsoMat, [0, 1.03, 0], [0, 0, 0], [1, 1, 0.82]);
    parts.torso = torso;
    this._outfitExtras(o, top, bottom, skin);

    // ----- arms -----
    const armGeo = capsule(0.09, 0.34);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.39 * side, 1.36, 0);
      const armMat = sleeve === 'long' ? sleeveMat : skin;
      add(pivot, armGeo, armMat, [0, -0.26, 0]);
      if (sleeve === 'short') add(pivot, cylG(0.125, 0.115, 0.22), sleeveMat, [0, -0.08, 0]);
      const hand = new THREE.Group();
      hand.position.set(0, -0.52, 0);
      add(hand, G.sphere, skin, [0, 0, 0], [0, 0, 0], 0.105);
      pivot.add(hand);
      this.body.add(pivot);
      parts[side < 0 ? 'armR' : 'armL'] = pivot;
      parts[side < 0 ? 'handR' : 'handL'] = hand;
    }
    parts.handR.add(this.rodHolder);
    this.rodHolder.rotation.set(1.75, 0, 0.32);
    this.rodHolder.position.set(0, -0.02, 0);

    // ----- head -----
    const head = new THREE.Group();
    head.position.set(0, 1.47, 0);
    this.body.add(head);
    parts.head = head;
    const hc = new THREE.Group(); // head center
    hc.position.y = 0.4;
    head.add(hc);
    parts.headCenter = hc;
    add(hc, G.sphere, skin, [0, 0, 0], [0, 0, 0], 0.44);
    // ears
    add(hc, G.sphere, skin, [0.43, -0.02, 0], [0, 0, 0], [0.07, 0.11, 0.08]);
    add(hc, G.sphere, skin, [-0.43, -0.02, 0], [0, 0, 0], [0.07, 0.11, 0.08]);
    // eyes
    const eyeM = M('#1c1410', { r: 0.3 });
    const shineM = M('#ffffff', { r: 0.2, e: '#ffffff', ei: 0.5 });
    for (const sx of [-1, 1]) {
      add(hc, G.sphere, eyeM, [0.15 * sx, 0.02, 0.4], [0, 0, 0], [0.065, 0.085, 0.04]);
      add(hc, G.sphere, shineM, [0.15 * sx + 0.02, 0.05, 0.435], [0, 0, 0], 0.02);
      if (L.gender === 'girl') {
        for (const k of [0, 1]) {
          add(hc, G.box, eyeM, [0.15 * sx + sx * (0.05 + k * 0.025), 0.1 + k * 0.015, 0.4], [0, 0, sx * (0.6 + k * 0.4)], [0.05, 0.012, 0.01]);
        }
      } else {
        add(hc, G.box, M(shade(L.hairColor, -0.05)), [0.15 * sx, 0.15, 0.405], [0, 0, -sx * 0.1], [0.12, 0.025, 0.02]);
      }
      add(hc, G.sphere, M('#ff8fa3', { op: 0.55 }), [0.25 * sx, -0.1, 0.35], [0, 0.6 * sx, 0], [0.07, 0.04, 0.02]);
    }
    // nose + smile
    add(hc, G.sphere, M(shade(L.skin, -0.05), { r: 0.7 }), [0, -0.04, 0.44], [0, 0, 0], 0.035);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.016, 5, 8, Math.PI), M('#7a2a2a'));
    smile.position.set(0, -0.13, 0.41);
    smile.rotation.set(0.15, 0, Math.PI);
    hc.add(smile);

    // ----- hair & hat -----
    this.hairGroup = new THREE.Group();
    hc.add(this.hairGroup);
    buildHair(this.hairGroup, L.hair, L.hairColor, L.gender);
    this.dangles = [];
    this.hairGroup.traverse(o => { if (o.userData.dangle) this.dangles.push(o); });
    this._prevPos = null; this._prevVel = new THREE.Vector3(); this._prevBodyY = 0;
    this.hatGroup = new THREE.Group();
    hc.add(this.hatGroup);
    const hat = buildHat(L.hat);
    if (hat) this.hatGroup.add(hat);

    // re-add the fish hold slot
    this.holdSlot.position.set(0, 2.75, 0.1);
    this.body.add(this.holdSlot);

    this.root.traverse(o2 => { if (o2.isMesh) { o2.castShadow = true; } });
    // merge rigid parts to keep draw calls low
    const groups = [];
    this.body.traverse(o2 => { if (!o2.isMesh && o2 !== this.rodHolder && !this.rodHolder.getObjectById(o2.id)) groups.push(o2); });
    groups.forEach(mergeDirectChildren);
  }

  _outfitExtras(o, top, bottom, skin) {
    const b = this.body;
    const white = M('#ffffff', { r: 0.8 });
    const dark = M('#222222', { r: 0.7 });
    switch (o) {
      case 'tshirt':
        add(b, cylG(0.31, 0.31, 0.12), bottom, [0, 0.74, 0], [0, 0, 0], [1, 1, 0.84]);
        break;
      case 'hoodie': {
        const hood = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.09, 5, 8, Math.PI), top);
        hood.position.set(0, 1.4, -0.12); hood.rotation.set(-0.5, 0, 0);
        b.add(hood);
        add(b, G.box, M(shade(this.look.top, -0.08)), [0, 0.9, 0.24], [0, 0, 0], [0.32, 0.14, 0.04]);
        add(b, G.cyl, white, [0.07, 1.22, 0.25], [0, 0, 0], [0.012, 0.16, 0.012]);
        add(b, G.cyl, white, [-0.07, 1.22, 0.25], [0, 0, 0], [0.012, 0.16, 0.012]);
        add(b, cylG(0.31, 0.31, 0.12), bottom, [0, 0.74, 0], [0, 0, 0], [1, 1, 0.84]);
        break;
      }
      case 'overalls':
        add(b, G.box, bottom, [0, 0.95, 0.2], [0, 0, 0], [0.38, 0.42, 0.12]);
        add(b, G.box, bottom, [0.15, 1.25, 0.18], [0.25, 0, 0], [0.07, 0.4, 0.06]);
        add(b, G.box, bottom, [-0.15, 1.25, 0.18], [0.25, 0, 0], [0.07, 0.4, 0.06]);
        add(b, G.sphere, M('#ffd23f', { m: 0.6, r: 0.3 }), [0.15, 1.1, 0.27], [0, 0, 0], 0.035);
        add(b, G.sphere, M('#ffd23f', { m: 0.6, r: 0.3 }), [-0.15, 1.1, 0.27], [0, 0, 0], 0.035);
        add(b, cylG(0.315, 0.315, 0.2), bottom, [0, 0.76, 0], [0, 0, 0], [1, 1, 0.84]);
        break;
      case 'dress':
        add(b, cylG(0.3, 0.56, 0.5, 24), top, [0, 0.6, 0], [0, 0, 0], [1, 1, 0.9]);
        add(b, cylG(0.565, 0.565, 0.05, 24), bottom, [0, 0.36, 0], [0, 0, 0], [1, 1, 0.9]);
        add(b, new THREE.TorusGeometry(0.2, 0.035, 5, 10), bottom, [0, 1.38, 0.02], [Math.PI / 2 - 0.2, 0, 0]);
        break;
      case 'raincoat':
        add(b, cylG(0.32, 0.44, 0.42, 20), top, [0, 0.64, 0], [0, 0, 0], [1, 1, 0.88]);
        for (let i = 0; i < 4; i++) add(b, G.sphere, M('#ffffff'), [0, 1.25 - i * 0.18, 0.27 - (i > 1 ? 0.0 : 0.0) + (i === 3 ? 0.1 : 0)], [0, 0, 0], 0.03);
        add(b, new THREE.TorusGeometry(0.21, 0.07, 5, 8, Math.PI), top, [0, 1.42, -0.13], [-0.4, 0, 0]);
        break;
      case 'sailor': {
        add(b, G.box, top, [0, 1.3, -0.15], [0.2, 0, 0], [0.5, 0.3, 0.05]);
        add(b, G.cone4, top, [0, 1.28, 0.25], [Math.PI, Math.PI / 4, 0], [0.18, 0.22, 0.05]);
        add(b, G.sphere, M('#e74c3c'), [0, 1.15, 0.3], [0, 0, 0], [0.07, 0.05, 0.04]);
        add(b, G.cone4, M('#e74c3c'), [0.05, 1.05, 0.3], [0, 0, 0.3], [0.04, 0.14, 0.02]);
        add(b, G.cone4, M('#e74c3c'), [-0.05, 1.05, 0.3], [0, 0, -0.3], [0.04, 0.14, 0.02]);
        add(b, cylG(0.31, 0.31, 0.12), bottom, [0, 0.74, 0], [0, 0, 0], [1, 1, 0.84]);
        break;
      }
      case 'vest': {
        const vest = M(this.look.top, { r: 0.9 });
        add(b, G.box, vest, [0.17, 1.02, 0.17], [0, -0.35, 0], [0.22, 0.62, 0.12]);
        add(b, G.box, vest, [-0.17, 1.02, 0.17], [0, 0.35, 0], [0.22, 0.62, 0.12]);
        add(b, G.box, vest, [0, 1.02, -0.2], [0, 0, 0], [0.55, 0.62, 0.1]);
        for (const sx of [-1, 1]) for (const yy of [0.92, 1.12]) add(b, G.box, M(shade(this.look.top, -0.12)), [0.18 * sx, yy, 0.24], [0, -0.35 * sx, 0], [0.13, 0.1, 0.03]);
        add(b, cylG(0.31, 0.31, 0.12), bottom, [0, 0.74, 0], [0, 0, 0], [1, 1, 0.84]);
        break;
      }
      case 'wetsuit':
        add(b, G.box, bottom, [0.27, 1.0, 0], [0, 0, 0], [0.04, 0.6, 0.3]);
        add(b, G.box, bottom, [-0.27, 1.0, 0], [0, 0, 0], [0.04, 0.6, 0.3]);
        add(b, G.cyl, M('#cccccc', { m: 0.5, r: 0.3 }), [0, 1.2, 0.26], [0, 0, 0], [0.012, 0.35, 0.012]);
        break;
      case 'tuxedo':
        add(b, G.cone4, white, [0, 1.18, 0.22], [Math.PI, Math.PI / 4, 0], [0.16, 0.38, 0.06]);
        add(b, G.sphere, dark, [0, 1.33, 0.27], [0, 0, 0], [0.04, 0.035, 0.03]);
        add(b, G.cone4, dark, [0.06, 1.33, 0.27], [0, 0, Math.PI / 2], [0.04, 0.09, 0.02]);
        add(b, G.cone4, dark, [-0.06, 1.33, 0.27], [0, 0, -Math.PI / 2], [0.04, 0.09, 0.02]);
        for (let i = 0; i < 3; i++) add(b, G.sphere, dark, [0, 1.15 - i * 0.1, 0.29], [0, 0, 0], 0.018);
        add(b, cylG(0.31, 0.31, 0.12), bottom, [0, 0.74, 0], [0, 0, 0], [1, 1, 0.84]);
        break;
      case 'robe': {
        const trim = M(this.look.bottom, { m: 0.3, r: 0.5 });
        add(b, cylG(0.31, 0.62, 1.05, 24), top, [0, 0.52, 0], [0, 0, 0], [1, 1, 0.9]);
        add(b, cylG(0.63, 0.63, 0.08, 24), trim, [0, 0.03, 0], [0, 0, 0], [1, 1, 0.9]);
        add(b, new THREE.TorusGeometry(0.27, 0.09, 5, 10), M('#ffffff', { r: 1 }), [0, 1.36, 0], [Math.PI / 2, 0, 0]);
        add(b, G.box, trim, [0, 0.7, 0.42], [-0.15, 0, 0], [0.08, 0.9, 0.04]);
        break;
      }
    }
  }

  setRod(rodDef) {
    if (this.rod) this.rodHolder.remove(this.rod.group);
    this.rod = rodDef ? buildRod(rodDef) : null;
    if (this.rod) this.rodHolder.add(this.rod.group);
  }

  setState(s) {
    if (this.anim.state !== s) { this.anim.state = s; this.anim.stateT = 0; }
  }

  // Procedural animation. `bend` = rod bend amount (0..1)
  update(dt, moveSpeed = 0, bend = 0) {
    const a = this.anim, p = this.parts;
    a.t += dt; a.stateT += dt;
    const s = a.state;
    const lerp = (obj, key, target, k = 12) => { obj[key] += (target - obj[key]) * Math.min(1, dt * k); };
    let armR = 0, armL = 0, armRz = 0, armLz = 0, legR = 0, legL = 0, bodyY = 0, headX = 0, headY = 0, lean = 0;

    if (moveSpeed > 0.1) {
      a.walk += dt * moveSpeed * 2.2;
      const sw = Math.sin(a.walk);
      legR = sw * 0.7; legL = -sw * 0.7;
      armR = -sw * 0.5 - 0.3; armL = sw * 0.5;
      bodyY = Math.abs(Math.cos(a.walk)) * 0.08;
    } else {
      bodyY = Math.sin(a.t * 2) * 0.015;
      armR = -0.35; armL = Math.sin(a.t * 2) * 0.03;
      headY = Math.sin(a.t * 0.5) * 0.25 * (s === 'idle' ? 1 : 0);
    }
    if (s === 'fishIdle' || s === 'wait') {
      armR = -0.95; armL = -0.6; armLz = -0.35; lean = 0;
    } else if (s === 'charge') {
      armR = -2.7 + Math.sin(a.t * 10) * 0.03; armL = -0.4; lean = -0.12;
    } else if (s === 'cast') {
      const k = Math.min(1, a.stateT / 0.22);
      armR = -2.7 + k * 2.0; armL = -0.5; lean = 0.1 * k;
    } else if (s === 'reel') {
      armR = -1.05 + Math.sin(a.t * 20) * 0.04; lean = -0.15;
      armL = -1.0 + Math.sin(a.t * 16) * 0.35; armLz = -0.55 + Math.cos(a.t * 16) * 0.2;
      bodyY = Math.sin(a.t * 30) * 0.01;
    } else if (s === 'celebrate') {
      armR = -2.9; armL = -2.9; armRz = -0.2; armLz = 0.2;
      bodyY = Math.abs(Math.sin(a.stateT * 7)) * 0.35 * Math.max(0, 1 - a.stateT / 2.5);
      headX = -0.25;
    } else if (s === 'sad') {
      armR = -0.3; armL = 0; headX = 0.35; bodyY = -0.03;
    } else if (s === 'wave') {
      armL = -2.8; armLz = 0.3 + Math.sin(a.t * 12) * 0.35; armR = -0.35;
    }

    if (this.human) {
      this._updateHuman(dt, moveSpeed, { armR, armL, armRz, armLz, lean, bodyY });
    } else {
    lerp(p.armR.rotation, 'x', armR);
    lerp(p.armL.rotation, 'x', armL);
    lerp(p.armR.rotation, 'z', armRz);
    lerp(p.armL.rotation, 'z', armLz);
    lerp(p.legR.rotation, 'x', legR, 16);
    lerp(p.legL.rotation, 'x', legL, 16);
    lerp(p.head.rotation, 'x', headX, 6);
    lerp(p.head.rotation, 'y', headY, 3);
    lerp(this.body.rotation, 'x', lean, 8);
    this.body.position.y += (bodyY - this.body.position.y) * Math.min(1, dt * 15);

    this._hairPhysics(dt);
    }

    // halo bob
    if (this.look.hat === 'halo' && this.hatGroup.children[0]) {
      this.hatGroup.children[0].position.y = Math.sin(a.t * 2) * 0.04;
    }
    if (this.rod) this.rod.bend(bend, a.t);
  }

  // Adult model: animation clips for the body, plus arm poses for fishing
  _updateHuman(dt, moveSpeed, t) {
    const h = this.human, a = this.anim, s = a.state, b = h.bones, A = h.actions;
    const k = (rate) => Math.min(1, dt * rate);

    // ----- base clip -----
    let clip = 'idle';
    if (moveSpeed > 0.3) clip = (moveSpeed > 4.2 && A.run) ? 'run' : 'walk';
    else if (s === 'celebrate' && A.victory) clip = 'victory';
    else if (s === 'sad' && A.defeat) clip = 'defeat';
    else if (s === 'wave' && A.wave) clip = 'wave';
    this._play(clip);
    if (h.current) {
      const walking = h.current === A.walk || h.current === A.run;
      h.current.timeScale = walking ? Math.max(0.6, Math.min(1.7, moveSpeed / (h.current === A.run ? 5.6 : 2.6))) : 1;
    }
    h.mixer.update(dt);

    // ----- arm poses on top of the clip -----
    const fishing = s === 'fishIdle' || s === 'wait' || s === 'charge' || s === 'cast' || s === 'reel';
    const wantR = fishing || (s === 'celebrate' && !A.victory) ? 1 : 0;
    const wantL = fishing || (s === 'celebrate' && !A.victory) || (s === 'wave' && !A.wave) ? 1 : 0;
    h.wR += (wantR - h.wR) * k(s === 'cast' ? 30 : 9);
    h.wL += (wantL - h.wL) * k(9);
    const sp = s === 'cast' ? 30 : s === 'charge' ? 14 : 10;
    a.sArmR += (t.armR - a.sArmR) * k(sp);
    a.sArmL += (t.armL - a.sArmL) * k(10);
    a.sArmRz += (t.armRz - a.sArmRz) * k(10);
    a.sArmLz += (t.armLz - a.sArmLz) * k(10);

    // body lean (and a hop when celebrating without a clip)
    this.body.rotation.x += ((fishing ? t.lean : 0) - this.body.rotation.x) * k(8);
    const by = s === 'celebrate' && !A.victory ? t.bodyY : 0;
    this.body.position.y += (by - this.body.position.y) * k(15);

    this.root.updateMatrixWorld(true);
    const bodyQ = this.body.getWorldQuaternion(_hq);
    if (h.wR > 0.01 && b.upperArmR && b.lowerArmR) {
      aimBone(b.upperArmR, b.lowerArmR, limbDir(a.sArmR, a.sArmRz - 0.12, _hd).applyQuaternion(bodyQ), h.wR);
      if (b.handR && b.handR !== b.lowerArmR) aimBone(b.lowerArmR, b.handR, limbDir(a.sArmR - 0.45, a.sArmRz - 0.12, _hd).applyQuaternion(bodyQ), h.wR);
    }
    if (h.wL > 0.01 && b.upperArmL && b.lowerArmL) {
      aimBone(b.upperArmL, b.lowerArmL, limbDir(a.sArmL, a.sArmLz + 0.12, _hd).applyQuaternion(bodyQ), h.wL);
      if (b.handL && b.handL !== b.lowerArmL) aimBone(b.lowerArmL, b.handL, limbDir(a.sArmL - 0.45, a.sArmLz + 0.12, _hd).applyQuaternion(bodyQ), h.wL);
    }

    // ----- rod sits in the right hand, angled from the forearm -----
    const hand = b.handR || b.lowerArmR;
    if (hand && b.lowerArmR) {
      const inv = _hq2.copy(bodyQ).invert();
      b.lowerArmR.getWorldPosition(_hv1);
      hand.getWorldPosition(_hv2);
      _hd.subVectors(_hv2, _hv1).applyQuaternion(inv).normalize();
      const pr = dirToPitchRoll(_hd);
      // grip a little past the wrist, in body space
      _hv2.addScaledVector(_hv3.subVectors(_hv2, _hv1).normalize(), 0.07);
      this.body.worldToLocal(this.rodHolder.position.copy(_hv2));
      _he1.set(pr.pitch, 0, pr.roll);
      this.rodHolder.quaternion.setFromEuler(_he1).multiply(_hq3.setFromEuler(_he2.set(1.75, 0, 0.32)));
    }
  }

  // Spring physics for swinging hair: reacts to walking, turning, jumping
  _hairPhysics(dt) {
    if (!this.dangles.length || dt <= 0) return;
    dt = Math.min(dt, 0.05);
    const pos = this.root.position;
    if (!this._prevPos) { this._prevPos = pos.clone(); return; }
    const vel = pos.clone().sub(this._prevPos).divideScalar(dt);
    const acc = vel.clone().sub(this._prevVel).divideScalar(dt);
    this._prevPos.copy(pos); this._prevVel.copy(vel);
    // into the character's local frame
    const yaw = this.root.rotation.y;
    const fwd = Math.sin(yaw) * acc.x + Math.cos(yaw) * acc.z;
    const side = Math.cos(yaw) * acc.x - Math.sin(yaw) * acc.z;
    const by = this.body.position.y;
    const vy = (by - this._prevBodyY) / dt; this._prevBodyY = by;
    const turn = this.root.userData.turnRate || 0;
    for (const d of this.dangles) {
      const s = d.userData.dangle;
      const k = 70, c = 6;
      const fx = -fwd * 0.9 * s.floppy - s.ax * k - s.vx * c - Math.abs(vy) * 0.6 * s.floppy;
      const fz = side * 0.9 * s.floppy - s.az * k - s.vz * c + turn * 2.5 * s.floppy;
      s.vx += fx * dt; s.vz += fz * dt;
      s.ax = Math.max(-0.9, Math.min(0.9, s.ax + s.vx * dt));
      s.az = Math.max(-0.7, Math.min(0.7, s.az + s.vz * dt));
      d.rotation.x = -s.ax + Math.sin(this.anim.t * 1.7 + d.position.x * 5) * 0.03;
      d.rotation.z = s.az;
    }
  }

  rodTipWorld(target) {
    if (!this.rod) return this.parts.handR.getWorldPosition(target);
    return this.rod.tip.getWorldPosition(target);
  }
}

// =============================================================
//  HAIR
// =============================================================
// A hanging piece of hair that swings with simple spring physics
function dangle(parent, pos, floppy) {
  const p = new THREE.Group();
  p.position.set(pos[0], pos[1], pos[2]);
  p.userData.dangle = { ax: 0, az: 0, vx: 0, vz: 0, floppy };
  parent.add(p);
  return p;
}

function buildHair(g, style, color, gender) {
  if (style === 'bald') return;
  const m = M(color, { r: 0.65 });
  // cap on top + back of head
  add(g, new THREE.SphereGeometry(0.465, 12, 6, 0, Math.PI * 2, 0, 1.25), m, [0, 0.0, -0.01], [-0.22, 0, 0]);
  add(g, new THREE.SphereGeometry(0.462, 12, 6, Math.PI, Math.PI, 0.6, 1.35), m, [0, 0, 0]);
  // fringe
  for (let i = -2; i <= 2; i++) {
    add(g, G.sphere, m, [i * 0.11, 0.3 - Math.abs(i) * 0.03, 0.3 - Math.abs(i) * 0.04], [0.4, 0, i * 0.2], [0.12, 0.08, 0.1]);
  }
  switch (style) {
    case 'spiky':
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2;
        const r = 0.22;
        add(g, G.cone, m, [Math.cos(ang) * r, 0.42, Math.sin(ang) * r - 0.05], [Math.sin(ang) * 0.6, 0, -Math.cos(ang) * 0.6], [0.09, 0.28, 0.09]);
      }
      add(g, G.cone, m, [0, 0.5, -0.02], [0, 0, 0], [0.1, 0.3, 0.1]);
      break;
    case 'curly':
      for (let i = 0; i < 26; i++) {
        const u = Math.random(), v = Math.random();
        const th = Math.acos(1 - v * 1.2), ph = u * Math.PI * 2;
        const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        if (z > 0.55 && y < 0.6) continue;
        add(g, G.sphereLo, m, [x * 0.47, y * 0.47, z * 0.47 - 0.03], [0, 0, 0], 0.14);
      }
      break;
    case 'long': {
      const back = dangle(g, [0, 0.12, -0.3], 0.6);
      add(back, capsule(0.3, 0.35), m, [0, -0.45, 0.06], [0.15, 0, 0], [1.25, 1, 0.45]);
      for (const sx of [-1, 1]) {
        const lock = dangle(g, [0.38 * sx, 0.05, 0.12], 1.2);
        add(lock, capsule(0.08, 0.45), m, [0, -0.33, 0], [0, 0, 0.08 * sx]);
      }
      break;
    }
    case 'ponytail': {
      add(g, G.sphere, M(gender === 'girl' ? '#ff5c8a' : shade(color, -0.1)), [0, 0.22, -0.42], [0, 0, 0], 0.07);
      const tail = dangle(g, [0, 0.2, -0.45], 1.0);
      add(tail, capsule(0.11, 0.42), m, [0, -0.27, -0.12], [0.45, 0, 0]);
      add(tail, G.sphere, m, [0, -0.55, -0.22], [0, 0, 0], 0.11);
      break;
    }
    case 'pigtails':
      for (const sx of [-1, 1]) {
        add(g, G.sphere, M('#ff5c8a'), [0.4 * sx, 0.12, -0.1], [0, 0, 0], 0.06);
        const pt = dangle(g, [0.42 * sx, 0.1, -0.1], 1.3);
        add(pt, capsule(0.1, 0.3), m, [0.08 * sx, -0.22, -0.02], [0, 0, 0.3 * sx]);
      }
      break;
    case 'bun':
      add(g, G.sphere, m, [0, 0.45, -0.18], [0, 0, 0], 0.18);
      add(g, new THREE.TorusGeometry(0.12, 0.03, 5, 8), M('#ff5c8a'), [0, 0.36, -0.14], [Math.PI / 2 + 0.4, 0, 0]);
      break;
    case 'short':
    default:
      break;
  }
}

// =============================================================
//  HATS (all positioned relative to the head centre)
// =============================================================
export function buildHat(id) {
  if (!id || id === 'none') return null;
  const g = new THREE.Group();
  switch (id) {
    case 'cap': {
      const red = M('#e74c3c', { r: 0.7 });
      add(g, G.hemi, red, [0, 0.1, -0.02], [-0.15, 0, 0], [0.5, 0.42, 0.5]);
      add(g, cylG(0.3, 0.3, 0.03, 24), red, [0, 0.14, 0.42], [0.12, 0, 0], [1, 1, 1.15]);
      add(g, G.sphere, M('#ffffff'), [0, 0.53, -0.08], [0, 0, 0], 0.04);
      add(g, G.box, M('#ffffff'), [0, 0.32, 0.41], [-0.5, 0, 0], [0.16, 0.12, 0.02]);
      break;
    }
    case 'beanie': {
      const c = M('#3e8ef7', { r: 0.95 });
      add(g, G.hemi, c, [0, 0.06, -0.01], [-0.12, 0, 0], [0.5, 0.52, 0.5]);
      add(g, new THREE.TorusGeometry(0.47, 0.07, 6, 14), M('#2d6fd0', { r: 0.95 }), [0, 0.1, 0], [Math.PI / 2 - 0.12, 0, 0]);
      add(g, G.sphere, M('#ffffff', { r: 1 }), [0, 0.6, -0.08], [0, 0, 0], 0.12);
      break;
    }
    case 'bucket': {
      const c = M('#c9b27c', { r: 0.95 });
      add(g, cylG(0.4, 0.48, 0.34, 24), c, [0, 0.35, 0], [-0.08, 0, 0]);
      add(g, cylG(0.4, 0.4, 0.02, 24), c, [0, 0.52, -0.01], [-0.08, 0, 0]);
      add(g, cylG(0.49, 0.72, 0.14, 24, true), c, [0, 0.13, 0], [-0.08, 0, 0]);
      add(g, cylG(0.485, 0.485, 0.06, 24, true), M('#6b5a3a'), [0, 0.22, 0], [-0.08, 0, 0]);
      break;
    }
    case 'bow': {
      const c = M('#ff5c8a', { r: 0.6 });
      const bow = new THREE.Group();
      add(bow, G.sphere, c, [0, 0, 0], [0, 0, 0], 0.07);
      add(bow, G.cone, c, [0.14, 0, 0], [0, 0, Math.PI / 2], [0.12, 0.25, 0.06]);
      add(bow, G.cone, c, [-0.14, 0, 0], [0, 0, -Math.PI / 2], [0.12, 0.25, 0.06]);
      bow.position.set(0.24, 0.42, 0.1);
      bow.rotation.set(0.2, 0.2, -0.5);
      g.add(bow);
      break;
    }
    case 'straw': {
      const c = M('#e8c872', { r: 1 });
      add(g, cylG(0.34, 0.4, 0.26, 24), c, [0, 0.42, 0], [-0.1, 0, 0]);
      add(g, cylG(0.86, 0.86, 0.025, 32), c, [0, 0.3, 0.01], [-0.1, 0, 0]);
      add(g, cylG(0.405, 0.405, 0.07, 24, true), M('#e74c3c'), [0, 0.34, 0], [-0.1, 0, 0]);
      break;
    }
    case 'party': {
      const tex = canvasTex(64, 64, (c, w, h) => {
        for (let i = 0; i < 8; i++) { c.fillStyle = ['#ff5c8a', '#ffd23f', '#3e8ef7', '#2ecc71'][i % 4]; c.fillRect(0, i * 8, w, 8); }
      });
      add(g, G.cone, M('#ffffff', { map: tex }), [0.05, 0.68, 0], [0, 0, -0.15], [0.24, 0.58, 0.24]);
      add(g, G.sphere, M('#ffffff', { r: 1 }), [0.1, 0.98, 0], [0, 0, 0], 0.07);
      break;
    }
    case 'flowers': {
      const cols = ['#ff5c8a', '#ffd23f', '#ffffff', '#b45cff', '#ff8a3d'];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = Math.cos(a) * 0.43, z = Math.sin(a) * 0.43;
        add(g, G.sphereLo, M(cols[i % cols.length]), [x, 0.27, z], [0, 0, 0], [0.08, 0.06, 0.08]);
        add(g, G.sphereLo, M('#ffd23f'), [x * 1.07, 0.29, z * 1.07], [0, 0, 0], 0.03);
        add(g, G.sphereLo, M('#4caf50'), [Math.cos(a + 0.26) * 0.44, 0.25, Math.sin(a + 0.26) * 0.44], [0, 0, 0], [0.06, 0.02, 0.03]);
      }
      break;
    }
    case 'cowboy': {
      const c = M('#8b5a2b', { r: 0.9 });
      add(g, cylG(0.3, 0.38, 0.38, 24), c, [0, 0.48, 0], [-0.08, 0, 0]);
      const pts = [];
      for (let i = 0; i <= 10; i++) { const r = 0.36 + i * 0.055; pts.push(new THREE.Vector2(r, Math.pow(i / 10, 2.5) * 0.18)); }
      add(g, new THREE.LatheGeometry(pts, 12), M('#8b5a2b', { r: 0.9, ds: true }), [0, 0.3, 0], [-0.08, 0, 0], [1, 1, 0.9]);
      add(g, cylG(0.385, 0.385, 0.06, 24, true), M('#3a2414'), [0, 0.35, 0], [-0.08, 0, 0]);
      add(g, G.sphere, M('#ffd23f', { m: 0.7, r: 0.3 }), [0, 0.36, 0.38], [0, 0, 0], 0.04);
      break;
    }
    case 'pirate': {
      const blk = M('#1c1c22', { r: 0.8 });
      add(g, G.hemi, blk, [0, 0.12, 0], [-0.1, 0, 0], [0.47, 0.35, 0.47]);
      add(g, cylG(0.75, 0.75, 0.22, 3), blk, [0, 0.36, 0], [-0.1, Math.PI / 2, 0]);
      add(g, cylG(0.77, 0.77, 0.04, 3, true), M('#ffd23f', { m: 0.6, r: 0.3 }), [0, 0.46, 0], [-0.1, Math.PI / 2, 0]);
      add(g, G.sphere, M('#ffffff'), [0, 0.4, 0.46], [0, 0, 0], [0.08, 0.08, 0.04]);
      add(g, G.box, M('#ffffff'), [0, 0.28, 0.47], [0, 0, 0.6], [0.2, 0.03, 0.02]);
      add(g, G.box, M('#ffffff'), [0, 0.28, 0.47], [0, 0, -0.6], [0.2, 0.03, 0.02]);
      break;
    }
    case 'captain': {
      const w = M('#ffffff', { r: 0.6 });
      add(g, cylG(0.44, 0.42, 0.24, 24), w, [0, 0.38, 0], [-0.1, 0, 0]);
      add(g, cylG(0.53, 0.45, 0.07, 24), w, [0, 0.52, -0.01], [-0.1, 0, 0]);
      add(g, cylG(0.435, 0.435, 0.08, 24, true), M('#1c1c22'), [0, 0.29, 0], [-0.1, 0, 0]);
      add(g, new THREE.CylinderGeometry(0.32, 0.32, 0.03, 10, 1, false, -Math.PI / 2, Math.PI), M('#1c1c22', { r: 0.3 }), [0, 0.24, 0.3], [0.2, 0, 0], [1, 1, 0.7]);
      add(g, G.sphere, M('#ffd23f', { m: 0.8, r: 0.25 }), [0, 0.38, 0.43], [0, 0, 0], [0.07, 0.07, 0.03]);
      break;
    }
    case 'tophat': {
      const blk = M('#1c1c22', { r: 0.5 });
      add(g, cylG(0.32, 0.32, 0.62, 24), blk, [0, 0.62, 0], [-0.08, 0, 0]);
      add(g, cylG(0.56, 0.56, 0.035, 32), blk, [0, 0.33, 0], [-0.08, 0, 0]);
      add(g, cylG(0.325, 0.325, 0.1, 24, true), M('#c0392b'), [0, 0.42, 0], [-0.08, 0, 0]);
      break;
    }
    case 'viking': {
      const metal = M('#9aa5b1', { m: 0.8, r: 0.35 });
      add(g, G.hemi, metal, [0, 0.08, 0], [0, 0, 0], [0.5, 0.48, 0.5]);
      add(g, new THREE.TorusGeometry(0.49, 0.04, 5, 14), M('#c9a227', { m: 0.8, r: 0.3 }), [0, 0.1, 0], [Math.PI / 2, 0, 0]);
      add(g, G.box, M('#c9a227', { m: 0.8, r: 0.3 }), [0, 0.32, 0.36], [0.6, 0, 0], [0.06, 0.42, 0.04]);
      for (const sx of [-1, 1]) {
        const horn = new THREE.Group();
        add(horn, G.cone, M('#f4ead2', { r: 0.6 }), [0, 0.2, 0], [0, 0, 0], [0.08, 0.42, 0.08]);
        horn.position.set(0.44 * sx, 0.25, 0);
        horn.rotation.set(0, 0, -0.9 * sx);
        g.add(horn);
      }
      break;
    }
    case 'bunny': {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Group();
        add(ear, capsule(0.09, 0.45), M('#ffffff', { r: 1 }), [0, 0.3, 0]);
        add(ear, capsule(0.05, 0.35), M('#ffb3c6'), [0, 0.3, 0.05]);
        ear.position.set(0.18 * sx, 0.36, -0.05);
        ear.rotation.set(-0.15, 0, -0.25 * sx);
        g.add(ear);
      }
      add(g, new THREE.TorusGeometry(0.46, 0.03, 5, 14, Math.PI), M('#ffffff'), [0, 0.06, -0.02], [0, 0, 0]);
      break;
    }
    case 'shark': {
      const grey = M('#7f8fa0', { r: 0.8 });
      add(g, G.hemi, grey, [0, 0.06, 0], [-0.15, 0, 0], [0.52, 0.55, 0.56]);
      add(g, G.cone4, grey, [0, 0.62, -0.12], [0, Math.PI / 4, 0], [0.18, 0.4, 0.06]);
      for (const sx of [-1, 1]) {
        add(g, G.sphere, M('#111111'), [0.3 * sx, 0.3, 0.33], [0, 0, 0], 0.05);
      }
      for (let i = 0; i < 9; i++) {
        const a = -0.9 + i * 0.225;
        add(g, G.cone, M('#ffffff'), [Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.52], [Math.PI, 0, 0], [0.04, 0.09, 0.04]);
      }
      break;
    }
    case 'wizard': {
      const tex = canvasTex(128, 128, (c, w, h) => {
        c.fillStyle = '#5b2a9a'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffd23f';
        for (let i = 0; i < 14; i++) { c.font = (10 + Math.random() * 12) + 'px serif'; c.fillText('★', Math.random() * w, Math.random() * h); }
      });
      const hat = new THREE.Group();
      add(hat, G.cone, M('#ffffff', { map: tex }), [0, 0.5, 0], [0, 0, 0], [0.42, 1.0, 0.42]);
      add(hat, cylG(0.72, 0.72, 0.03, 32), M('#5b2a9a'), [0, 0.02, 0]);
      add(hat, cylG(0.43, 0.43, 0.08, 24, true), M('#ffd23f', { m: 0.5, r: 0.4 }), [0, 0.06, 0]);
      hat.position.set(0, 0.3, -0.02);
      hat.rotation.set(-0.15, 0, 0.12);
      g.add(hat);
      break;
    }
    case 'crown': {
      const gold = M('#ffcc33', { m: 0.9, r: 0.22, e: '#ffaa00', ei: 0.15 });
      add(g, cylG(0.36, 0.38, 0.2, 24, true), M('#ffcc33', { m: 0.9, r: 0.22, ds: true, e: '#ffaa00', ei: 0.15 }), [0, 0.42, 0]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        add(g, G.cone, gold, [Math.cos(a) * 0.36, 0.6, Math.sin(a) * 0.36], [0, 0, 0], [0.06, 0.18, 0.06]);
        add(g, G.sphere, gold, [Math.cos(a) * 0.36, 0.7, Math.sin(a) * 0.36], [0, 0, 0], 0.03);
      }
      const gems = ['#e74c3c', '#3e8ef7', '#2ecc71', '#e74c3c'];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 2;
        add(g, G.sphere, M(gems[i], { r: 0.1, m: 0.2, e: gems[i], ei: 0.3 }), [Math.cos(a) * 0.38, 0.42, Math.sin(a) * 0.38], [0, 0, 0], 0.05);
      }
      break;
    }
    case 'halo': {
      const halo = new THREE.Group();
      add(halo, new THREE.TorusGeometry(0.34, 0.045, 7, 20), M('#fff2a8', { e: '#ffd23f', ei: 1.4, r: 0.3 }), [0, 0.78, 0], [Math.PI / 2, 0, 0]);
      g.add(halo);
      g.children[0].castShadow = false;
      return halo;
    }
  }
  return g;
}

// =============================================================
//  RODS
// =============================================================
export function buildRod(def) {
  const group = new THREE.Group();
  const segN = 6, segL = 0.34;
  const glow = def.glow ? { e: def.glow, ei: 0.55 } : {};
  const shaftOpt = def.metal ? { m: 0.85, r: 0.25, ...glow } : def.crystal ? { r: 0.1, m: 0.1, op: 0.85, ...glow } : { r: 0.55, ...glow };
  const shaftM = M(def.shaft, shaftOpt);
  const handleM = M(def.handle, { r: 0.9 });
  const reelM = M(def.reel, { m: 0.6, r: 0.35 });
  add(group, cylG(0.034, 0.042, 0.42, 12), handleM, [0, 0.03, 0]);
  add(group, G.sphere, handleM, [0, -0.19, 0], [0, 0, 0], 0.045);
  // reel
  const reel = new THREE.Group();
  reel.position.set(0, 0.16, 0.07);
  add(reel, cylG(0.07, 0.07, 0.05, 16), reelM, [0, 0, 0], [0, 0, Math.PI / 2]);
  add(reel, G.box, reelM, [0.04, 0, 0.03], [0, 0, 0], [0.015, 0.015, 0.08]);
  add(reel, G.sphere, handleM, [0.05, 0, 0.07], [0, 0, 0], 0.02);
  add(reel, G.box, reelM, [0, 0, -0.05], [0, 0, 0], [0.02, 0.03, 0.06]);
  group.add(reel);
  if (def.accent) add(group, cylG(0.045, 0.045, 0.05, 12), M(def.accent, { m: 0.4, r: 0.4 }), [0, 0.25, 0]);

  // flexible shaft made of chained segments
  const segs = [];
  let parent = group, y0 = 0.25;
  for (let i = 0; i < segN; i++) {
    const seg = new THREE.Group();
    seg.position.y = i === 0 ? y0 : segL;
    const r0 = 0.034 - i * 0.0042, r1 = r0 - 0.0042;
    add(seg, cylG(Math.max(0.007, r1), Math.max(0.009, r0), segL, 10), shaftM, [0, segL / 2, 0]);
    if (def.nodes) add(seg, new THREE.TorusGeometry(r0 + 0.004, 0.006, 4, 8), M(def.nodes), [0, 0.02, 0], [Math.PI / 2, 0, 0]);
    if (i % 2 === 1) add(seg, new THREE.TorusGeometry(0.018, 0.004, 4, 8), M('#cccccc', { m: 0.8, r: 0.3 }), [0, segL * 0.6, 0.025], [0, 0, 0]);
    if (def.id === 'twig' && i === 2) add(seg, G.sphere, M('#5fae4a'), [0.05, 0.15, 0], [0, 0, 0.8], [0.06, 0.02, 0.03]);
    parent.add(seg);
    segs.push(seg);
    parent = seg;
  }
  const tip = new THREE.Object3D();
  tip.position.y = segL;
  parent.add(tip);
  if (def.glow) {
    add(tip, G.sphere, M(def.glow, { e: def.glow, ei: 1.5 }), [0, 0, 0], [0, 0, 0], 0.03);
  }
  if (def.id === 'dragon') {
    for (let i = 0; i < 3; i++) add(segs[i], G.cone, M('#ffb020', { m: 0.6, r: 0.3 }), [0, segL * 0.5, 0.03], [0.6, 0, 0], [0.015, 0.06, 0.015]);
  }
  if (def.cosmic) {
    for (let i = 0; i < 6; i++) add(segs[i], G.sphere, M('#ffffff', { e: '#ff5cf0', ei: 1.4 }), [0, segL * 0.5, 0.02], [0, 0, 0], 0.012);
  }

  group.traverse(o => { if (o.isMesh) o.castShadow = true; });

  return {
    group, tip, segs,
    bend(amount, t) {
      const base = 0.04 + amount * 0.22;
      for (let i = 0; i < segs.length; i++) {
        segs[i].rotation.x = base * (0.4 + i * 0.25) + (amount > 0.05 ? Math.sin(t * 25 + i) * 0.01 * amount : 0);
      }
    },
  };
}

// =============================================================
//  FISH
//  Fish face +X. Base length ~1 unit before species `size` scaling.
// =============================================================
const SHAPES = {
  standard: { s: [0.5, 0.26, 0.17], tail: 'fork', dorsal: 1 },
  slim:     { s: [0.5, 0.17, 0.12], tail: 'fork', dorsal: 0.7 },
  deep:     { s: [0.42, 0.34, 0.13], tail: 'round', dorsal: 1.2 },
  round:    { s: [0.36, 0.33, 0.3], tail: 'round', dorsal: 0.6 },
  spiky:    { s: [0.45, 0.27, 0.16], tail: 'round', dorsal: 0 },
  long:     { s: [0.62, 0.14, 0.12], tail: 'fork', dorsal: 0.7 },
  flat:     { s: [0.44, 0.3, 0.07], tail: 'round', dorsal: 0 },
  sword:    { s: [0.55, 0.21, 0.15], tail: 'crescent', dorsal: 1.4 },
  shark:    { s: [0.62, 0.2, 0.18], tail: 'shark', dorsal: 1.5 },
  hammer:   { s: [0.62, 0.19, 0.17], tail: 'shark', dorsal: 1.5 },
  angler:   { s: [0.38, 0.32, 0.27], tail: 'round', dorsal: 0.5 },
  whale:    { s: [0.7, 0.3, 0.28], tail: 'flukes', dorsal: 0.3 },
};

const _fishTexCache = new Map();
function fishTexture(def, tube = false) {
  const key = def.id + (tube ? ':t' : '');
  if (_fishTexCache.has(key)) return _fishTexCache.get(key);
  const W = 256, H = 128;
  const tex = canvasTex(W, H, (c) => {
    // belly/back gradient
    let grad;
    if (tube) {
      grad = c.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, def.body); grad.addColorStop(0.3, def.body); grad.addColorStop(0.5, def.belly);
      grad.addColorStop(0.7, def.body); grad.addColorStop(1, def.body);
    } else {
      grad = c.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, def.belly); grad.addColorStop(0.2, def.belly); grad.addColorStop(0.36, def.body);
      grad.addColorStop(0.64, def.body); grad.addColorStop(0.8, def.belly); grad.addColorStop(1, def.belly);
    }
    c.fillStyle = grad; c.fillRect(0, 0, W, H);
    // darker back
    if (!tube) {
      const g2 = c.createLinearGradient(0, 0, W, 0);
      g2.addColorStop(0.35, 'rgba(0,0,0,0)'); g2.addColorStop(0.5, 'rgba(0,0,0,0.18)'); g2.addColorStop(0.65, 'rgba(0,0,0,0)');
      c.fillStyle = g2; c.fillRect(0, 0, W, H);
    }
    const pc = def.patternColor || '#000';
    const rnd = mulberry(hashStr(def.id));
    switch (def.pattern) {
      case 'stripes': {
        const n = def.id === 'clownfish' ? 3 : 5;
        for (let i = 0; i < n; i++) {
          const pos = (i + 0.7) / (n + 0.4);
          if (tube) {
            c.fillStyle = pc; c.fillRect(pos * W - 5, 0, 10, H);
          } else {
            const y = H - pos * H; // canvas bottom = head
            if (def.finEdge) { c.fillStyle = def.finEdge; c.fillRect(0, y - 9, W, 18); }
            c.fillStyle = pc; c.fillRect(0, y - 6, W, 12);
          }
        }
        break;
      }
      case 'band':
        c.fillStyle = pc;
        if (tube) c.fillRect(0, H * 0.4, W, H * 0.06);
        else { c.globalAlpha = 0.8; c.fillRect(W * 0.23, 0, W * 0.06, H); c.fillRect(W * 0.71, 0, W * 0.06, H); c.globalAlpha = 1; }
        for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(30,30,20,0.5)'; c.beginPath(); c.arc(W * (0.3 + rnd() * 0.4), rnd() * H, 2, 0, 7); c.fill(); }
        break;
      case 'spots':
        c.fillStyle = pc;
        for (let i = 0; i < 46; i++) {
          c.globalAlpha = 0.85;
          c.beginPath();
          const x = tube ? rnd() * W : W * (0.22 + rnd() * 0.56);
          const y = tube ? (rnd() < 0.5 ? rnd() * H * 0.3 : H - rnd() * H * 0.3) : rnd() * H;
          c.arc(x, y, 2 + rnd() * 4, 0, Math.PI * 2); c.fill();
        }
        c.globalAlpha = 1;
        break;
      case 'koi':
        c.fillStyle = pc;
        for (let i = 0; i < 6; i++) {
          c.beginPath();
          c.ellipse(W * (0.35 + rnd() * 0.3), H * (0.1 + rnd() * 0.8), 14 + rnd() * 24, 10 + rnd() * 18, rnd() * 3, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#222';
        for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(W * (0.4 + rnd() * 0.2), H * rnd(), 5 + rnd() * 5, 0, 7); c.fill(); }
        break;
      case 'flame':
        for (let i = 0; i < 26; i++) {
          c.fillStyle = i % 2 ? pc : '#ffffff';
          c.globalAlpha = 0.6;
          const x = W * (0.25 + rnd() * 0.5), y = H * rnd();
          c.beginPath(); c.ellipse(x, y, 4, 14, 0, 0, 7); c.fill();
        }
        c.globalAlpha = 1;
        break;
    }
    if (def.rainbow) {
      for (let y = 0; y < H; y++) {
        c.fillStyle = `hsla(${(y / H) * 360},90%,65%,0.85)`;
        if (tube) c.fillRect(y * 2, 0, 2, H); else c.fillRect(0, y, W, 1);
      }
    }
    if (def.stars) {
      for (let i = 0; i < 160; i++) {
        c.fillStyle = ['#ffffff', '#9ad0ff', '#ffd6ff'][i % 3];
        c.globalAlpha = 0.5 + rnd() * 0.5;
        c.beginPath(); c.arc(rnd() * W, rnd() * H, rnd() * 1.6 + 0.3, 0, 7); c.fill();
      }
      c.globalAlpha = 0.25;
      for (let i = 0; i < 6; i++) {
        const gx = rnd() * W, gy = rnd() * H;
        const rg = c.createRadialGradient(gx, gy, 0, gx, gy, 30);
        rg.addColorStop(0, '#ff5cf0'); rg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = rg; c.fillRect(0, 0, W, H);
      }
      c.globalAlpha = 1;
    }
    // subtle scales
    if (!def.stars && !def.ghost) {
      c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 1;
      for (let y = 4; y < H; y += 8) for (let x = (y % 16 ? 0 : 4); x < W; x += 8) { c.beginPath(); c.arc(x, y, 4, 0, Math.PI); c.stroke(); }
    }
  });
  _fishTexCache.set(key, tex);
  return tex;
}

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function finShape(type, len, h) {
  const s = new THREE.Shape();
  switch (type) {
    case 'fork':
      s.moveTo(0, 0); s.quadraticCurveTo(-len * 0.5, h * 0.3, -len, h); s.lineTo(-len * 0.7, 0);
      s.lineTo(-len, -h); s.quadraticCurveTo(-len * 0.5, -h * 0.3, 0, 0); break;
    case 'round':
      s.moveTo(0, 0); s.quadraticCurveTo(-len * 0.3, h * 0.9, -len, h * 0.8); s.quadraticCurveTo(-len * 1.2, 0, -len, -h * 0.8);
      s.quadraticCurveTo(-len * 0.3, -h * 0.9, 0, 0); break;
    case 'crescent':
      s.moveTo(0, 0); s.quadraticCurveTo(-len * 0.4, h * 0.2, -len * 0.9, h * 1.3); s.quadraticCurveTo(-len * 0.45, 0, -len * 0.9, -h * 1.3);
      s.quadraticCurveTo(-len * 0.4, -h * 0.2, 0, 0); break;
    case 'shark':
      s.moveTo(0, 0); s.quadraticCurveTo(-len * 0.4, h * 0.3, -len * 0.9, h * 1.4); s.quadraticCurveTo(-len * 0.5, 0, -len * 0.6, -h * 0.8);
      s.quadraticCurveTo(-len * 0.3, -h * 0.2, 0, 0); break;
  }
  return new THREE.ShapeGeometry(s, 8);
}
function triFin(len, h, back = 0.3) {
  const s = new THREE.Shape();
  s.moveTo(len / 2, 0); s.quadraticCurveTo(len * 0.1, h * 0.6, -len * back, h); s.quadraticCurveTo(-len * 0.3, h * 0.3, -len / 2, 0); s.lineTo(len / 2, 0);
  return new THREE.ShapeGeometry(s, 6);
}

export function buildFish(def, { silhouette = false } = {}) {
  const root = new THREE.Group();
  const g = new THREE.Group(); // inner group (animated)
  root.add(g);
  const glowOpt = def.glow ? { e: def.glow, ei: def.stars ? 0.9 : 0.35 } : {};
  const base = { r: def.metallic ? 0.25 : 0.45, m: def.metallic ? 0.85 : 0.05, ...glowOpt };
  if (def.ghost) Object.assign(base, { op: 0.55 });
  const tubeShape = def.shape === 'eel';
  const tex = fishTexture(def, tubeShape);
  const bodyM = silhouette ? SIL : M('#ffffff', { ...base, map: tex, ...(def.stars ? { emap: tex, ei: 0.9 } : {}) });
  const finM = silhouette ? SIL : M(def.rainbow ? '#ffd6ff' : def.fin, { r: 0.5, m: def.metallic ? 0.7 : 0, ds: true, op: def.ghost ? 0.45 : 0.92, ...glowOpt });
  const eyeW = silhouette ? SIL : M('#ffffff', { r: 0.2 });
  const eyeB = silhouette ? SIL : M('#111111', { r: 0.2 });
  const glowM = silhouette ? SIL : M(def.glow || '#ffffff', { e: def.glow || '#ffffff', ei: 2 });

  let tailPivot = new THREE.Group();
  const shape = def.shape;

  if (shape === 'duck') {
    const duckM = silhouette ? SIL : M(def.body, { m: 0.85, r: 0.2, e: '#ffb700', ei: 0.25 });
    add(g, G.sphere, duckM, [0, 0, 0], [0, 0, 0], [0.42, 0.3, 0.32]);
    add(g, G.sphere, duckM, [0.25, 0.32, 0], [0, 0, 0], 0.22);
    add(g, G.sphere, silhouette ? SIL : M('#ff8c00', { r: 0.4 }), [0.48, 0.28, 0], [0, 0, 0], [0.12, 0.05, 0.1]);
    add(g, G.cone, duckM, [-0.4, 0.2, 0], [0, 0, 0.9], [0.1, 0.2, 0.1]);
    for (const sz of [-1, 1]) {
      add(g, G.sphere, eyeB, [0.36, 0.4, 0.13 * sz], [0, 0, 0], 0.035);
      add(g, G.sphere, duckM, [-0.02, 0.08, 0.3 * sz], [0, 0, 0], [0.22, 0.1, 0.05]);
    }
  } else if (shape === 'ray') {
    const ws = new THREE.Shape();
    ws.moveTo(0.42, 0); ws.quadraticCurveTo(0.15, 0.35, -0.05, 0.85); ws.quadraticCurveTo(-0.1, 0.3, -0.35, 0);
    ws.quadraticCurveTo(-0.1, -0.3, -0.05, -0.85); ws.quadraticCurveTo(0.15, -0.35, 0.42, 0);
    const wingGeo = new THREE.ExtrudeGeometry(ws, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1, curveSegments: 6 });
    wingGeo.translate(0, 0, -0.02);
    const wingM = silhouette ? SIL : M(def.body, { r: 0.45, ...glowOpt, ...(def.ghost ? { op: 0.6 } : {}) });
    add(g, wingGeo, wingM, [0, 0, 0], [Math.PI / 2, 0, 0]);
    add(g, G.sphere, silhouette ? SIL : M(def.belly, { r: 0.6, ...(def.ghost ? { op: 0.6 } : {}) }), [0.05, -0.03, 0], [0, 0, 0], [0.32, 0.06, 0.3]);
    add(g, G.cyl, wingM, [-0.75, 0, 0], [0, 0, Math.PI / 2], [0.012, 0.8, 0.012]);
    for (const sz of [-1, 1]) {
      add(g, G.cone, wingM, [0.45, 0.0, 0.12 * sz], [0, 0, -Math.PI / 2], [0.04, 0.14, 0.025]);
      add(g, G.sphere, eyeB, [0.33, 0.05, 0.16 * sz], [0, 0, 0], 0.03);
    }
    root.userData.thumbRot = new THREE.Euler(0.9, 0, 0);
  } else if (tubeShape) {
    // eel / serpent: tapered tube along a wiggly curve
    const pts = [];
    for (let i = 0; i <= 10; i++) { const x = 0.55 - i * 0.135; pts.push(new THREE.Vector3(x, 0, Math.sin(i * 0.9) * 0.07)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubular = 60, radial = 14;
    const geo = new THREE.TubeGeometry(curve, tubular, 0.11, radial, false);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i <= tubular; i++) {
      const u = i / tubular;
      const c = curve.getPointAt(u);
      const taper = u < 0.12 ? 0.55 + (u / 0.12) * 0.45 : 1 - Math.pow((u - 0.12) / 0.88, 1.4) * 0.85;
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j;
        v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(taper);
        v.y *= 1.15;
        pos.setXYZ(idx, c.x + v.x, c.y + v.y, c.z + v.z);
      }
    }
    geo.computeVertexNormals();
    add(g, geo, bodyM);
    add(g, G.sphere, bodyM, [0.56, 0, 0], [0, 0, 0], [0.09, 0.07, 0.065]);
    // fin ridge
    const ridge = new THREE.Shape();
    ridge.moveTo(0.3, 0);
    for (let i = 0; i <= 12; i++) ridge.lineTo(0.3 - i * 0.09, 0.05 + Math.sin(i * 1.3) * 0.015);
    ridge.lineTo(-0.8, 0); ridge.lineTo(0.3, 0);
    add(g, new THREE.ShapeGeometry(ridge), finM, [0, 0.07, 0]);
    for (const sz of [-1, 1]) {
      add(g, G.sphere, eyeW, [0.5, 0.04, 0.065 * sz], [0, 0, 0], 0.03);
      add(g, G.sphere, eyeB, [0.515, 0.045, 0.08 * sz], [0, 0, 0], 0.016);
    }
    if (def.id === 'serpent' || def.id === 'leviathan' || def.id === 'cosmic') {
      for (const sz of [-1, 1]) add(g, G.cone, finM, [0.45, 0.1, 0.05 * sz], [0, 0, 0.9], [0.02, 0.15, 0.02]);
    }
    if (def.glow) {
      for (let i = 1; i < 9; i++) {
        const p = curve.getPointAt(i / 10);
        add(g, G.sphereLo, glowM, [p.x, p.y + 0.02, p.z + 0.06], [0, 0, 0], 0.014);
        add(g, G.sphereLo, glowM, [p.x, p.y + 0.02, p.z - 0.06], [0, 0, 0], 0.014);
      }
    }
  } else {
    const sh = SHAPES[shape] || SHAPES.standard;
    const [sx, sy, sz] = sh.s;
    const bodyGeo = G.sphere.clone();
    bodyGeo.rotateZ(Math.PI / 2);
    const body = add(g, bodyGeo, bodyM, [0, 0, 0], [0, 0, 0], [sx, sy, sz]);
    // pointy snout for some shapes
    if (shape === 'shark' || shape === 'hammer' || shape === 'long' || shape === 'sword') {
      add(g, G.cone, bodyM, [sx * 0.95, -sy * 0.05, 0], [0, 0, -Math.PI / 2], [sy * 0.7, sx * 0.45, sz * 0.75]);
    }
    // tail
    tailPivot.position.set(-sx * 0.92, 0, 0);
    g.add(tailPivot);
    const tl = sx * 0.55, th = sy * 0.9;
    if (sh.tail === 'flukes') {
      const fl = finShape('crescent', tl * 0.9, th * 0.8);
      add(tailPivot, fl, finM, [0, 0, 0], [Math.PI / 2, 0, 0]);
      add(tailPivot, G.cone, bodyM, [0.05, 0, 0], [0, 0, Math.PI / 2], [sy * 0.35, 0.35, sz * 0.35]);
    } else {
      add(tailPivot, finShape(sh.tail, tl, th), finM);
    }
    // dorsal fin
    if (sh.dorsal > 0) {
      const dh = sy * 0.55 * sh.dorsal * (def.tallFins ? 1.9 : 1);
      add(g, triFin(sx * 0.8, dh, shape === 'shark' || shape === 'hammer' ? 0.25 : 0.35), finM, [-sx * 0.05, sy * 0.88, 0]);
      if (def.tallFins) add(g, triFin(sx * 0.6, dh * 0.8, 0.35), finM, [-sx * 0.15, -sy * 0.88, 0], [Math.PI, 0, 0]);
      else add(g, triFin(sx * 0.35, sy * 0.3, 0.3), finM, [-sx * 0.45, -sy * 0.85, 0], [Math.PI, 0, 0]);
    }
    // pectoral fins
    for (const s2 of [-1, 1]) {
      const pf = add(g, triFin(sx * 0.35, sy * 0.45, 0.6), finM, [sx * 0.3, -sy * 0.35, sz * 0.85 * s2], [s2 * -0.5, 0, Math.PI + 0.5]);
      pf.scale.z = 1;
    }
    // eyes
    const ex = sx * 0.62, ey = sy * 0.22;
    const ez = sz * Math.sqrt(Math.max(0.05, 1 - 0.62 * 0.62 - 0.22 * 0.22));
    const er = Math.max(0.035, Math.min(0.08, sy * 0.2));
    if (shape === 'hammer') {
      const hm = add(g, G.sphere, bodyM, [sx * 0.95, 0, 0], [0, 0, 0], [0.12, 0.06, 0.38]);
      hm.scale.set(0.12, 0.06, 0.4);
      for (const s2 of [-1, 1]) {
        add(g, G.sphere, eyeB, [sx * 0.97, 0.02, 0.38 * s2], [0, 0, 0], 0.04);
      }
    } else if (shape === 'flat') {
      add(g, G.sphere, eyeW, [ex, ey + 0.05, sz * 0.9], [0, 0, 0], er);
      add(g, G.sphere, eyeB, [ex + 0.01, ey + 0.05, sz * 0.9 + er * 0.6], [0, 0, 0], er * 0.55);
      add(g, G.sphere, eyeW, [ex - 0.08, ey + 0.13, sz * 0.9], [0, 0, 0], er);
      add(g, G.sphere, eyeB, [ex - 0.07, ey + 0.13, sz * 0.9 + er * 0.6], [0, 0, 0], er * 0.55);
      // frilly fin all around
      const fr = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 4, 16), finM);
      fr.scale.set(sx * 1.05, sy * 1.05, 0.4);
      g.add(fr);
    } else {
      for (const s2 of [-1, 1]) {
        add(g, G.sphere, eyeW, [ex, ey, ez * s2], [0, 0, 0], er);
        add(g, G.sphere, eyeB, [ex + er * 0.25, ey + er * 0.1, (ez + er * 0.6) * s2], [0, 0, 0], er * 0.55);
        add(g, G.sphere, silhouette ? SIL : M('#ffffff', { e: '#ffffff', ei: 0.6 }), [ex + er * 0.4, ey + er * 0.35, (ez + er * 0.95) * s2], [0, 0, 0], er * 0.18);
      }
    }
    // mouth
    if (shape !== 'angler' && shape !== 'whale') {
      add(g, G.sphere, silhouette ? SIL : M(shade(def.body, -0.25)), [sx * 0.98, -sy * 0.15, 0], [0, 0, 0], [0.02, 0.015, sz * 0.35]);
    }
    if (def.whiskers) {
      for (const s2 of [-1, 1]) for (const k of [0, 1]) {
        add(g, G.cyl, finM, [sx * 0.85, -sy * 0.3 - k * 0.05, sz * 0.5 * s2], [0.4 * s2, 0, 0.9 + k * 0.4], [0.007, 0.3, 0.007]);
      }
    }
    if (shape === 'sword') {
      const billM = def.rainbow && !silhouette ? M('#ffffff', { map: rainbowSpiral(), e: '#ffffff', ei: 0.3 }) : bodyM;
      add(g, G.cone, billM, [sx * 1.55, sy * 0.05, 0], [0, 0, -Math.PI / 2], [0.04, sx * 1.1, 0.04]);
    }
    if (shape === 'round') {
      for (let i = 0; i < 40; i++) {
        const th2 = Math.acos(2 * Math.random() - 1), ph = Math.random() * Math.PI * 2;
        const d = new THREE.Vector3(Math.sin(th2) * Math.cos(ph), Math.cos(th2), Math.sin(th2) * Math.sin(ph));
        if (d.x > 0.7) continue;
        const sp = add(g, G.cone, finM, [d.x * sx, d.y * sy, d.z * sz], [0, 0, 0], [0.018, 0.08, 0.018]);
        sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      }
    }
    if (shape === 'spiky') {
      for (let i = 0; i < 9; i++) {
        const x = sx * (0.5 - i * 0.12);
        add(g, G.cone, finM, [x, sy * 0.9, 0], [0, 0, 0.3], [0.015, 0.35, 0.015]);
      }
      for (const s2 of [-1, 1]) for (let i = 0; i < 5; i++) {
        add(g, G.cone, finM, [sx * 0.2 - i * 0.03, -sy * 0.3, sz * s2], [s2 * (1.2 + i * 0.1), 0, Math.PI * 0.75], [0.03, 0.35, 0.01]);
      }
    }
    if (shape === 'angler') {
      // big mouth with teeth + glowing lure
      add(g, G.sphere, silhouette ? SIL : M('#120a10'), [sx * 0.85, -sy * 0.15, 0], [0, 0, 0], [0.06, sy * 0.35, sz * 0.7]);
      for (let i = 0; i < 7; i++) {
        const a = -0.6 + i * 0.2;
        add(g, G.cone, silhouette ? SIL : M('#f4f0e0'), [sx * 0.9, sy * 0.13, Math.sin(a) * sz * 0.6], [Math.PI, 0, 0], [0.015, 0.07, 0.015]);
        add(g, G.cone, silhouette ? SIL : M('#f4f0e0'), [sx * 0.9, -sy * 0.45, Math.sin(a) * sz * 0.6], [0, 0, 0], [0.015, 0.07, 0.015]);
      }
      const stalk = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.3, sy * 0.95, 0), new THREE.Vector3(sx * 0.7, sy * 1.6, 0), new THREE.Vector3(sx * 1.25, sy * 1.3, 0)]);
      add(g, new THREE.TubeGeometry(stalk, 12, 0.012, 6), finM);
      add(g, G.sphere, glowM, [sx * 1.28, sy * 1.2, 0], [0, 0, 0], 0.06);
    }
    if (shape === 'whale') {
      for (let i = 0; i < 5; i++) add(g, G.box, silhouette ? SIL : M(shade(def.belly, -0.08)), [sx * 0.3 - i * 0.05, -sy * 0.9, 0], [0, 0, 0], [0.4, 0.01, 0.02 + i * 0.0]);
      add(g, G.sphere, silhouette ? SIL : M('#20263a'), [sx * 0.85, -sy * 0.2, 0], [0, 0, 0], [0.02, 0.02, sz * 0.75]);
    }
    if (def.glow && !silhouette && (shape === 'standard' || shape === 'sword')) {
      for (let i = 0; i < 6; i++) add(g, G.sphereLo, glowM, [sx * (0.4 - i * 0.15), 0, sz * 0.95], [0, 0, 0], 0.015);
    }
    root.userData.body = body;
  }

  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  root.userData.inner = g;
  root.userData.tail = tailPivot;
  const s = 0.55 + def.size * 0.55;
  g.scale.setScalar(s);
  root.userData.baseScale = s;
  return root;
}

const SIL = new THREE.MeshBasicMaterial({ color: '#0d1b2a', transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });

let _rainbowSpiral = null;
function rainbowSpiral() {
  if (_rainbowSpiral) return _rainbowSpiral;
  _rainbowSpiral = canvasTex(64, 64, (c, w, h) => {
    for (let y = 0; y < h; y++) { c.fillStyle = `hsl(${(y / h) * 720},90%,65%)`; c.fillRect(0, y, w, 1); }
  });
  return _rainbowSpiral;
}

export function animateFish(fish, t, speed = 1) {
  const tail = fish.userData.tail;
  if (tail) tail.rotation.y = Math.sin(t * 10 * speed) * 0.5;
  const inner = fish.userData.inner;
  if (inner) inner.rotation.y = Math.sin(t * 10 * speed + 1) * 0.08;
}

// ============================================================
//  Bobber
// ============================================================
export function buildBobber() {
  const g = new THREE.Group();
  add(g, new THREE.SphereGeometry(0.12, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), M('#e53935', { r: 0.4 }), [0, 0, 0]);
  add(g, new THREE.SphereGeometry(0.12, 10, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M('#ffffff', { r: 0.4 }), [0, 0, 0]);
  add(g, G.cyl, M('#e53935'), [0, 0.15, 0], [0, 0, 0], [0.015, 0.12, 0.015]);
  return g;
}

export { add as addMesh, G as GEO, canvasTex, shade };
