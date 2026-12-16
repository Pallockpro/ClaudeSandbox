// ============================================================
//  Fishing: cast -> wait (nibbles) -> bite -> clicking minigame -> catch
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { buildBobber, buildFish, animateFish } from './models.js';
import { waveHeight, FISH_SPOT } from './world.js';
import { sound } from './audio.js';
import { RARITIES, ROD_BY_ID, FISH_BY_ID } from './data.js';
import { game, luckBreakdown, rollFish, recordCatch, bucketFull, consumeBait, currentBait } from './game.js';

export class Fishing {
  constructor(world, player, ui) {
    this.world = world; this.player = player; this.ui = ui;
    this.state = 'off';
    this.t = 0;
    this.bobber = buildBobber();
    this.bobber.visible = false;
    world.scene.add(this.bobber);
    const lineGeo = new THREE.BufferGeometry();
    this.linePts = new Float32Array(32 * 3);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePts, 3));
    this.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#f4f4f4', transparent: true, opacity: 0.85 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    world.scene.add(this.line);
    this.landPoint = new THREE.Vector3();
    this.bobPos = new THREE.Vector3();
    this.tip = new THREE.Vector3();
    this.pressed = false;
    this.fishObj = null;
    this._bindInput();
  }

  // ---------- input: mouse / touch / space all map to one "action" button ----------
  _bindInput() {
    const isUI = (el) => el && el.closest && el.closest('.ui-block');
    addEventListener('pointerdown', (e) => {
      if (this.state === 'off' || isUI(e.target)) return;
      if (e.button !== undefined && e.button > 0) return;
      this.press();
    });
    addEventListener('pointerup', () => { if (this.state !== 'off') this.release(); });
    addEventListener('pointercancel', () => { if (this.state !== 'off') this.release(); });
    addEventListener('keydown', (e) => {
      if (this.state === 'off' || e.repeat) return;
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); this.press(); }
      if (e.key === 'Escape' || ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) {
        if (this.canLeave()) this.stop();
      }
    });
    addEventListener('keyup', (e) => {
      if (this.state === 'off') return;
      if (e.code === 'Space' || e.key === 'Enter') this.release();
    });
  }

  canLeave() { return ['ready', 'wait', 'charge'].includes(this.state); }

  start() {
    const ch = this.player.char;
    this.player.setMode('fishing');
    ch.root.position.copy(FISH_SPOT);
    ch.root.rotation.y = 0;
    this._setState('ready');
    this.ui.fishingMode(true);
  }

  stop() {
    this._clearFish();
    this.bobber.visible = false;
    this.line.visible = false;
    this.state = 'off';
    this.player.setBend(0);
    this.player.char.setState('idle');
    this.player.setMode('follow');
    this.player.yaw = 0;
    this.ui.fishingMode(false);
    this.ui.hideMinigame();
    this.ui.setChargeMeter(null);
    this.ui.biteAlert(null);
  }

  _setState(s) {
    this.state = s; this.t = 0;
    const ch = this.player.char;
    const map = { ready: 'fishIdle', charge: 'charge', cast: 'cast', wait: 'wait', bite: 'wait', reel: 'reel', caught: 'celebrate', escaped: 'sad' };
    ch.setState(map[s] || 'fishIdle');
    this.ui.fishingStatus(s);
  }

  press() {
    if (this.state !== 'caught' && this.ui.isBlocking()) return;
    this.pressed = true;
    switch (this.state) {
      case 'ready':
        if (bucketFull()) {
          sound.play('error');
          this.ui.toast('🪣 Your bucket is full! Sell fish at the Fish Market.', 'warn');
          return;
        }
        this.power = 0; this.powerDir = 1;
        this._setState('charge');
        break;
      case 'wait':
        // clicked before the fish actually bit
        sound.play('tooEarly');
        this.ui.bigText('Too early! 🐟💨', '#ffd23f');
        this.world.ripple(this.bobPos, 1);
        this._reelInEmpty();
        break;
      case 'bite':
        this._hook();
        break;
      case 'reel':
        this._tapReel();
        break;
      case 'caught':
        if (this.t > 0.8) this.ui.closeCatch();
        break;
    }
  }

  release() {
    if (!this.pressed) return;
    this.pressed = false;
    if (this.state === 'charge') this._cast();
  }

  _cast() {
    const p = this.power;
    this.perfectCast = p >= 0.8 && p <= 0.95;
    this.ui.setChargeMeter(null);
    const dist = 5 + p * 13;
    const ch = this.player.char;
    const fwd = new THREE.Vector3(Math.sin(ch.root.rotation.y), 0, Math.cos(ch.root.rotation.y));
    this.landPoint.copy(ch.root.position).addScaledVector(fwd, dist);
    this.landPoint.x += (Math.random() - 0.5) * 2;
    consumeBait();
    game.char.stats.casts++;
    if (this.perfectCast) {
      game.char.stats.perfectCasts++;
      sound.play('perfectCast');
      this.ui.bigText('PERFECT CAST! +20% luck', '#7dff9a');
    }
    sound.play('whoosh');
    this._setState('cast');
    this.bobber.visible = true;
    this.line.visible = true;
    ch.rodTipWorld(this.tip);
    this.castFrom = this.tip.clone();
  }

  _reelInEmpty() {
    this.bobber.visible = false;
    this.line.visible = false;
    sound.reelSpin(0.5);
    this._setState('ready');
  }

  _hook() {
    this.ui.biteAlert(null);
    sound.play('hook');
    const night = this.world.isNight();
    const luck = luckBreakdown({ night, perfect: this.perfectCast });
    this.catch = rollFish({ luck: luck.total, night, baitId: this.castBait });
    const rar = RARITIES[this.catch.tier];
    const rod = ROD_BY_ID[game.char.rod];
    const d = rar.difficulty, pw = rod.power;
    this.mg = {
      progress: 30,
      time: 12 + 1.5 * this.catch.tier,
      maxTime: 12 + 1.5 * this.catch.tier,
      needle: 0, needleDir: 1,
      needleSpeed: rar.needle * 0.95,
      zoneC: 0.5, zoneW: Math.min(0.42, rar.zone * (1 + 0.07 * (pw - 1))),
      zonePhase: Math.random() * 6,
      drain: 6 * d,
      gainN: 4 * pw / d,
      gainP: 10 * pw / d,
      struggleT: 1.5 + Math.random() * 1.5,
      combo: 0,
      lastTap: 0,
      tier: this.catch.tier,
    };
    // silhouette of the fish in the water
    const def = FISH_BY_ID[this.catch.id];
    this.fishObj = buildFish(def, { silhouette: true });
    this.fishObj.position.copy(this.bobPos);
    this.world.scene.add(this.fishObj);
    this.world.splash(this.bobPos, 25, 0.8);
    this._setState('reel');
    this.ui.showMinigame(this.mg);
  }

  _tapReel() {
    const mg = this.mg;
    const now = performance.now();
    if (now - mg.lastTap < 60) return; // anti auto-clicker
    mg.lastTap = now;
    const inZone = Math.abs(mg.needle - mg.zoneC) <= mg.zoneW / 2;
    if (inZone) {
      mg.combo++;
      const bonus = 1 + Math.min(0.5, (mg.combo - 1) * 0.1);
      mg.progress += mg.gainP * bonus;
      sound.play('perfect', { pitch: 1 + Math.min(0.5, mg.combo * 0.05) });
      this.ui.minigameHit(true, mg.combo);
    } else {
      mg.combo = 0;
      mg.progress += mg.gainN;
      sound.play('reel');
      this.ui.minigameHit(false, 0);
    }
    if (Math.random() < 0.3) this.world.splash(this.fishObj ? this.fishObj.position : this.bobPos, 5, 0.35);
  }

  _win() {
    const c = this.catch;
    const def = FISH_BY_ID[c.id];
    const result = recordCatch(c);
    this.ui.hideMinigame();
    // swap silhouette for the real colourful fish and fling it to the player
    const from = this.fishObj ? this.fishObj.position.clone() : this.bobPos.clone();
    this._clearFish();
    this.fishObj = buildFish(def);
    this.fishObj.position.copy(from);
    this.world.scene.add(this.fishObj);
    this.flyFrom = from;
    this.world.splash(from, 40, 1.2);
    sound.play('splash', { vol: 1 });
    this.bobber.visible = false;
    this.line.visible = false;
    this._setState('caught');
    this.lastResult = result;
    setTimeout(() => {
      sound.play('catch', { tier: c.tier });
      if (result.isNew) setTimeout(() => sound.play('newFish'), 600);
      if (def.id === 'duck') setTimeout(() => sound.play('squeak'), 300);
    }, 350);
    const rar = RARITIES[c.tier];
    this.world.sparkle(this.player.char.root.position.clone().add(new THREE.Vector3(0, 2.5, 0)), def.rainbow ? 'rainbow' : rar.color, 20 + c.tier * 15, 2, 1.5);
    this.ui.showCatch(c, result, () => {
      this._clearFish();
      if (this.state === 'caught') this._setState('ready');
      if (result.levels.length) this.ui.levelUp(result.levels);
    });
  }

  _lose(reason) {
    this.ui.hideMinigame();
    this._clearFish();
    this.bobber.visible = false;
    this.line.visible = false;
    game.char.stats.escaped++;
    sound.play('escape');
    this.ui.bigText(reason, '#ff8a8a');
    this.world.splash(this.bobPos, 20, 0.8);
    this._setState('escaped');
  }

  _clearFish() {
    if (this.fishObj) {
      this.fishObj.parent?.remove(this.fishObj);
      this.fishObj = null;
    }
  }

  _updateLine(sag) {
    const a = this.tip, b = this.bobPos;
    const n = 32;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const x = a.x + (b.x - a.x) * k;
      const z = a.z + (b.z - a.z) * k;
      let y = a.y + (b.y - a.y) * k;
      y -= Math.sin(k * Math.PI) * sag;
      this.linePts[i * 3] = x; this.linePts[i * 3 + 1] = Math.max(y, waveHeight(x, z, this.world.time) - 0.02 + (k > 0.98 ? 0.05 : 0)); this.linePts[i * 3 + 2] = z;
    }
    this.line.geometry.attributes.position.needsUpdate = true;
  }

  update(dt) {
    if (this.state === 'off') return;
    this.t += dt;
    const ch = this.player.char;
    const wt = this.world.time;
    ch.rodTipWorld(this.tip);
    let bend = 0;

    switch (this.state) {
      case 'charge': {
        this.power += this.powerDir * dt * 1.15;
        if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
        if (this.power <= 0) { this.power = 0; this.powerDir = 1; }
        this.ui.setChargeMeter(this.power);
        break;
      }
      case 'cast': {
        const k = Math.min(1, this.t / 0.85);
        this.bobPos.lerpVectors(this.castFrom, this.landPoint, k);
        this.bobPos.y = THREE.MathUtils.lerp(this.castFrom.y, waveHeight(this.landPoint.x, this.landPoint.z, wt), k) + Math.sin(k * Math.PI) * 3.2;
        this.bobber.position.copy(this.bobPos);
        this._updateLine(0.05);
        if (k >= 1) {
          sound.play('splash', { vol: 0.6 });
          this.world.splash(this.bobPos, 18, 0.6);
          this.castBait = currentBait().id;
          const bait = currentBait();
          this.biteAt = (2.2 + Math.random() * 4.5) / bait.speed;
          this.nibbles = [];
          const nn = Math.floor(Math.random() * 3);
          for (let i = 0; i < nn; i++) this.nibbles.push(0.8 + Math.random() * (this.biteAt - 1.2));
          this.nibbles.sort((a, b) => a - b);
          this._setState('wait');
        }
        break;
      }
      case 'wait': {
        const base = waveHeight(this.landPoint.x, this.landPoint.z, wt);
        let dip = 0;
        if (this.nibbles.length && this.t >= this.nibbles[0]) {
          this.nibbles.shift();
          this._nibbleT = 0.25;
          sound.play('plip');
          this.world.ripple(this.landPoint, 0.5);
        }
        if (this._nibbleT > 0) { this._nibbleT -= dt; dip = Math.sin((this._nibbleT / 0.25) * Math.PI) * 0.12; }
        this.bobPos.set(this.landPoint.x, base - dip + Math.sin(wt * 2) * 0.02, this.landPoint.z);
        this.bobber.position.copy(this.bobPos);
        this.bobber.rotation.z = Math.sin(wt * 1.3) * 0.12;
        this._updateLine(0.6);
        if (this.t >= this.biteAt) {
          sound.play('bite');
          this.world.splash(this.bobPos, 20, 0.7);
          this._setState('bite');
        }
        break;
      }
      case 'bite': {
        const base = waveHeight(this.landPoint.x, this.landPoint.z, wt);
        this.bobPos.set(this.landPoint.x + Math.sin(this.t * 30) * 0.05, base - 0.22, this.landPoint.z);
        this.bobber.position.copy(this.bobPos);
        this._updateLine(0.2);
        bend = 0.4;
        this.ui.biteAlert(this._screen(this.bobPos), Math.max(0, 1.25 - this.t) / 1.25);
        if (Math.random() < dt * 10) this.world.ripple(this.bobPos, 0.4);
        if (this.t > 1.25) {
          this.ui.biteAlert(null);
          sound.play('escape');
          this.ui.bigText('Too slow! It got away 💨', '#ffd23f');
          this._reelInEmpty();
        }
        break;
      }
      case 'reel': {
        const mg = this.mg;
        mg.time -= dt;
        mg.needle += mg.needleDir * mg.needleSpeed * dt;
        if (mg.needle >= 1) { mg.needle = 1; mg.needleDir = -1; }
        if (mg.needle <= 0) { mg.needle = 0; mg.needleDir = 1; }
        // the green zone drifts around for rarer fish
        mg.zonePhase += dt * (0.4 + mg.tier * 0.25);
        const half = mg.zoneW / 2;
        mg.zoneC = THREE.MathUtils.clamp(0.5 + Math.sin(mg.zonePhase) * (0.12 + mg.tier * 0.04), half, 1 - half);
        mg.progress -= mg.drain * dt;
        mg.struggleT -= dt;
        if (mg.struggleT <= 0) {
          mg.struggleT = Math.max(0.9, 2.6 - mg.tier * 0.25) + Math.random() * 1.2;
          mg.progress -= 2.5 + mg.tier * 1.2;
          sound.play('struggle');
          this.ui.minigameStruggle();
          if (this.fishObj) this.world.splash(this.fishObj.position, 16, 0.7);
          this._jump = 0.6;
        }
        mg.progress = Math.min(100, mg.progress);
        this.ui.updateMinigame(mg);
        // fish thrashing in the water, pulled closer as progress rises
        const k = THREE.MathUtils.clamp(mg.progress / 100, 0, 1);
        const target = this.landPoint.clone().lerp(new THREE.Vector3(FISH_SPOT.x, 0, FISH_SPOT.z + 2.5), k * 0.75);
        const wob = new THREE.Vector3(Math.sin(wt * 3.1) * 1.2, 0, Math.sin(wt * 2.3) * 0.6);
        const fp = target.add(wob);
        let jy = 0;
        if (this._jump > 0) { this._jump -= dt; jy = Math.sin((1 - this._jump / 0.6) * Math.PI) * 1.2; }
        fp.y = waveHeight(fp.x, fp.z, wt) - 0.12 + jy;
        if (this.fishObj) {
          const prev = this.fishObj.position.clone();
          this.fishObj.position.lerp(fp, Math.min(1, dt * 6));
          const mv = this.fishObj.position.clone().sub(prev);
          if (mv.lengthSq() > 1e-6) this.fishObj.rotation.y = Math.atan2(-mv.z, mv.x);
          this.fishObj.rotation.z = jy > 0 ? Math.sin(wt * 20) * 0.4 : 0;
          animateFish(this.fishObj, wt, 2.5);
          if (Math.random() < dt * 4) this.world.ripple(this.fishObj.position, 0.6);
          this.bobPos.copy(this.fishObj.position);
        }
        this._updateLine(0.02);
        bend = 0.55 + Math.sin(wt * 9) * 0.15 + (1 - k) * 0.2;
        if (mg.progress >= 100) this._win();
        else if (mg.progress <= 0) this._lose('The line snapped! 💥');
        else if (mg.time <= 0) this._lose('It got away... 🐟💨');
        break;
      }
      case 'caught': {
        const k = Math.min(1, this.t / 0.6);
        const hold = new THREE.Vector3();
        ch.holdSlot.getWorldPosition(hold);
        if (this.fishObj) {
          const p = this.flyFrom.clone().lerp(hold, k);
          p.y += Math.sin(k * Math.PI) * 3;
          this.fishObj.position.copy(p);
          this.fishObj.rotation.set(0, Math.PI / 2 + 0.6, k < 1 ? this.t * 12 : Math.sin(wt * 3) * 0.15);
          if (k >= 1) this.fishObj.rotation.set(0, ch.root.rotation.y + Math.PI * 0.85, Math.sin(wt * 2.5) * 0.15);
          animateFish(this.fishObj, wt, k >= 1 ? 0.6 : 2);
          const sz = this.fishObj.userData.baseScale;
          const def = FISH_BY_ID[this.catch.id];
          const maxLen = 1.4;
          const s = Math.min(1, maxLen / Math.max(0.6, sz * 1.2 * (def.size > 1.5 ? 1.3 : 1)));
          this.fishObj.scale.setScalar(s);
          if (this.catch.shiny && Math.random() < dt * 20) this.world.sparkle(p, '#fff2a8', 2, 0.6, 0.5);
        }
        break;
      }
      case 'escaped': {
        if (this.t > 1.4) this._setState('ready');
        break;
      }
      case 'ready':
        break;
    }
    this.player.setBend(bend);
  }

  _screen(p) {
    const v = p.clone().add(new THREE.Vector3(0, 0.8, 0)).project(this.world.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
}
