// ============================================================
//  Sound: every effect is synthesized live with the Web Audio API
//  (no audio files needed). Includes ambience + a chill music loop.
// ============================================================

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // midi -> Hz

class SoundSystem {
  constructor() {
    this.ctx = null;
    this.vol = { sfx: 0.8, music: 0.35, ambience: 0.6 };
    this.night = false;
    this.musicOn = true;
    this._musicTimer = null;
    this._lastStep = 0;
  }

  // Must be called from a user gesture (browsers block audio until then)
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.comp).connect(ctx.destination);
    this.sfxGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.ambGain = ctx.createGain();
    for (const g of [this.sfxGain, this.musicGain, this.ambGain]) g.connect(this.master);
    this.applyVolumes();

    // shared white-noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // simple echo for music
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = 0.32;
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.28;
    this.delay.connect(this.delayFb).connect(this.delay);
    this.delay.connect(this.musicGain);

    this._startAmbience();
    if (this.musicOn) this.startMusic();
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    this.applyVolumes();
  }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.musicGain.gain.setTargetAtTime(this.musicOn ? this.vol.music * 0.5 : 0, t, 0.2);
    this.ambGain.gain.setTargetAtTime(this.vol.ambience * 0.5, t, 0.2);
  }
  setMusic(on) {
    this.musicOn = on;
    if (!this.ctx) return;
    if (on) this.startMusic(); else this.stopMusic();
    this.applyVolumes();
  }
  setNight(n) { this.night = n; }

  // ---------- primitive voices ----------
  tone({ type = 'sine', freq = 440, freqEnd = null, dur = 0.2, vol = 0.2, attack = 0.005, delay = 0, dest = null, filter = null, vibrato = 0 }) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (vibrato) {
      const lfo = ctx.createOscillator(); const lg = ctx.createGain();
      lfo.frequency.value = 7; lg.gain.value = vibrato;
      lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type || 'lowpass'; f.frequency.value = filter.freq || 2000; f.Q.value = filter.q || 0.7;
      node.connect(f); node = f;
    }
    node.connect(g).connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise({ dur = 0.3, vol = 0.3, type = 'lowpass', freq = 1000, freqEnd = null, q = 1, delay = 0, attack = 0.005, dest = null }) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest || this.sfxGain);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  arp(notes, { step = 0.08, dur = 0.3, type = 'triangle', vol = 0.18, delay = 0 } = {}) {
    notes.forEach((n, i) => this.tone({ type, freq: NOTE(n), dur, vol, delay: delay + i * step }));
  }
  chord(notes, { dur = 0.8, type = 'triangle', vol = 0.1, delay = 0 } = {}) {
    notes.forEach(n => this.tone({ type, freq: NOTE(n), dur, vol, delay, attack: 0.02 }));
  }
  sparkle(count = 6, delay = 0) {
    for (let i = 0; i < count; i++) {
      this.tone({ type: 'sine', freq: 2000 + Math.random() * 2500, dur: 0.15, vol: 0.06, delay: delay + i * 0.05 + Math.random() * 0.03 });
    }
  }

  // ---------- named effects ----------
  play(name, opt = {}) {
    if (!this.ctx) return;
    switch (name) {
      case 'ui': this.tone({ type: 'triangle', freq: 660, freqEnd: 880, dur: 0.07, vol: 0.12 }); break;
      case 'hover': this.tone({ type: 'sine', freq: 1200, dur: 0.03, vol: 0.03 }); break;
      case 'open':
        this.noise({ type: 'bandpass', freq: 700, freqEnd: 2600, dur: 0.18, vol: 0.12, q: 1.2 });
        this.tone({ type: 'triangle', freq: 520, freqEnd: 780, dur: 0.12, vol: 0.08 });
        break;
      case 'close':
        this.noise({ type: 'bandpass', freq: 2200, freqEnd: 600, dur: 0.15, vol: 0.1, q: 1.2 });
        break;
      case 'equip':
        this.tone({ type: 'square', freq: 420, dur: 0.04, vol: 0.06, filter: { freq: 1500 } });
        this.tone({ type: 'square', freq: 640, dur: 0.05, vol: 0.06, delay: 0.06, filter: { freq: 1800 } });
        break;
      case 'coin':
        this.tone({ type: 'square', freq: 1568, dur: 0.08, vol: 0.07, filter: { freq: 4000 } });
        this.tone({ type: 'square', freq: 2093, dur: 0.3, vol: 0.07, delay: 0.07, filter: { freq: 4000 } });
        break;
      case 'sell':
        this.noise({ type: 'highpass', freq: 3000, dur: 0.05, vol: 0.15 });
        this.play('coin');
        this.tone({ type: 'sine', freq: 2637, dur: 0.4, vol: 0.06, delay: 0.16 });
        break;
      case 'buy':
        this.noise({ type: 'bandpass', freq: 600, freqEnd: 3000, dur: 0.25, vol: 0.1 });
        this.arp([72, 76, 79, 84], { step: 0.06, dur: 0.2, vol: 0.12, type: 'square' });
        this.sparkle(4, 0.2);
        break;
      case 'error':
        this.tone({ type: 'sawtooth', freq: 180, freqEnd: 140, dur: 0.22, vol: 0.12, filter: { freq: 900 } });
        break;
      case 'charge':  // power meter tick while holding the cast
        this.tone({ type: 'sine', freq: 300 + (opt.p || 0) * 600, dur: 0.05, vol: 0.04 });
        break;
      case 'whoosh':
        this.noise({ type: 'bandpass', freq: 300, freqEnd: 2800, dur: 0.38, vol: 0.4, q: 1.6, attack: 0.05 });
        this.reelSpin(0.7, 0.15);
        break;
      case 'perfectCast':
        this.tone({ type: 'triangle', freq: 880, freqEnd: 1760, dur: 0.25, vol: 0.14 });
        this.sparkle(5, 0.1);
        break;
      case 'splash': {
        const v = opt.vol ?? 1;
        this.noise({ type: 'lowpass', freq: 3200, freqEnd: 250, dur: 0.55, vol: 0.45 * v, attack: 0.01 });
        this.tone({ type: 'sine', freq: 240, freqEnd: 70, dur: 0.16, vol: 0.28 * v });
        break;
      }
      case 'plip':
        this.tone({ type: 'sine', freq: 1100, freqEnd: 420, dur: 0.08, vol: 0.22 });
        break;
      case 'bite':
        this.tone({ type: 'sine', freq: 480, freqEnd: 110, dur: 0.28, vol: 0.4 });
        this.noise({ type: 'lowpass', freq: 2500, freqEnd: 300, dur: 0.4, vol: 0.35 });
        this.tone({ type: 'square', freq: 1320, dur: 0.08, vol: 0.06, delay: 0.02, filter: { freq: 3000 } });
        this.tone({ type: 'square', freq: 1320, dur: 0.08, vol: 0.06, delay: 0.13, filter: { freq: 3000 } });
        break;
      case 'hook':
        this.tone({ type: 'sawtooth', freq: 220, freqEnd: 1100, dur: 0.14, vol: 0.12, filter: { freq: 2500 } });
        this.noise({ type: 'highpass', freq: 2000, dur: 0.12, vol: 0.15 });
        break;
      case 'reel':
        this.noise({ type: 'highpass', freq: 3500, dur: 0.025, vol: 0.18 });
        this.tone({ type: 'square', freq: 1500 + Math.random() * 400, dur: 0.02, vol: 0.03, filter: { freq: 3500 } });
        break;
      case 'perfect':
        this.tone({ type: 'triangle', freq: 1320 * (opt.pitch || 1), dur: 0.12, vol: 0.14 });
        this.tone({ type: 'triangle', freq: 1980 * (opt.pitch || 1), dur: 0.16, vol: 0.1, delay: 0.03 });
        break;
      case 'struggle':
        this.noise({ type: 'lowpass', freq: 500, dur: 0.25, vol: 0.4 });
        this.tone({ type: 'sine', freq: 110, freqEnd: 60, dur: 0.18, vol: 0.25 });
        break;
      case 'escape':
        [67, 66, 65, 60].forEach((n, i) => this.tone({ type: 'sawtooth', freq: NOTE(n), dur: i === 3 ? 0.5 : 0.2, vol: 0.09, delay: i * 0.2, filter: { freq: 1200 }, vibrato: i === 3 ? 6 : 0 }));
        break;
      case 'tooEarly':
        this.tone({ type: 'sine', freq: 500, freqEnd: 250, dur: 0.2, vol: 0.15 });
        this.noise({ type: 'lowpass', freq: 1500, freqEnd: 300, dur: 0.3, vol: 0.2 });
        break;
      case 'catch': this.catchJingle(opt.tier || 0); break;
      case 'newFish':
        this.sparkle(10, 0.1);
        this.arp([84, 88, 91, 96], { step: 0.07, dur: 0.35, vol: 0.08, type: 'sine', delay: 0.15 });
        break;
      case 'levelUp':
        this.arp([60, 64, 67, 72, 76, 79, 84], { step: 0.07, dur: 0.25, vol: 0.12, type: 'square' });
        this.chord([72, 76, 79, 84], { dur: 1.2, vol: 0.07, delay: 0.5 });
        this.sparkle(10, 0.5);
        break;
      case 'step': {
        if (opt.wood) {
          this.tone({ type: 'sine', freq: 150 + Math.random() * 30, freqEnd: 90, dur: 0.07, vol: 0.12 });
          this.noise({ type: 'bandpass', freq: 900, dur: 0.05, vol: 0.06, q: 2 });
        } else {
          this.noise({ type: 'lowpass', freq: 700 + Math.random() * 300, dur: 0.07, vol: 0.08 });
        }
        break;
      }
      case 'jump':
        this.noise({ type: 'lowpass', freq: 2200, freqEnd: 400, dur: 0.35, vol: 0.12 });
        break;
      case 'squeak':
        this.tone({ type: 'square', freq: 1800, freqEnd: 2600, dur: 0.12, vol: 0.06, filter: { freq: 4000 } });
        this.tone({ type: 'square', freq: 2400, freqEnd: 1900, dur: 0.1, vol: 0.06, delay: 0.13, filter: { freq: 4000 } });
        break;
    }
  }

  reelSpin(dur = 0.6, delay = 0) {
    const n = Math.floor(dur / 0.035);
    for (let i = 0; i < n; i++) {
      this.noise({ type: 'highpass', freq: 4000, dur: 0.02, vol: 0.05 * (1 - i / n), delay: delay + i * 0.035 * (1 + i / n) });
    }
  }

  catchJingle(tier) {
    if (tier <= 1) {
      this.arp([72, 76, 79, 84], { step: 0.08, dur: 0.25, vol: 0.16 });
    } else if (tier <= 3) {
      this.arp([72, 76, 79, 84, 88, 91], { step: 0.07, dur: 0.3, vol: 0.15 });
      this.chord([72, 76, 79, 84], { dur: 1.0, vol: 0.06, delay: 0.42 });
      this.sparkle(8, 0.4);
    } else {
      // big fanfare for legendary / mythic / secret
      const brass = (notes, delay, dur) => notes.forEach(n =>
        this.tone({ type: 'sawtooth', freq: NOTE(n), dur, vol: 0.07, delay, attack: 0.03, filter: { freq: 2200 } }));
      brass([60, 64, 67], 0, 0.25);
      brass([60, 64, 67], 0.27, 0.15);
      brass([65, 69, 72], 0.45, 0.25);
      brass([67, 71, 74], 0.72, 0.25);
      brass([72, 76, 79, 84], 1.0, 1.4);
      this.tone({ type: 'sine', freq: 70, freqEnd: 45, dur: 0.6, vol: 0.4, delay: 1.0 });
      this.noise({ type: 'lowpass', freq: 300, dur: 0.6, vol: 0.3, delay: 1.0 });
      this.sparkle(16, 1.0);
      if (tier >= 6) this.arp([96, 100, 103, 108, 103, 100, 96], { step: 0.06, dur: 0.2, vol: 0.06, type: 'sine', delay: 1.5 });
    }
  }

  footstep(wood) {
    const now = performance.now();
    if (now - this._lastStep < 240) return;
    this._lastStep = now;
    this.play('step', { wood });
  }

  // ---------- ambience: waves + birds (day) / crickets (night) ----------
  _startAmbience() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const g = ctx.createGain(); g.gain.value = 0.25;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.18;
    lfo.connect(lfoG).connect(g.gain);
    src.connect(lp).connect(g).connect(this.ambGain);
    src.start(); lfo.start();
    // gentle high wash
    const src2 = ctx.createBufferSource();
    src2.buffer = this.noiseBuf; src2.loop = true; src2.playbackRate.value = 0.7;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.03;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.07;
    const lfo2G = ctx.createGain(); lfo2G.gain.value = 0.025;
    lfo2.connect(lfo2G).connect(g2.gain);
    src2.connect(bp).connect(g2).connect(this.ambGain);
    src2.start(); lfo2.start();

    const tick = () => {
      if (!this.ctx) return;
      if (this.night) this._crickets(); else this._bird();
      setTimeout(tick, 2500 + Math.random() * 5000);
    };
    setTimeout(tick, 3000);
  }
  _bird() {
    const base = 2200 + Math.random() * 1500;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      this.tone({ type: 'sine', freq: base, freqEnd: base * (1.2 + Math.random() * 0.4), dur: 0.09, vol: 0.035, delay: i * 0.13, dest: this.ambGain });
    }
  }
  _crickets() {
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 4; i++) {
        this.tone({ type: 'sine', freq: 4300 + r * 80, dur: 0.03, vol: 0.02, delay: r * 0.45 + i * 0.05, dest: this.ambGain });
      }
    }
  }

  // ---------- generative chill music ----------
  startMusic() {
    if (!this.ctx || this._musicTimer) return;
    const bpm = 92, eighth = 60 / bpm / 2;
    // C, Am, F, G  (day) / Am, F, C, G (night)
    const progDay = [[48, 52, 55, 60, 64], [45, 52, 57, 60, 64], [41, 53, 57, 60, 65], [43, 55, 59, 62, 67]];
    const progNight = [[45, 52, 57, 60, 64], [41, 53, 57, 60, 65], [48, 52, 55, 60, 64], [43, 55, 59, 62, 67]];
    const penta = [72, 74, 76, 79, 81, 84];
    let step = 0;
    let next = this.ctx.currentTime + 0.1;
    let melody = [];
    const makeMelody = () => {
      melody = [];
      for (let i = 0; i < 32; i++) melody.push(Math.random() < 0.32 ? penta[Math.floor(Math.random() * penta.length)] : 0);
    };
    makeMelody();
    const pluck = (n, t, vol, dur = 0.6, type = 'triangle', toDelay = false) => {
      const ctx = this.ctx;
      const o = ctx.createOscillator(); const g = ctx.createGain(); const f = ctx.createBiquadFilter();
      o.type = type; o.frequency.value = NOTE(n);
      f.type = 'lowpass'; f.frequency.value = 2400;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(this.musicGain);
      if (toDelay) g.connect(this.delay);
      o.start(t); o.stop(t + dur + 0.05);
    };
    const schedule = () => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 0.25) {
        const bar = Math.floor(step / 8) % 4;
        const beat = step % 8;
        const chord = (this.night ? progNight : progDay)[bar];
        if (beat === 0 || beat === 4) pluck(chord[0] - 12, next, 0.16, 0.9, 'sine');
        const pattern = [1, 2, 3, 4, 3, 2, 3, 4];
        if (!this.night || beat % 2 === 0) pluck(chord[pattern[beat]], next, 0.05, 0.5);
        const m = melody[step % 32];
        if (m && (!this.night || Math.random() < 0.5)) pluck(this.night ? m - 12 : m, next, 0.045, 0.7, 'sine', true);
        step++;
        if (step % 64 === 0) makeMelody();
        next += eighth;
      }
    };
    this._musicTimer = setInterval(schedule, 60);
  }
  stopMusic() {
    clearInterval(this._musicTimer);
    this._musicTimer = null;
  }
}

export const sound = new SoundSystem();
