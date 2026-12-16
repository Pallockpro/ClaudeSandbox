// ============================================================
//  Player controller: movement (keyboard / tap-to-walk / joystick),
//  third-person camera (drag to orbit, wheel / pinch to zoom),
//  collisions and interaction prompts. Works with mouse and touch.
// ============================================================
import * as THREE from './vendor/three.module.min.js';
import { FISH_SPOT, WALK_R } from './world.js';
import { sound } from './audio.js';

export const SPAWN = new THREE.Vector3(0, 0.5, 9);

export class Player {
  constructor(world, canvas) {
    this.world = world;
    this.camera = world.camera;
    this.canvas = canvas;
    this.char = null;
    this.mode = 'menu';            // menu | preview | follow | fishing
    this.enabled = false;          // movement input allowed
    this.yaw = 0; this.pitch = 0.42; this.dist = 10.5;
    this.camPos = new THREE.Vector3(0, 12, -20);
    this.camLook = new THREE.Vector3(0, 1, 8);
    this.keys = new Set();
    this.joy = { x: 0, y: 0, active: false };
    this.target = null; this.onArrive = null;
    this.speed = 0;
    this.nearby = null;
    this.onNearby = null;           // callback(interactable|null)
    this.onInteract = null;         // callback(interactable)
    this.previewRot = 0;
    this.previewShift = 0;
    this.raycaster = new THREE.Raycaster();
    this.pointers = new Map();
    this._stepT = 0;
    this._marker = this._makeMarker();
    this._bindInput();
  }

  setCharacter(ch) {
    if (this.char) this.world.scene.remove(this.char.root);
    this.char = ch;
    this.world.scene.add(ch.root);
    ch.root.position.copy(SPAWN);
    ch.root.rotation.y = Math.PI;
  }

  setMode(m) {
    this.mode = m;
    this.target = null;
    if (m !== 'preview') this.camera.clearViewOffset();
    if (m === 'follow' && this.char) {
      this.yaw = this.char.root.rotation.y;
    }
  }

  _makeMarker() {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    this.world.scene.add(m);
    return m;
  }

  // ---------------- input ----------------
  _bindInput() {
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if ((k === 'e' || k === 'enter') && this.mode === 'follow' && this.enabled && this.nearby) this.onInteract?.(this.nearby);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());

    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
      if (this.pointers.size === 2) this._pinchStart = this._pinchDist();
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) p.moved = true;
      if (this.pointers.size === 2) {
        const d = this._pinchDist();
        if (this._pinchStart) { this.dist = THREE.MathUtils.clamp(this.dist * this._pinchStart / d, 5, 22); this._pinchStart = d; }
        return;
      }
      if (!p.moved) return;
      if (this.mode === 'follow') {
        this.yaw -= dx * 0.006;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, 0.12, 1.25);
      } else if (this.mode === 'preview') {
        this.previewRot += dx * 0.012;
      }
    });
    const up = (e) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this._pinchStart = null;
      if (!p) return;
      if (!p.moved && performance.now() - p.t < 450 && this.mode === 'follow' && this.enabled) this._tap(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this._pinchStart = null; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.mode === 'follow') this.dist = THREE.MathUtils.clamp(this.dist * (1 + e.deltaY * 0.001), 5, 22);
    }, { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());

    // on-screen joystick (touch devices)
    const joy = document.getElementById('joystick');
    const knob = document.getElementById('joyKnob');
    if (joy) {
      let id = null, cx = 0, cy = 0;
      const R = 50;
      const move = (x, y) => {
        let dx = x - cx, dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.joy.x = dx / R; this.joy.y = dy / R;
      };
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        id = e.pointerId; joy.setPointerCapture(e.pointerId);
        const r = joy.getBoundingClientRect();
        cx = r.left + r.width / 2; cy = r.top + r.height / 2;
        this.joy.active = true; this.target = null;
        move(e.clientX, e.clientY);
      });
      joy.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e.clientX, e.clientY); });
      const end = (e) => {
        if (e.pointerId !== id) return;
        id = null; this.joy.active = false; this.joy.x = this.joy.y = 0;
        knob.style.transform = 'translate(0,0)';
      };
      joy.addEventListener('pointerup', end);
      joy.addEventListener('pointercancel', end);
    }
  }

  _pinchDist() {
    const [a, b] = [...this.pointers.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }

  _tap(x, y) {
    const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    // 1) buildings / interactables
    for (const it of this.world.interactables) {
      if (!it.object) continue;
      if (this.raycaster.intersectObject(it.object, true).length) {
        this.goTo(it.target, () => this.onInteract?.(it));
        return;
      }
    }
    // 2) ground
    const hits = this.raycaster.intersectObjects(this.world.groundMeshes, false);
    if (hits.length) {
      const p = hits[0].point;
      if (!this.world.isWalkable(p.x, p.z)) {
        const r = Math.hypot(p.x, p.z);
        if (r > WALK_R - 0.3) { p.x *= (WALK_R - 0.4) / r; p.z *= (WALK_R - 0.4) / r; }
      }
      this.goTo(p);
      return;
    }
    // 3) water near the dock -> go fishing
    const wh = this.raycaster.intersectObject(this.world.water, false);
    if (wh.length) {
      const p = wh[0].point;
      if (p.z > 10 && Math.abs(p.x) < 25) {
        const fishIt = this.world.interactables.find(i => i.id === 'fish');
        this.goTo(FISH_SPOT, () => this.onInteract?.(fishIt));
      }
    }
  }

  goTo(p, onArrive = null) {
    this.target = new THREE.Vector3(p.x, 0, p.z);
    this.onArrive = onArrive;
    this._marker.position.set(p.x, this.world.groundHeight(p.x, p.z) + 0.03, p.z);
    this._marker.material.opacity = 0.9;
    this._marker.scale.setScalar(1);
  }

  // ---------------- per-frame ----------------
  update(dt) {
    const ch = this.char;
    if (!ch) return;
    let moving = 0;
    if (this.mode === 'follow' && this.enabled) moving = this._move(dt);
    else this.speed = 0;
    ch.update(dt, this.speed, this._bend || 0);
    this._updateNearby();
    this._updateCamera(dt);
    // marker fade
    const mk = this._marker;
    if (mk.material.opacity > 0) {
      mk.material.opacity = Math.max(0, mk.material.opacity - dt * (this.target ? 0.4 : 2));
      mk.scale.setScalar(1 + Math.sin(performance.now() / 150) * 0.1);
    }
    return moving;
  }

  _move(dt) {
    const ch = this.char, root = ch.root;
    const k = this.keys;
    let ix = 0, iz = 0;
    if (k.has('w') || k.has('arrowup')) iz += 1;
    if (k.has('s') || k.has('arrowdown')) iz -= 1;
    if (k.has('a') || k.has('arrowleft')) ix -= 1;
    if (k.has('d') || k.has('arrowright')) ix += 1;
    if (this.joy.active) { ix += this.joy.x; iz -= this.joy.y; }
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    let dir = new THREE.Vector3();
    let mag = 0;
    if (ix || iz) {
      this.target = null;
      dir.addScaledVector(fwd, iz).addScaledVector(right, ix);
      mag = Math.min(1, dir.length());
      dir.normalize();
    } else if (this.target) {
      dir.set(this.target.x - root.position.x, 0, this.target.z - root.position.z);
      const d = dir.length();
      if (d < 0.25) {
        this.target = null;
        const cb = this.onArrive; this.onArrive = null;
        cb?.();
      } else { dir.normalize(); mag = Math.min(1, d / 0.6); }
    }
    const run = k.has('shift') ? 1.5 : 1;
    const targetSpeed = mag * 5.6 * run;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 10);
    let turn = 0;
    if (mag > 0.01) {
      const want = Math.atan2(dir.x, dir.z);
      let diff = want - root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      turn = diff;
      root.rotation.y += diff * Math.min(1, dt * 12);
      const nx = root.position.x + dir.x * this.speed * dt;
      const nz = root.position.z + dir.z * this.speed * dt;
      const before = root.position.clone();
      this._tryMove(nx, nz);
      if (this.target && before.distanceToSquared(root.position) < 1e-6) {
        // stuck: give up on tap target
        this._stuck = (this._stuck || 0) + dt;
        if (this._stuck > 0.4) { this.target = null; this._stuck = 0; }
      } else this._stuck = 0;
    }
    root.userData.turnRate = turn;
    root.position.y += (this.world.groundHeight(root.position.x, root.position.z) - root.position.y) * Math.min(1, dt * 15);
    if (this.speed > 0.5) {
      this._stepT += dt * this.speed;
      if (this._stepT > 1.6) { this._stepT = 0; sound.footstep(this.world.onDock(root.position.x, root.position.z)); }
    }
    return this.speed;
  }

  _tryMove(nx, nz) {
    const p = this.char.root.position;
    const resolve = (x, z) => {
      for (const c of this.world.colliders) {
        const dx = x - c.x, dz = z - c.z;
        const d = Math.hypot(dx, dz), min = c.r + 0.35;
        if (d < min && d > 1e-4) { x = c.x + dx / d * min; z = c.z + dz / d * min; }
      }
      return [x, z];
    };
    let [x, z] = resolve(nx, nz);
    if (this.world.isWalkable(x, z)) { p.x = x; p.z = z; return; }
    [x, z] = resolve(nx, p.z);
    if (this.world.isWalkable(x, z)) { p.x = x; p.z = z; return; }
    [x, z] = resolve(p.x, nz);
    if (this.world.isWalkable(x, z)) { p.x = x; p.z = z; }
  }

  _updateNearby() {
    let best = null, bd = Infinity;
    if (this.mode === 'follow') {
      const p = this.char.root.position;
      for (const it of this.world.interactables) {
        const d = Math.hypot(p.x - it.pos.x, p.z - it.pos.z);
        if (d < it.radius && d < bd) { best = it; bd = d; }
      }
    }
    if (best !== this.nearby) {
      this.nearby = best;
      this.onNearby?.(best);
    }
  }

  _updateCamera(dt) {
    const cam = this.camera;
    const ch = this.char;
    const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
    let k = 6;
    if (this.mode === 'follow') {
      const p = ch.root.position;
      wantLook.set(p.x, p.y + 1.5, p.z);
      const cp = Math.cos(this.pitch);
      wantPos.set(p.x - Math.sin(this.yaw) * cp * this.dist, p.y + 1.5 + Math.sin(this.pitch) * this.dist, p.z - Math.cos(this.yaw) * cp * this.dist);
      if (wantPos.y < 1.2) wantPos.y = 1.2;
      k = 8;
    } else if (this.mode === 'fishing') {
      const p = ch.root.position;
      wantPos.set(p.x - 1.9, p.y + 2.9, p.z - 4.4);
      wantLook.set(p.x + 0.2, p.y + 0.6, p.z + 9);
      k = 4;
    } else if (this.mode === 'preview') {
      const p = ch.root.position;
      ch.root.rotation.y = this.previewRot;
      wantLook.set(p.x, p.y + 1.25, p.z);
      wantPos.set(p.x + 0.0, p.y + 1.75, p.z - 4.8);
      const w = innerWidth, h = innerHeight;
      const ps = this.previewShift;
      if (ps && (ps.x || ps.y)) cam.setViewOffset(w, h, -ps.x, ps.y, w, h); else cam.clearViewOffset();
      k = 6;
    } else { // menu: slow cinematic orbit
      const t = performance.now() / 1000 * 0.05;
      wantPos.set(Math.sin(t) * 30, 11 + Math.sin(t * 2) * 2, 8 + Math.cos(t) * 30);
      wantLook.set(0, 1.5, 9);
      k = 2;
    }
    this.camPos.lerp(wantPos, Math.min(1, dt * k));
    this.camLook.lerp(wantLook, Math.min(1, dt * k));
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
  }

  snapCamera() {
    this._updateCamera(10);
  }

  setBend(b) { this._bend = b; }
}
