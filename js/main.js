// ============================================================
//  Lucky Lagoon 3D - entry point: renderer, game loop, glue
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { World } from './world.js';
import { Character } from './models.js';
import { Player, SPAWN } from './player.js';
import { Fishing } from './fishing.js';
import { UI, IS_TOUCH } from './ui.js';
import { sound } from './audio.js';
import { loadStore, getStore, getCharacter, newCharacter, addCharacter, deleteCharacter, setLastCharacter, persist } from './save.js';
import { game, setActiveCharacter } from './game.js';
import { prewarm } from './thumbs.js';
import { preloadAll } from './humans.js';
import { DEFAULT_LOOKS, ROD_BY_ID } from './data.js';

const canvas = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('loadText').textContent = 'Sorry! Your browser does not support WebGL 3D graphics.';
  throw e;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const store = loadStore();
const world = new World(renderer);
const player = new Player(world, canvas);

const ctx = {
  world, player, fishing: null,

  playCharacter(id) {
    const c = getCharacter(id);
    if (!c) return;
    setActiveCharacter(c);
    setLastCharacter(id);
    const ch = player.char;
    ch.setLook(c.look);
    ch.setRod(ROD_BY_ID[c.rod]);
    ch.root.visible = true;
    ch.root.position.copy(SPAWN);
    ch.root.rotation.y = 0;
    ch.setState('idle');
    player.setMode('follow');
    player.yaw = 0; player.pitch = 0.42; player.dist = 10.5;
    document.getElementById('screenSelect').classList.add('hidden');
    ui.hideCreator();
    ui.showHUD(true);
    ui.refreshHUD();
    const isNew = c.stats.caught === 0 && c.stats.casts === 0;
    ui.toast(isNew ? `Welcome, ${escapeHtml(c.name)}! Walk to the end of the dock to start fishing 🎣` : `Welcome back, ${escapeHtml(c.name)}! 🎣`, 'good');
    sound.play('coin');
  },

  createCharacter(name, look) {
    const c = newCharacter(name, look);
    if (!addCharacter(c)) { ui.toast('All character slots are full! Delete one first.', 'bad'); return; }
    ctx.playCharacter(c.id);
    ch().setState('wave');
    setTimeout(() => ch().setState('idle'), 1800);
  },

  deleteCharacter(id) { deleteCharacter(id); },

  backToSelect() {
    if (fishing.state !== 'off') fishing.stop();
    persist();
    game.char = null;
    ui.setPrompt(null);
    ui.showSelect();
  },

  // creator / wardrobe preview
  showPreview(look) {
    const c = ch();
    c.setLook(look);
    c.root.visible = true;
    if (!game.char) { c.root.position.copy(SPAWN); c.setRod(null); }
    c.setState('idle');
    player.setMode('preview');
    player.previewRot = Math.PI + (game.char ? 0 : 0.35);
    ui.setPrompt(null);
  },
  updatePreview(look) { ch().setLook(look); },

  endWardrobe(look, name) {
    const c = game.char;
    if (name !== null) { c.look = { ...look }; c.name = name; persist(); ui.toast('Looking good! ✨', 'good'); }
    else c.look = { ...look };
    ch().setLook(c.look);
    ui.hideCreator();
    ui.showHUD(true);
    player.setMode('follow');
    ch().root.rotation.y = Math.PI * 0.75;
    player.yaw = ch().root.rotation.y;
    ui.refreshHUD();
  },

  interact(it) {
    if (!game.char || ui.isBlocking()) return;
    switch (it.id) {
      case 'shop': ui.openPanel('shop'); break;
      case 'market': ui.openPanel('market'); break;
      case 'index': ui.openPanel('index'); break;
      case 'wardrobe':
        if (fishing.state !== 'off') { if (fishing.canLeave()) fishing.stop(); else return; }
        sound.play('open');
        ui.showCreator('edit');
        break;
      case 'fish': fishing.start(); break;
    }
  },

  onEquipChanged() { ch().setRod(ROD_BY_ID[game.char.rod]); },

  applyGraphics() {
    const st = getStore().settings;
    renderer.shadowMap.enabled = !!st.shadows;
    world.sun.castShadow = !!st.shadows;
    renderer.setPixelRatio(pixelRatio());
    canvas.style.imageRendering = st.pixels ? 'pixelated' : '';
    world.scene.traverse(o => {
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true);
    });
  },
};

const ui = new UI(ctx);
const fishing = new Fishing(world, player, ui);
ctx.fishing = fishing;
const ch = () => player.char;

player.setCharacter(new Character(DEFAULT_LOOKS.boy));
player.char.root.visible = false;
player.onNearby = (it) => { if (fishing.state === 'off' && player.mode === 'follow') ui.setPrompt(it); };
player.onInteract = (it) => ctx.interact(it);
world.onAmbientSplash = (p, v) => {
  if (player.mode === 'menu') return;
  const d = p.distanceTo(world.camera.position);
  if (d < 60) sound.play('jump');
};

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- sizing ----------
// 'Retro pixels' renders at about 340 lines and scales up with hard pixel edges.
function pixelRatio() {
  const st = getStore().settings;
  if (st.pixels) return Math.max(0.2, Math.min(1, 340 / innerHeight));
  return Math.min(devicePixelRatio, st.shadows ? (IS_TOUCH ? 1.6 : 2) : 1);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  if (renderer.getPixelRatio() !== pixelRatio()) renderer.setPixelRatio(pixelRatio());
  renderer.setSize(w, h, false);
  world.camera.aspect = w / h;
  world.camera.fov = w < h ? 65 : 55;
  world.camera.updateProjectionMatrix();
  if (player.mode === 'preview') ui._layoutPreview();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));
ctx.applyGraphics();
resize();

// ---------- audio unlock (needed for iPad / iPhone Safari) ----------
const unlock = () => { sound.init(); ui.applyAudioSettings(); };
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, unlock, { passive: true });

// ---------- saving ----------
setInterval(() => { if (game.char) persist(); }, 10000);
addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
addEventListener('pagehide', () => persist());

// stop iOS from scrolling/zooming the page while playing
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  player.enabled = !ui.isBlocking() && fishing.state === 'off';
  world.update(dt);
  fishing.update(dt);
  player.update(dt);
  ui.tick(dt);
  renderer.render(world.scene, world.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- boot ----------
window.__game = { world, player, fishing, ui, game, ctx, renderer };
(async () => {
  ui.loading(0.1, 'Building the island...');
  await new Promise(r => setTimeout(r, 30));
  ui.loading(0.15, 'Waking up the islanders...');
  await preloadAll();
  ui.loading(0.3, 'Painting the fish...');
  await prewarm((p) => ui.loading(0.3 + p * 0.65, 'Painting the fish...'));
  ui.loading(1, 'Ready!');
  // compile shaders up front so the first frames are smooth
  renderer.compile(world.scene, world.camera);
  await new Promise(r => setTimeout(r, 150));
  ui.hideLoading();
  ui.applyAudioSettings();
  if (store.characters.length) ui.showSelect();
  else ui.showCreator('create');
})().catch(e => { console.error('Boot failed', e); document.getElementById('loadText').textContent = 'Oops: ' + e.message; });
