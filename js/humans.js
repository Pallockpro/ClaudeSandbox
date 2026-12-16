// ============================================================
//  Adult character models (rigged, animated GLB files)
//  Loads a model once, measures it (height, head, hand bones),
//  and builds per-character instances that the Character class
//  animates. Falls back to the procedural body when a model is
//  missing or still loading.
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader, MeshoptDecoder, cloneSkinned } from './vendor/three-addons.min.js';
import { OUTFITS } from './data.js';

export const HUMAN_HEIGHT = 2.5;          // world units, top of head
export const MODEL_DIR = 'assets/characters/';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const templates = new Map();   // file -> { promise, info }

// Per-model setup: which material is which garment, what the colour
// pickers are called, and which clip to prefer for idling.
// Roles: skin, hair, brow (darker hair), top, top2 (darker top), bottom, hide.
export const MODEL_CONFIG = {
  man_explorer: {
    materials: { Skin: 'skin', Hair: 'hair', Eyebrows: 'brow', LightGreen: 'top', Green: 'top2', Brown: 'bottom' },
    labels: { top: 'Shirt', bottom: 'Trousers' },
    clips: { idle: 'Idle_Neutral' },
  },
  marina: {   // built from scratch in Blender: tools/blender/build_marina.py
    materials: { Skin: 'skin', Hair: 'hair', Brows: 'brow', Top: 'top', Trim: 'top2', Pants: 'bottom' },
    labels: { top: 'Top', bottom: 'Trousers' },
    clips: { idle: 'Idle' },
  },
  man_casual: {
    materials: { Skin: 'skin', Hair: 'hair', Shirt: 'top', Pants: 'bottom' },
    labels: { top: 'T-shirt', bottom: 'Shorts' },
    clips: {},
  },
};

export function colorLabels(look) {
  const f = modelFileFor(look);
  return (f && MODEL_CONFIG[f]?.labels) || { top: 'Top', bottom: 'Bottom' };
}

// ---------- which file does a look use? ----------
export function modelFileFor(look) {
  const o = OUTFITS.find(x => x.id === look.outfit) || OUTFITS[0];
  const m = o.model;
  if (!m) return null;
  return look.gender === 'girl' ? m.girl : m.boy;
}

export function getTemplate(file) {
  const t = file && templates.get(file);
  return t && t.info ? t.info : null;
}

// 'none' (never asked for), 'loading', 'ready' or 'failed' (no file -> 'failed')
export function templateState(file) {
  if (!file) return 'failed';
  const t = templates.get(file);
  return !t ? 'none' : t.info ? 'ready' : t.failed ? 'failed' : 'loading';
}

export function loadTemplate(file) {
  if (!file) return Promise.resolve(null);
  let t = templates.get(file);
  if (t) return t.promise;
  t = { info: null, promise: null };
  t.promise = loader.loadAsync(MODEL_DIR + file + '.glb')
    .then(gltf => (t.info = analyze(gltf, file)))
    .catch(err => { console.warn('Character model failed to load:', file, err); t.failed = true; return null; });
  templates.set(file, t);
  return t.promise;
}

// every model any outfit uses (there are only a few, so load them all up front)
export function preloadAll() {
  const files = new Set();
  for (const o of OUTFITS) if (o.model) { files.add(o.model.boy); files.add(o.model.girl); }
  return Promise.all([...files].map(loadTemplate));
}

export function preloadLooks(looks) {
  const files = [...new Set(looks.map(modelFileFor).filter(Boolean))];
  return Promise.all(files.map(loadTemplate));
}

// ---------- bone lookup (glTF names are sanitised: "UpperArm.R" -> "UpperArmR") ----------
const BONE_PATTERNS = {
  head: [/^(mixamorig_?)?head$/i],
  neck: [/^(mixamorig_?)?neck$/i],
  hips: [/^(mixamorig_?)?hips$/i, /^pelvis$/i],
  upperArmR: [/^upper_?arm[._]?r$/i, /^(mixamorig_?)?rightarm$/i, /^arm[-_]?right$/i, /^upperarm_r$/i],
  lowerArmR: [/^lower_?arm[._]?r$/i, /^(mixamorig_?)?rightforearm$/i, /^forearm[._]?r$/i],
  handR: [/^(wrist|palm|fist|hand)[._]?r$/i, /^(mixamorig_?)?righthand$/i],
  upperArmL: [/^upper_?arm[._]?l$/i, /^(mixamorig_?)?leftarm$/i, /^arm[-_]?left$/i, /^upperarm_l$/i],
  lowerArmL: [/^lower_?arm[._]?l$/i, /^(mixamorig_?)?leftforearm$/i, /^forearm[._]?l$/i],
  handL: [/^(wrist|palm|fist|hand)[._]?l$/i, /^(mixamorig_?)?lefthand$/i],
};

export function findBones(root) {
  const bones = {};
  const all = [];
  root.traverse(o => { if (o.isBone) all.push(o); });
  for (const [key, pats] of Object.entries(BONE_PATTERNS)) {
    for (const p of pats) {
      const b = all.find(x => p.test(x.name));
      if (b) { bones[key] = b; break; }
    }
  }
  // fall back to the forearm's first child for hands
  if (!bones.handR && bones.lowerArmR) bones.handR = bones.lowerArmR.children.find(c => c.isBone) || bones.lowerArmR;
  if (!bones.handL && bones.lowerArmL) bones.handL = bones.lowerArmL.children.find(c => c.isBone) || bones.lowerArmL;
  return bones;
}

// props baked into some models that a fisher should not carry
const HIDE_MESH = /gun|pistol|sword|rifle|knife|cutlass|weapon|shotgun|revolver|smg|sniper|launcher|cannon|shovel|axe|shield|spear|staff|bow_?$/i;

// ---------- clip lookup ----------
function pickClips(animations, prefer = {}) {
  const clean = a => a.name.split('|').pop().toLowerCase();
  const find = (...tests) => {
    for (const t of tests) {
      const c = animations.find(a => (typeof t === 'string' ? clean(a) === t : t.test(clean(a))));
      if (c) return c;
    }
    return null;
  };
  const pref = Object.fromEntries(Object.entries(prefer).map(([k, v]) => [k, animations.find(a => clean(a) === v.toLowerCase())]));
  return {
    idle: pref.idle || find('idle', 'man_idle', 'idle_neutral', 'man_standing', /^idle/, /idle/),
    walk: find('walk', 'man_walk', /^walk$/, /walk(?!_carry|_gun)/),
    run: find('run', 'man_run', /^run$/),
    victory: find('victory', 'man_clapping', /victory|cheer|clap|yes/),
    defeat: find('defeat', /defeat|^no$|sad/),
    wave: find('wave', /wave/),
    pickup: find('pickup', /pick/),
  };
}

// ---------- measure a freshly loaded model ----------
function analyze(gltf, file) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const bones = findBones(scene);
  const box = new THREE.Box3();
  const headBox = new THREE.Box3();
  const v = new THREE.Vector3();

  // bones that belong to the head (head + its descendants)
  const headSet = new Set();
  if (bones.head) bones.head.traverse(o => headSet.add(o));

  scene.traverse(o => {
    if (!o.isMesh) return;
    if (HIDE_MESH.test(o.name)) { o.visible = false; return; }
    const pos = o.geometry.attributes.position;
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    let rigidHead = false;
    if (!o.isSkinnedMesh) { let p = o.parent; while (p) { if (headSet.has(p)) { rigidHead = true; break; } p = p.parent; } }
    for (let i = 0; i < pos.count; i++) {
      if (o.isSkinnedMesh) o.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(o.matrixWorld);
      box.expandByPoint(v);
      let inHead = rigidHead;
      if (o.isSkinnedMesh && si && headSet.size) {
        let best = 0, bi = 0;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > best) { best = w; bi = si.getComponent(i, k); } }
        inHead = headSet.has(o.skeleton.bones[bi]);
      }
      if (inHead) headBox.expandByPoint(v);
    }
  });

  const height = Math.max(0.01, box.max.y - box.min.y);
  const scale = HUMAN_HEIGHT / height;
  // head centre + radius (model units), used to seat hats on the head
  let headCenter, headRadius;
  if (!headBox.isEmpty()) {
    const hs = headBox.getSize(new THREE.Vector3());
    headRadius = Math.max(hs.x, hs.z) * 0.5;
    headCenter = new THREE.Vector3((headBox.min.x + headBox.max.x) / 2, headBox.max.y - headRadius, (headBox.min.z + headBox.max.z) / 2);
  } else {
    headRadius = height * 0.09;
    headCenter = new THREE.Vector3(0, box.max.y - headRadius, 0);
  }
  return {
    file, scene, animations: gltf.animations, clips: pickClips(gltf.animations, MODEL_CONFIG[file]?.clips),
    scale, offsetY: -box.min.y * scale, height, headCenter, headRadius,
    hasBones: !!(bones.head && bones.upperArmR && bones.lowerArmR),
  };
}

// ---------- materials: tint skin / hair / clothes ----------
const SKIN_RE = /skin|face|body_?skin|hand/i;
const HAIR_RE = /hair|eyebrow|brow|beard|mustache|moustache/i;
const KEEP_RE = /eye|pupil|teeth|tooth|mouth|lip|tongue|white|black|metal|gold|silver|button|lens/i;
const BOTTOM_RE = /pant|trouser|jean|leg|skirt|short|kilt/i;
const TOP_RE = /shirt|top|jacket|coat|hoodie|sweater|dress|main|cloth|suit|robe|kimono|tunic|vest|apron/i;

function roleOf(mat, cfg) {
  return cfg?.materials?.[mat.name] || null;
}

function tint(mat, look, outfit, cfg) {
  const m = mat.clone();
  m.flatShading = true;   // low-poly look
  const n = (mat.name || '').toLowerCase();
  const set = (hex) => { if (m.color && hex) m.color.set(hex); };
  const role = roleOf(mat, cfg);
  const fin = (r) => {
    const f = outfit?.finish?.[r];
    if (!f) return;
    if (f.r !== undefined) m.roughness = f.r;
    if (f.m !== undefined) m.metalness = f.m;
  };
  if (role) {
    if (role === 'top') { set(look.top); fin('top'); }
    else if (role === 'top2') { set(shadeHex(look.top, -0.1)); fin('top'); }
    else if (role === 'bottom') { set(look.bottom); fin('bottom'); }
    else if (role === 'skin') set(look.skin);
    else if (role === 'hair') set(look.hairColor);
    else if (role === 'brow') set(shadeHex(look.hairColor, -0.12));
    if (role !== 'top' && role !== 'top2' && role !== 'bottom') m.roughness = Math.max(m.roughness ?? 0.8, 0.6);
    if (!outfit?.finish && 'metalness' in m) m.metalness = 0;
    return m;
  }
  if (cfg) {  // configured model: leave other materials as authored
    m.roughness = Math.max(m.roughness ?? 0.8, 0.5);
    return m;
  }
  if (SKIN_RE.test(n)) set(look.skin);
  else if (HAIR_RE.test(n)) set(n.includes('brow') ? shadeHex(look.hairColor, -0.08) : look.hairColor);
  else if (KEEP_RE.test(n)) { /* keep authored colour */ }
  else if (outfit?.tint !== false && BOTTOM_RE.test(n)) set(look.bottom);
  else if (outfit?.tint !== false && TOP_RE.test(n)) set(look.top);
  if ('roughness' in m) m.roughness = Math.max(m.roughness ?? 0.8, 0.6);
  if ('metalness' in m && !/metal|gold|silver/i.test(n)) m.metalness = 0;
  return m;
}

function shadeHex(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

// ---------- build an instance for a Character ----------
// Returns { model, mixer, actions, bones, headAnchor, top }
export function buildHuman(info, look, body) {
  const outfit = OUTFITS.find(x => x.id === look.outfit);
  const cfg = MODEL_CONFIG[info.file];
  const hideRe = outfit?.hide?.length ? new RegExp('^(' + outfit.hide.join('|') + ')', 'i') : null;
  const model = cloneSkinned(info.scene);
  model.scale.setScalar(info.scale);
  model.position.y = info.offsetY;
  model.traverse(o => {
    if (hideRe && hideRe.test(o.name)) o.visible = false;
    if (!o.isMesh) return;
    if (HIDE_MESH.test(o.name)) { o.visible = false; return; }
    if (!Array.isArray(o.material) && roleOf(o.material, cfg) === 'hide') { o.visible = false; return; }
    o.castShadow = true;
    o.receiveShadow = false;
    o.frustumCulled = false;      // animated limbs can leave the bind-pose bounds
    o.material = Array.isArray(o.material) ? o.material.map(m => tint(m, look, outfit, cfg)) : tint(o.material, look, outfit, cfg);
  });
  body.add(model);

  const bones = findBones(model);
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const [k, clip] of Object.entries(info.clips)) {
    if (!clip) continue;
    const a = mixer.clipAction(clip);
    if (k === 'victory' || k === 'defeat' || k === 'pickup') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[k] = a;
  }

  // anchor on the head bone: origin at head centre, scaled so the
  // procedural hats (made for a 0.46-radius head) fit, axes upright.
  body.updateMatrixWorld(true);
  const headAnchor = new THREE.Group();
  if (bones.head) {
    const hc = info.headCenter.clone().multiplyScalar(info.scale);
    hc.y += info.offsetY;
    const k = (info.headRadius * info.scale) / 0.46;
    const desired = new THREE.Matrix4().compose(hc, new THREE.Quaternion(), new THREE.Vector3(k, k, k));
    const boneInBody = new THREE.Matrix4().copy(body.matrixWorld).invert().multiply(bones.head.matrixWorld);
    const local = boneInBody.invert().multiply(desired);
    local.decompose(headAnchor.position, headAnchor.quaternion, headAnchor.scale);
    bones.head.add(headAnchor);
  } else {
    headAnchor.position.set(0, HUMAN_HEIGHT - 0.25, 0);
    body.add(headAnchor);
  }
  const top = HUMAN_HEIGHT;
  return { model, mixer, actions, bones, headAnchor, top, info };
}

// ---------- pose helpers ----------
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _cur = new THREE.Vector3(), _want = new THREE.Vector3();
const _e = new THREE.Euler();

// direction of a limb hanging down, rotated like the procedural arm pivots:
// Euler(pitch, 0, roll) in the default XYZ order (character space)
export function limbDir(pitch, roll, out) {
  out.set(0, -1, 0);
  _e.set(pitch, 0, roll, 'XYZ');
  return out.applyEuler(_e);
}

// inverse of limbDir: the pitch/roll that make a hanging limb point along `d` (character space)
export function dirToPitchRoll(d) {
  const roll = Math.asin(Math.max(-1, Math.min(1, d.x)));
  const pitch = Math.atan2(-d.z, -d.y);
  return { pitch, roll };
}

// Turn `bone` (whose child `tip` marks its end) so it points along `dirWorld`, blended by `w`
export function aimBone(bone, tip, dirWorld, w) {
  if (!bone || !tip || w <= 0.001) return;
  bone.getWorldPosition(_a);
  tip.getWorldPosition(_b);
  _cur.subVectors(_b, _a);
  if (_cur.lengthSq() < 1e-8) return;
  _cur.normalize();
  _want.copy(dirWorld).normalize();
  _q.setFromUnitVectors(_cur, _want);
  if (w < 1) _q.slerpQuaternions(_q2.identity(), _q.clone(), w);
  // world-space delta -> bone local:  local' = parent^-1 * delta * parent * local
  bone.parent.getWorldQuaternion(_pq);
  const inv = _pq.clone().invert();
  bone.quaternion.premultiply(_pq).premultiply(_q).premultiply(inv);
  bone.updateMatrixWorld(true);
}
