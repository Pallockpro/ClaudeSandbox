// ============================================================
//  UI: character slots, creator/wardrobe, HUD, shop, fish market,
//  bucket, fish index, ranks, settings, fishing overlays.
// ============================================================
import {
  RARITIES, FISH, FISH_BY_ID, RODS, ROD_BY_ID, BAITS, BAIT_BY_ID, BAIT_PACKS, BUCKETS, HATS, HAT_BY_ID, OUTFITS, OUTFIT_BY_ID,
  HAIRS, SKINS, HAIR_COLORS, CLOTH_COLORS, DEFAULT_LOOKS, RANKS, xpToNext, rankForLevel, nextRank, levelLuck,
} from './data.js';
import {
  game, events, luckBreakdown, tierChances, sellFish, toggleLock, buyRod, equipRod, buyBait, equipBait, buyBucket,
  bucketCap, ownsHat, ownsOutfit, buyHat, buyOutfit, discoveredCount, currentBait, save,
} from './game.js';
import { getStore, MAX_SLOTS, persist } from './save.js';
import { fishThumb, rodThumb, hatThumb, characterThumb, headThumb } from './thumbs.js';
import { modelFileFor, templateState, colorLabels } from './humans.js';
import { sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const fmtW = (w) => w >= 1000 ? fmt(w) + ' kg' : w >= 10 ? w.toFixed(1) + ' kg' : w.toFixed(2) + ' kg';
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const IS_TOUCH = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

export class UI {
  constructor(ctx) {
    this.ctx = ctx; // { world, player, main callbacks }
    this.panel = null;
    this.catchOpen = false;
    this._bindHUD();
    this._bindModal();
    for (const t of ['change', 'coins', 'xp', 'bucket', 'index', 'equip']) events.addEventListener(t, () => this.refreshHUD());
    events.addEventListener('baitOut', () => this.toast('You ran out of bait! Switched back to worms 🪱', 'warn'));
    events.addEventListener('xp', (e) => { if (this.panel === 'rank') this.renderPanel(); });
    this._clockT = 0;
    if (IS_TOUCH) document.body.classList.add('touch');
  }

  // ======================= LOADING =======================
  loading(p, text) {
    $('loadFill').style.width = Math.round(p * 100) + '%';
    if (text) $('loadText').textContent = text;
  }
  hideLoading() { $('loading').classList.add('hidden'); }

  // ======================= CHARACTER SELECT =======================
  showSelect() {
    this.showHUD(false);
    $('screenCreate').classList.add('hidden');
    const wrap = $('slots');
    wrap.innerHTML = '';
    const chars = [...getStore().characters].sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
    for (const c of chars) {
      const rank = rankForLevel(c.level);
      const card = el(`<div class="slot">
        <button class="s-del" title="Delete">🗑</button>
        <img alt="">
        <div class="s-name">${c.look.gender === 'girl' ? '👩' : '👨'} ${esc(c.name)}</div>
        <div class="s-meta">${rank.icon} ${rank.name} · Lv ${c.level}<br>🪙 ${fmt(c.coins)} · 📖 ${Object.keys(c.index).length}/${FISH.length}</div>
        <button class="btn primary">▶ Play</button>
      </div>`);
      card.querySelector('img').src = characterThumb(c.look);
      card.querySelector('.btn').onclick = () => { sound.play('ui'); this.ctx.playCharacter(c.id); };
      card.querySelector('img').onclick = () => { sound.play('ui'); this.ctx.playCharacter(c.id); };
      card.querySelector('.s-del').onclick = async (e) => {
        e.stopPropagation();
        sound.play('ui');
        if (await this.confirm(`Delete ${esc(c.name)} forever? All their fish and coins will be lost!`, 'Delete', 'red')) {
          this.ctx.deleteCharacter(c.id);
          this.showSelect();
        }
      };
      wrap.appendChild(card);
    }
    if (chars.length < MAX_SLOTS) {
      const nc = el(`<div class="slot new"><div class="plus">＋</div><div class="s-name">Create New Character</div><div class="s-meta" style="color:#fff">${chars.length}/${MAX_SLOTS} slots used</div></div>`);
      nc.onclick = () => { sound.play('ui'); this.showCreator('create'); };
      wrap.appendChild(nc);
    }
    $('screenSelect').classList.remove('hidden');
    this.ctx.player.setMode('menu');
    if (this.ctx.player.char) this.ctx.player.char.root.visible = false;
  }

  // ======================= CREATOR / WARDROBE =======================
  showCreator(mode) {
    this.creatorMode = mode;
    const p = this.ctx.player;
    $('screenSelect').classList.add('hidden');
    this.showHUD(false);
    if (mode === 'create') {
      const g = Math.random() < 0.5 ? 'boy' : 'girl';
      this.draft = { name: '', look: { ...DEFAULT_LOOKS[g] } };
      $('creatorTitle').textContent = 'Create your character';
      $('btnCreatorOk').textContent = 'Create ▶';
      $('creatorCoins').classList.add('hidden');
      $('btnRandom').classList.remove('hidden');
    } else {
      const c = game.char;
      this.draft = { name: c.name, look: { ...c.look } };
      this.wardrobeBackup = { ...c.look };
      $('creatorTitle').textContent = 'Wardrobe';
      $('btnCreatorOk').textContent = 'Save ✓';
      $('creatorCoins').classList.remove('hidden');
      $('creatorCoins').textContent = '🪙 ' + fmt(c.coins);
      $('btnRandom').classList.add('hidden');
    }
    this.ctx.showPreview(this.draft.look);
    this._layoutPreview();
    this.renderCreator();
    $('screenCreate').classList.remove('hidden');
    $('btnCreatorBack').onclick = () => {
      sound.play('close');
      if (this.creatorMode === 'edit') { this.ctx.endWardrobe(this.wardrobeBackup, null); }
      else this.showSelect();
    };
    $('btnRandom').onclick = () => { sound.play('ui'); this.randomizeDraft(); };
    $('btnCreatorOk').onclick = () => {
      const name = this.draft.name.trim() || (this.draft.look.gender === 'girl' ? 'Marina' : 'Finn');
      sound.play('buy');
      if (this.creatorMode === 'create') this.ctx.createCharacter(name, this.draft.look);
      else this.ctx.endWardrobe(this.draft.look, name);
    };
  }

  _layoutPreview() {
    const p = this.ctx.player;
    const portrait = innerHeight > innerWidth;
    if (portrait) p.previewShift = { x: 0, y: Math.round(innerHeight * 0.26) };
    else p.previewShift = { x: Math.round(Math.min(440, innerWidth * 0.46) / 2 + 6), y: 0 };
  }

  randomizeDraft() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const g = Math.random() < 0.5 ? 'boy' : 'girl';
    const freeHats = HATS.filter(h => h.price === 0).map(h => h.id);
    const freeOutfits = OUTFITS.filter(o => o.price === 0).map(o => o.id);
    this.draft.look = {
      gender: g, skin: pick(SKINS), hair: pick(HAIRS.map(h => h.id)), hairColor: pick(HAIR_COLORS),
      outfit: pick(freeOutfits), top: pick(CLOTH_COLORS), bottom: pick(CLOTH_COLORS), hat: pick(freeHats),
    };
    const names = g === 'girl' ? ['Marina', 'Coral', 'Pearl', 'Luna', 'Skye', 'Ruby', 'Isla', 'Willow'] : ['Finn', 'Kai', 'Jack', 'Leo', 'Milo', 'Ollie', 'Rio', 'Max'];
    if (!this.draft.name) this.draft.name = pick(names);
    this.ctx.updatePreview(this.draft.look);
    this.renderCreator();
  }

  renderCreator() {
    const d = this.draft, L = d.look, body = $('creatorBody');
    const scroll = body.scrollTop;
    const editing = this.creatorMode === 'edit';
    const sw = (arr, key) => arr.map(c => `<button class="swatch ${L[key] === c ? 'on' : ''}" data-k="${key}" data-v="${c}" style="background:${c}"></button>`).join('');
    const lvl = game.char?.level || 1;
    const adult = templateState(modelFileFor(L)) !== 'failed';
    const labels = adult ? colorLabels(L) : { top: 'Top', bottom: L.outfit === 'robe' || L.outfit === 'dress' ? 'Trim' : 'Bottom' };
    const outfitChips = OUTFITS.map(o => {
      const owned = editing ? ownsOutfit(o.id) : o.price === 0;
      return `<button class="chip ${L.outfit === o.id ? 'on' : ''} ${owned ? '' : 'locked'}" data-outfit="${o.id}">${owned ? '' : '🔒 '}${o.name}${owned ? '' : `<span class="price">${o.level && lvl < o.level ? 'Lv ' + o.level : '🪙 ' + fmt(o.price)}</span>`}</button>`;
    }).join('');
    const hatCards = HATS.map(h => {
      const owned = editing ? ownsHat(h.id) : h.price === 0;
      const img = h.id === 'none' ? '<div class="none">🚫</div>' : `<img src="${hatThumb(h.id)}" alt="">`;
      return `<button class="hat-card ${L.hat === h.id ? 'on' : ''} ${owned ? '' : 'locked'}" data-hat="${h.id}">${owned ? '' : '<span class="lock">🔒</span>'}${img}<span>${h.name}</span>${owned ? '' : `<span class="price">${h.level && lvl < h.level ? 'Lv ' + h.level : '🪙 ' + fmt(h.price)}</span>`}</button>`;
    }).join('');
    body.innerHTML = `
      <div class="c-section"><h3>Name</h3><input class="c-name" id="cName" maxlength="16" placeholder="Type a name..." value="${esc(d.name)}"></div>
      <div class="c-section"><h3>Character</h3><div class="gender-row">
        <button class="gender-btn ${L.gender === 'boy' ? 'on' : ''}" data-gender="boy"><span class="gi">👨</span>Man</button>
        <button class="gender-btn girl ${L.gender === 'girl' ? 'on' : ''}" data-gender="girl"><span class="gi">👩</span>Woman</button>
      </div></div>
      <div class="c-section"><h3>Skin</h3><div class="swatches">${sw(SKINS, 'skin')}</div></div>
      <div class="c-section"><h3>Hair</h3>${adult ? '' : `<div class="chips">${HAIRS.map(h => `<button class="chip ${L.hair === h.id ? 'on' : ''}" data-hair="${h.id}">${h.name}</button>`).join('')}</div>`}
        <div class="swatches" style="${adult ? '' : 'margin-top:10px'}">${sw(HAIR_COLORS, 'hairColor')}</div></div>
      <div class="c-section"><h3>Hat</h3><div class="hat-grid">${hatCards}</div></div>
      <div class="c-section"><h3>Clothes</h3><div class="chips">${outfitChips}</div></div>
      <div class="c-section"><h3>${labels.top} colour</h3><div class="swatches">${sw(CLOTH_COLORS, 'top')}</div></div>
      <div class="c-section"><h3>${labels.bottom} colour</h3><div class="swatches">${sw(CLOTH_COLORS, 'bottom')}</div></div>
    `;
    body.scrollTop = scroll;
    const upd = () => { this.ctx.updatePreview(L); this.renderCreator(); };
    $('cName').oninput = (e) => { d.name = e.target.value; };
    body.querySelectorAll('[data-gender]').forEach(b => b.onclick = () => {
      sound.play('ui');
      const g = b.dataset.gender;
      if (editing) L.gender = g;
      else d.look = { ...DEFAULT_LOOKS[g], skin: L.skin };
      this.ctx.updatePreview(d.look); this.renderCreator();
    });
    body.querySelectorAll('.swatch').forEach(b => b.onclick = () => { sound.play('equip'); L[b.dataset.k] = b.dataset.v; upd(); });
    body.querySelectorAll('[data-hair]').forEach(b => b.onclick = () => { sound.play('equip'); L.hair = b.dataset.hair; upd(); });
    body.querySelectorAll('[data-outfit]').forEach(b => b.onclick = () => this._pickCosmetic('outfit', b.dataset.outfit));
    body.querySelectorAll('[data-hat]').forEach(b => b.onclick = () => this._pickCosmetic('hat', b.dataset.hat));
  }

  async _pickCosmetic(kind, id) {
    const L = this.draft.look;
    const editing = this.creatorMode === 'edit';
    const def = kind === 'hat' ? HAT_BY_ID[id] : OUTFIT_BY_ID[id];
    const owned = editing ? (kind === 'hat' ? ownsHat(id) : ownsOutfit(id)) : def.price === 0;
    if (!owned) {
      if (!editing) { sound.play('error'); this.toast(`🔒 Earn coins and unlock the ${def.name} in the Wardrobe!`, 'warn'); return; }
      if (def.level && game.char.level < def.level) { sound.play('error'); this.toast(`🔒 Reach level ${def.level} to unlock the ${def.name}`, 'warn'); return; }
      // try it on, then offer to buy
      const before = { ...L };
      const undo = () => { Object.assign(L, before); this.ctx.updatePreview(L); this.renderCreator(); };
      this._wear(L, kind, id); this.ctx.updatePreview(L);
      const yes = await this.confirm(`Buy the ${def.name} for 🪙 ${fmt(def.price)}?`, 'Buy', 'gold');
      if (!yes) { undo(); return; }
      const r = kind === 'hat' ? buyHat(id) : buyOutfit(id);
      if (!r.ok) { sound.play('error'); this.toast(r.msg, 'bad'); undo(); return; }
      sound.play('buy');
      this.toast(`Unlocked the ${def.name}! ✨`, 'good');
      $('creatorCoins').textContent = '🪙 ' + fmt(game.char.coins);
    } else sound.play('equip');
    this._wear(L, kind, id);
    this.ctx.updatePreview(L);
    this.renderCreator();
  }

  // put on a hat or outfit; a new outfit starts with its own colours
  _wear(L, kind, id) {
    if (kind === 'outfit' && L.outfit !== id) {
      const pal = OUTFIT_BY_ID[id]?.palette;
      if (pal) { L.top = pal[0]; L.bottom = pal[1]; }
    }
    L[kind] = id;
  }

  hideCreator() { $('screenCreate').classList.add('hidden'); }

  // ======================= HUD =======================
  showHUD(on) {
    $('hud').classList.toggle('hidden', !on);
    if (on) {
      $('joystick').classList.toggle('hidden', !IS_TOUCH);
      this.refreshHUD();
      const hint = $('controlsHint');
      hint.innerHTML = IS_TOUCH
        ? '👆 Tap the ground to walk · 🕹️ joystick to move · drag to look around · pinch to zoom'
        : '🖱️ Click to walk · <b>WASD</b> to move · drag to look · scroll to zoom · <b>E</b> to interact';
      hint.style.opacity = 1;
      clearTimeout(this._hintT);
      this._hintT = setTimeout(() => hint.style.opacity = 0, 14000);
    }
  }

  refreshHUD() {
    const c = game.char;
    if (!c) return;
    const rank = rankForLevel(c.level);
    $('hudName').textContent = c.name;
    $('hudRank').textContent = rank.icon + ' ' + rank.name;
    $('hudRank').style.background = rank.color === '#ffffff' ? 'linear-gradient(90deg,#ff5c8a,#b45cff,#3ea8ff)' : '#18324a';
    $('hudLevel').textContent = 'Lv ' + c.level;
    const need = xpToNext(c.level);
    $('hudXpFill').style.width = Math.min(100, (c.xp / need) * 100) + '%';
    $('hudXpText').textContent = `${fmt(c.xp)} / ${fmt(need)} XP`;
    $('hudCoins').textContent = '🪙 ' + fmt(c.coins);
    const night = this.ctx.world.isNight();
    $('hudLuck').textContent = '🍀 x' + luckBreakdown({ night }).total.toFixed(2);
    const cap = bucketCap();
    const bb = $('bucketBadge');
    bb.textContent = `${c.bucket.length}/${cap}`;
    bb.classList.toggle('full', c.bucket.length >= cap);
    $('indexBadge').textContent = `${discoveredCount()}/${FISH.length}`;
    const rod = ROD_BY_ID[c.rod];
    $('eqRod').innerHTML = `<img src="${rodThumb(rod)}" alt=""><span>${rod.name}<small>🍀 x${rod.luck} · 💪 x${rod.power}</small></span>`;
    const bait = currentBait();
    $('eqBait').innerHTML = `<span style="font-size:24px">${bait.icon}</span><span>${bait.name}<small>${bait.id === 'worm' ? 'Unlimited' : 'x' + (c.baits[bait.id] || 0) + ' left'} · 🍀 x${bait.luck}</small></span>`;
    const lk = JSON.stringify(c.look);
    if (this._headKey !== lk) { this._headKey = lk; $('hudHead').src = headThumb(c.look); }
    if (this.panel && ['shop', 'gear'].includes(this.panel)) $('panelCoins').textContent = '🪙 ' + fmt(c.coins);
    else if (this.panel) $('panelCoins').textContent = '🪙 ' + fmt(c.coins);
  }

  tick(dt) {
    this._clockT -= dt;
    if (this._clockT > 0 || !game.char) return;
    this._clockT = 0.5;
    const w = this.ctx.world;
    const h = w.hours();
    const icon = w.isNight(h) ? '🌙' : (h < 7.5 || h > 18) ? '🌅' : '☀️';
    $('hudClock').textContent = `${icon} ${w.timeLabel(h)}`;
    const night = w.isNight(h);
    if (night !== this._lastNight) {
      if (this._lastNight !== undefined) this.toast(night ? '🌙 Night has fallen... night-only fish are biting!' : '☀️ Good morning! Day fish are back.', 'good');
      this._lastNight = night;
      sound.setNight(night);
      this.refreshHUD();
    }
  }

  setPrompt(it) {
    const p = $('prompt');
    if (!it) { p.classList.add('hidden'); return; }
    const labels = { shop: 'Open Tackle Shop', market: 'Sell at Fish Market', wardrobe: 'Open Wardrobe', index: 'Read Fish Index', fish: 'Start Fishing' };
    $('promptBtn').innerHTML = `${it.icon} ${labels[it.id] || it.label}${IS_TOUCH ? '' : '<kbd>E</kbd>'}`;
    $('promptBtn').onclick = () => this.ctx.interact(it);
    p.classList.remove('hidden');
  }

  _bindHUD() {
    $('btnBucket').onclick = () => this.openPanel('bucket');
    $('btnIndex').onclick = () => this.openPanel('index');
    $('btnRank').onclick = () => this.openPanel('rank');
    $('btnWardrobe').onclick = () => this.ctx.interact({ id: 'wardrobe' });
    $('btnMenu').onclick = () => this.openPanel('menu');
    $('hudLuck').onclick = () => this.openPanel('index', { tab: 'odds' });
    $('eqRod').onclick = () => this.openPanel('gear', { tab: 'rods' });
    $('eqBait').onclick = () => this.openPanel('gear', { tab: 'bait' });
    $('btnSound').onclick = () => {
      const st = getStore().settings;
      st.muted = !st.muted;
      this.applyAudioSettings(); persist();
    };
    $('btnMusic').onclick = () => {
      const st = getStore().settings;
      st.musicOff = !st.musicOff;
      this.applyAudioSettings(); persist();
      sound.play('ui');
    };
    $('btnLeave').onclick = () => { sound.play('ui'); if (this.ctx.fishing.canLeave()) this.ctx.fishing.stop(); };
  }

  applyAudioSettings() {
    const st = getStore().settings;
    const m = st.muted ? 0 : 1;
    sound.setVolumes({ sfx: st.sfx * m, music: st.music * m, ambience: st.ambience * m });
    sound.setMusic(!st.musicOff);
    $('btnSound').textContent = st.muted ? '🔇' : '🔊';
    $('btnMusic').style.opacity = st.musicOff ? 0.45 : 1;
  }

  // ======================= MODAL PANELS =======================
  _bindModal() {
    $('panelClose').onclick = () => this.closePanel();
    $('modal').addEventListener('pointerdown', (e) => { if (e.target.id === 'modal') this.closePanel(); });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('confirm').classList.contains('hidden')) return;
      if (this.panel) this.closePanel();
    });
  }

  openPanel(kind, opts = {}) {
    if (!game.char) return;
    if (this.panel !== kind) sound.play('open');
    this.panel = kind;
    this.tab = opts.tab || null;
    this.indexDetail = null;
    $('modal').classList.remove('hidden');
    this.renderPanel();
  }

  closePanel() {
    if (!this.panel) return;
    sound.play('close');
    this.panel = null;
    $('modal').classList.add('hidden');
    save();
  }

  isBlocking() {
    return !!this.panel || this.catchOpen || !$('levelUp').classList.contains('hidden') || !$('confirm').classList.contains('hidden') || !$('screenCreate').classList.contains('hidden');
  }

  _tabs(list) {
    const tabs = $('panelTabs');
    if (!this.tab || !list.find(t => t[0] === this.tab)) this.tab = list[0][0];
    tabs.innerHTML = list.map(([id, label]) => `<button class="tab ${this.tab === id ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('');
    tabs.querySelectorAll('.tab').forEach(b => b.onclick = () => { sound.play('ui'); this.tab = b.dataset.tab; this.indexDetail = null; this.renderPanel(); $('panelBody').scrollTop = 0; });
  }

  renderPanel() {
    const c = game.char;
    const body = $('panelBody'), foot = $('panelFoot');
    const scroll = body.scrollTop;
    $('panelTabs').innerHTML = '';
    foot.innerHTML = '';
    $('panelCoins').textContent = '🪙 ' + fmt(c.coins);
    switch (this.panel) {
      case 'shop': this._shop(body, foot); break;
      case 'gear': this._gear(body); break;
      case 'market': this._market(body, foot, true); break;
      case 'bucket': this._market(body, foot, false); break;
      case 'index': this._index(body); break;
      case 'rank': this._rank(body); break;
      case 'menu': this._menu(body); break;
    }
    body.scrollTop = scroll;
  }

  // ---------- SHOP ----------
  _shop(body, foot) {
    $('panelTitle').textContent = '🛒 Tackle Shop';
    this._tabs([['rods', '🎣 Rods'], ['bait', '🪱 Bait'], ['upgrades', '🪣 Bucket']]);
    const c = game.char;
    if (this.tab === 'rods') {
      body.innerHTML = `<p style="margin:0 0 10px;opacity:.8">Better rods have more <b>🍀 luck</b> (rarer fish) and more <b>💪 power</b> (easier reeling).</p><div class="grid">${RODS.map(r => {
        const owned = c.rodsOwned.includes(r.id), eq = c.rod === r.id;
        const can = c.coins >= r.price;
        return `<div class="card ${owned ? 'owned' : ''} ${eq ? 'equipped' : ''}">
          ${eq ? '<span class="tag-eq">EQUIPPED</span>' : ''}
          <img class="thumb" src="${rodThumb(r)}" alt="">
          <h4>${r.name}</h4><p>${r.desc}</p>
          <div class="stats"><span class="stat luck">🍀 x${r.luck}</span><span class="stat power">💪 x${r.power}</span></div>
          ${owned ? (eq ? '<button class="btn small" disabled>Equipped ✓</button>' : `<button class="btn small blue" data-eq="${r.id}">Equip</button>`)
                  : `<button class="btn small ${can ? 'gold' : ''}" data-buy="${r.id}" ${can ? '' : 'disabled'}>🪙 ${fmt(r.price)}</button>`}
        </div>`;
      }).join('')}</div>`;
      body.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
        const r = buyRod(b.dataset.buy);
        if (r.ok) { sound.play('buy'); this.toast(`🎣 You got the ${ROD_BY_ID[b.dataset.buy].name}!`, 'good'); this.ctx.onEquipChanged(); }
        else { sound.play('error'); this.toast(r.msg, 'bad'); }
        this.renderPanel();
      });
      body.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { equipRod(b.dataset.eq); sound.play('equip'); this.ctx.onEquipChanged(); this.renderPanel(); });
    } else if (this.tab === 'bait') {
      body.innerHTML = `<p style="margin:0 0 10px;opacity:.8">Bait is used up one per cast. Better bait = more <b>🍀 luck</b> and <b>⚡ faster bites</b>.</p><div class="list">${BAITS.map(b => {
        const have = b.id === 'worm' ? '∞' : (c.baits[b.id] || 0);
        const eq = c.bait === b.id;
        const buys = b.price === 0 ? '' : BAIT_PACKS.map(n => `<button class="btn small ${c.coins >= b.price * n ? 'gold' : ''}" data-bait="${b.id}" data-n="${n}" ${c.coins >= b.price * n ? '' : 'disabled'}>x${n} · 🪙${fmt(b.price * n)}</button>`).join('');
        const canEq = b.id === 'worm' || (c.baits[b.id] || 0) > 0;
        return `<div class="row ${eq ? 'locked-row' : ''}">
          <div class="bait-icon">${b.icon}</div>
          <div class="grow"><div class="r-name">${b.name} ${eq ? '<span class="tag-eq" style="position:static">IN USE</span>' : ''}</div>
            <div class="r-sub">${b.desc}</div>
            <div class="stats" style="margin-top:4px"><span class="stat luck">🍀 x${b.luck}${b.night ? ' (x' + (b.luck * b.night).toFixed(2) + ' at night)' : ''}</span><span class="stat">⚡ x${b.speed} bite speed</span><span class="stat">🎒 Have: ${have}</span></div></div>
          <div class="r-actions">${buys}${!eq && canEq ? `<button class="btn small blue" data-use="${b.id}">Use</button>` : ''}</div>
        </div>`;
      }).join('')}</div>`;
      body.querySelectorAll('[data-bait]').forEach(b => b.onclick = () => {
        const r = buyBait(b.dataset.bait, +b.dataset.n);
        if (r.ok) { sound.play('buy'); this.toast(`Bought ${b.dataset.n} ${BAIT_BY_ID[b.dataset.bait].name}!`, 'good'); }
        else { sound.play('error'); this.toast(r.msg, 'bad'); }
        this.renderPanel();
      });
      body.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { equipBait(b.dataset.use); sound.play('equip'); this.renderPanel(); });
    } else {
      const lv = c.bucketLevel, next = BUCKETS[lv + 1];
      body.innerHTML = `<div class="card" style="max-width:480px;margin:auto;text-align:center;align-items:center">
        <div style="font-size:80px">🪣</div>
        <h4>Fish Bucket — Level ${lv + 1}</h4>
        <p style="font-size:16px">Holds <b>${BUCKETS[lv].cap}</b> fish before you have to sell them.</p>
        ${next ? `<p style="font-size:16px">Next upgrade: <b>${next.cap}</b> fish</p>
          <button class="btn ${c.coins >= next.price ? 'gold' : ''}" id="bUp" ${c.coins >= next.price ? '' : 'disabled'}>Upgrade · 🪙 ${fmt(next.price)}</button>` : '<p><b>Max level!</b> 🏆</p>'}
      </div>`;
      if (next) $('bUp').onclick = () => {
        const r = buyBucket();
        if (r.ok) { sound.play('buy'); this.toast(`🪣 Bucket upgraded! Now holds ${bucketCap()} fish`, 'good'); }
        else { sound.play('error'); this.toast(r.msg, 'bad'); }
        this.renderPanel();
      };
    }
  }

  // ---------- GEAR (equip owned stuff anywhere) ----------
  _gear(body) {
    $('panelTitle').textContent = '🎒 My Gear';
    this._tabs([['rods', '🎣 Rods'], ['bait', '🪱 Bait']]);
    const c = game.char;
    if (this.tab === 'rods') {
      body.innerHTML = `<div class="grid">${c.rodsOwned.map(id => ROD_BY_ID[id]).map(r => `<div class="card owned ${c.rod === r.id ? 'equipped' : ''}">
        ${c.rod === r.id ? '<span class="tag-eq">EQUIPPED</span>' : ''}
        <img class="thumb" src="${rodThumb(r)}" alt=""><h4>${r.name}</h4>
        <div class="stats"><span class="stat luck">🍀 x${r.luck}</span><span class="stat power">💪 x${r.power}</span></div>
        ${c.rod === r.id ? '<button class="btn small" disabled>Equipped ✓</button>' : `<button class="btn small blue" data-eq="${r.id}">Equip</button>`}
      </div>`).join('')}</div><p style="text-align:center;opacity:.75;margin-top:14px">Buy more rods at the 🛒 Tackle Shop!</p>`;
      body.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { equipRod(b.dataset.eq); sound.play('equip'); this.ctx.onEquipChanged(); this.renderPanel(); });
    } else {
      const owned = BAITS.filter(b => b.id === 'worm' || (c.baits[b.id] || 0) > 0);
      body.innerHTML = `<div class="list">${owned.map(b => `<div class="row ${c.bait === b.id ? 'locked-row' : ''}">
        <div class="bait-icon">${b.icon}</div>
        <div class="grow"><div class="r-name">${b.name}</div><div class="r-sub">🍀 x${b.luck} · ⚡ x${b.speed} · Have: ${b.id === 'worm' ? '∞' : c.baits[b.id]}</div></div>
        <div class="r-actions">${c.bait === b.id ? '<button class="btn small" disabled>In use ✓</button>' : `<button class="btn small blue" data-use="${b.id}">Use</button>`}</div>
      </div>`).join('')}</div><p style="text-align:center;opacity:.75;margin-top:14px">Buy better bait at the 🛒 Tackle Shop!</p>`;
      body.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { equipBait(b.dataset.use); sound.play('equip'); this.renderPanel(); });
    }
  }

  // ---------- FISH MARKET / BUCKET ----------
  _market(body, foot, canSell) {
    const c = game.char;
    $('panelTitle').textContent = canSell ? '💰 Fish Market' : '🪣 My Bucket';
    const fish = [...c.bucket].sort((a, b) => b.value - a.value);
    if (!fish.length) {
      body.innerHTML = `<div class="empty"><span class="big">🪣</span>Your bucket is empty.<br>Go catch some fish on the dock! 🎣</div>`;
      return;
    }
    const sellable = fish.filter(f => !f.locked);
    const total = sellable.reduce((a, f) => a + f.value, 0);
    body.innerHTML = `${canSell ? '' : '<p style="margin:0 0 10px;opacity:.8">Walk to the 💰 Fish Market to sell your fish. Tap 🔒 to protect a fish from "Sell all".</p>'}
      <div class="list">${fish.map(f => {
        const def = FISH_BY_ID[f.id], r = RARITIES[f.tier];
        return `<div class="row">
          <img src="${fishThumb(def)}" alt="">
          <div class="grow"><div class="r-name">${def.name} <span class="rar ${r.id}">${r.name}</span> ${f.shiny ? '<span class="shiny">✨ Shiny</span>' : ''}</div>
            <div class="r-sub">⚖️ ${fmtW(f.weight)}</div></div>
          <div class="r-val">🪙 ${fmt(f.value)}</div>
          <div class="r-actions">
            <button class="btn small" data-lock="${f.uid}" title="Lock">${f.locked ? '🔒' : '🔓'}</button>
            ${canSell ? `<button class="btn small gold" data-sell="${f.uid}" ${f.locked ? 'disabled' : ''}>Sell</button>` : ''}
          </div>
        </div>`;
      }).join('')}</div>`;
    body.querySelectorAll('[data-lock]').forEach(b => b.onclick = () => { sound.play('equip'); toggleLock(b.dataset.lock); this.renderPanel(); });
    body.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => this._doSell([b.dataset.sell]));
    if (canSell) {
      const commons = sellable.filter(f => f.tier <= 1);
      foot.innerHTML = `<span class="foot-info">${sellable.length} fish · worth 🪙 ${fmt(total)}</span>
        ${commons.length ? `<button class="btn small" id="sellCommon">Sell Common/Uncommon (${commons.length})</button>` : ''}
        <button class="btn gold" id="sellAll" ${sellable.length ? '' : 'disabled'}>💰 Sell all · 🪙 ${fmt(total)}</button>`;
      if (commons.length) $('sellCommon').onclick = () => this._doSell(commons.map(f => f.uid));
      $('sellAll').onclick = async () => {
        const rare = sellable.filter(f => f.tier >= 4).length;
        if (rare && !(await this.confirm(`Sell everything including ${rare} Legendary-or-better fish?`, 'Sell all', 'gold'))) return;
        this._doSell(sellable.map(f => f.uid));
      };
    } else {
      foot.innerHTML = `<span class="foot-info">${fish.length}/${bucketCap()} fish · worth 🪙 ${fmt(fish.reduce((a, f) => a + f.value, 0))}</span>`;
    }
  }

  _doSell(uids) {
    const r = sellFish(uids);
    if (r.n) {
      sound.play('sell');
      this.toast(`💰 Sold ${r.n} fish for 🪙 ${fmt(r.total)}!`, 'good');
      this.coinBurst();
    }
    this.renderPanel();
  }

  coinBurst() {
    const pill = $('hudCoins');
    pill.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 400 });
  }

  // ---------- FISH INDEX ----------
  _index(body) {
    const c = game.char;
    $('panelTitle').textContent = '📖 Fish Index';
    this._tabs([['fish', '🐟 Fish'], ['odds', '🍀 Luck & Odds']]);
    if (this.tab === 'odds') return this._odds(body);
    if (this.indexDetail) return this._indexDetail(body, this.indexDetail);
    const found = discoveredCount();
    let html = `<div class="index-top"><b>Discovered</b><div class="index-prog"><div style="width:${(found / FISH.length) * 100}%"></div><span>${found} / ${FISH.length}</span></div></div>`;
    for (const r of RARITIES) {
      const list = FISH.filter(f => f.rarity === r.id);
      const got = list.filter(f => c.index[f.id]).length;
      html += `<div class="idx-section"><h3><span class="rar ${r.id}">${r.id === 'secret' && !got ? '???' : r.name}</span> <small style="opacity:.6">${got}/${list.length}</small></h3><div class="idx-grid">`;
      for (const f of list) {
        const e = c.index[f.id];
        html += `<div class="idx-card ${e ? '' : 'unknown'}" data-fish="${f.id}" style="${e ? `border-color:${r.color === '#ffffff' ? '#ffd23f' : r.color}` : ''}">
          ${e?.shiny ? '<span class="sh">✨</span>' : ''}
          <img src="${fishThumb(f)}" alt=""><div class="n">${e ? f.name : '???'}</div>
          <div class="c">${e ? `Caught ${e.count} · best ${fmtW(e.best)}` : (f.time === 'night' ? '🌙 Night' : f.time === 'day' ? '☀️ Day' : '🌗 Any time')}</div></div>`;
      }
      html += '</div></div>';
    }
    body.innerHTML = html;
    body.querySelectorAll('[data-fish]').forEach(d => d.onclick = () => { sound.play('ui'); this.indexDetail = d.dataset.fish; this.renderPanel(); $('panelBody').scrollTop = 0; });
  }

  _indexDetail(body, id) {
    const f = FISH_BY_ID[id], e = game.char.index[id], r = RARITIES.find(x => x.id === f.rarity);
    const time = f.time === 'night' ? '🌙 Night only' : f.time === 'day' ? '☀️ Daytime only' : '🌗 Any time';
    body.innerHTML = `<button class="btn small" id="idxBack">⬅ Back</button>
      <div class="detail ${e ? '' : 'unknown'}" style="margin-top:12px">
        <img src="${fishThumb(f)}" alt="">
        <div class="info">
          <span class="rar ${r.id}">${!e && r.id === 'secret' ? '???' : r.name}</span>
          <h3>${e ? f.name : '???'}</h3>
          <p class="desc">${e ? f.desc : (f.hint || 'Not discovered yet. Keep fishing!')}</p>
          <div class="kv">
            <b>When</b><span>${time}</span>
            ${f.bait && (e || r.id !== 'secret') ? `<b>Bait</b><span>${BAIT_BY_ID[f.bait].icon} ${BAIT_BY_ID[f.bait].name} only</span>` : ''}
            <b>Weight</b><span>${e ? `${fmtW(f.w[0])} – ${fmtW(f.w[1])}` : '???'}</span>
            <b>Value</b><span>${e ? `about 🪙 ${fmt(f.price)}` : '???'}</span>
            ${e ? `<b>Caught</b><span>${e.count} time${e.count > 1 ? 's' : ''}</span><b>Heaviest</b><span>${fmtW(e.best)}</span><b>Shiny</b><span>${e.shiny ? '✨ Yes!' : 'Not yet'}</span>` : ''}
          </div>
        </div>
      </div>`;
    $('idxBack').onclick = () => { sound.play('ui'); this.indexDetail = null; this.renderPanel(); };
  }

  _odds(body) {
    const night = this.ctx.world.isNight();
    const lb = luckBreakdown({ night });
    const ch = tierChances(lb.total);
    const chP = tierChances(lb.total * 1.2);
    const pct = (x) => x >= 0.01 ? (x * 100).toFixed(1) + '%' : x >= 0.0001 ? (x * 100).toFixed(3) + '%' : '1 in ' + fmt(1 / x);
    body.innerHTML = `
      <h3 style="margin-top:0">Your luck: 🍀 x${lb.total.toFixed(2)}</h3>
      <div class="luck-box">
        <span class="stat luck">🎣 Rod x${lb.rod}</span>
        <span class="stat luck">${currentBait().icon} Bait x${lb.bait.toFixed(2)}</span>
        <span class="stat luck">🏆 Rank x${lb.rank.toFixed(2)}</span>
        <span class="stat">🎯 Perfect cast x1.2</span>
      </div>
      <p style="opacity:.8;margin-top:0">Every bite rolls a random rarity. More luck makes rare fish much more likely. It's ${night ? '🌙 night' : '☀️ day'} right now, so ${night ? 'night' : 'day'}-only fish can bite.</p>
      <table class="odds"><tr><td>Rarity</td><td>Normal cast</td><td>Perfect cast</td></tr>
      ${RARITIES.map((r, i) => `<tr><td><span class="rar ${r.id}">${r.name}</span></td><td>${pct(ch[i])}</td><td>${pct(chP[i])}</td></tr>`).join('')}
      </table>
      <p style="opacity:.8">✨ Any fish can be <b>Shiny</b> (about 1 in 80): worth 3x coins and 2x XP!</p>`;
  }

  // ---------- RANK ----------
  _rank(body) {
    const c = game.char;
    $('panelTitle').textContent = '🏆 Rank';
    const rank = rankForLevel(c.level), nr = nextRank(c.level);
    const need = xpToNext(c.level);
    const best = c.stats.bestFish;
    body.innerHTML = `
      <div class="rank-hero" style="--rc:${rank.color}">
        <div class="rank-badge">${rank.icon}</div>
        <div><div style="opacity:.8">Level ${c.level}</div><h3>${rank.name}</h3>
          <div class="xp-bar"><div style="width:${Math.min(100, c.xp / need * 100)}%"></div></div>
          <div style="font-size:14px;margin-top:4px">${fmt(c.xp)} / ${fmt(need)} XP · Rank luck bonus 🍀 x${levelLuck(c.level).toFixed(2)}</div>
          ${nr ? `<div style="font-size:14px;opacity:.85">Next rank: ${nr.icon} ${nr.name} at level ${nr.level}</div>` : ''}
        </div>
      </div>
      <p style="opacity:.8">Earn XP by catching fish — rarer, bigger and shiny fish give way more XP. First-time catches give +50% XP! Every level gives coins and a little extra luck.</p>
      <div class="ladder">${RANKS.map(r => `<div class="lr ${c.level >= r.level ? 'got' : ''} ${r === rank ? 'cur' : ''}"><span class="ic">${c.level >= r.level ? r.icon : '🔒'}</span><div><b>${r.name}</b><div style="font-size:13px;opacity:.7">Level ${r.level}</div></div></div>`).join('')}</div>
      <div class="stats-grid">
        <div><b>${fmt(c.stats.caught)}</b>Fish caught</div>
        <div><b>${fmt(c.stats.casts)}</b>Casts</div>
        <div><b>${fmt(c.stats.perfectCasts)}</b>Perfect casts</div>
        <div><b>${fmt(c.stats.escaped)}</b>Got away</div>
        <div><b>🪙 ${fmt(c.stats.earned)}</b>Coins earned</div>
        <div><b>✨ ${fmt(c.stats.shinies)}</b>Shiny fish</div>
        <div><b>${discoveredCount()}/${FISH.length}</b>Species found</div>
        <div><b>${best ? FISH_BY_ID[best.id].name : '—'}</b>Best catch</div>
      </div>`;
  }

  // ---------- MENU / SETTINGS ----------
  _menu(body) {
    const st = getStore().settings;
    $('panelTitle').textContent = '⚙️ Menu';
    body.innerHTML = `
      <div class="set-row"><label>🔊 Sound effects</label><input type="range" min="0" max="1" step="0.05" value="${st.sfx}" data-s="sfx"></div>
      <div class="set-row"><label>🎵 Music</label><input type="range" min="0" max="1" step="0.05" value="${st.music}" data-s="music"></div>
      <div class="set-row"><label>🌊 Ocean & nature sounds</label><input type="range" min="0" max="1" step="0.05" value="${st.ambience}" data-s="ambience"></div>
      <div class="set-row"><label>✨ High quality graphics (shadows)</label><button class="btn small ${st.shadows ? 'primary' : ''}" id="tShadows">${st.shadows ? 'ON' : 'OFF'}</button></div>
      <div class="set-row"><label>🧊 Retro pixels (chunky low-res look)</label><button class="btn small ${st.pixels ? 'primary' : ''}" id="tPixels">${st.pixels ? 'ON' : 'OFF'}</button></div>
      <div class="set-row"><label>💾 Game saves automatically</label><button class="btn small blue" id="saveNow">Save now</button></div>
      <div class="set-row"><label>👥 Play as someone else</label><button class="btn small gold" id="switchChar">Switch character</button></div>
      <h3>How to play</h3>
      <div class="help">
        <p>🚶 <b>Move:</b> ${IS_TOUCH ? 'tap the ground or use the joystick. Drag to look around, pinch to zoom.' : 'click the ground or use <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> (hold <kbd>Shift</kbd> to run). Drag to look, scroll to zoom. <kbd>E</kbd> to interact.'}</p>
        <p>🎣 <b>Fish:</b> walk to the end of the dock. <b>Hold</b> ${IS_TOUCH ? 'the button' : 'click or <kbd>Space</kbd>'} to charge, release in the green zone for a <b>Perfect Cast</b> (+20% luck).</p>
        <p>❗ When the bobber dips and you see <b>!</b>, tap fast to hook it. Tapping too early scares the fish!</p>
        <p>🌀 <b>Reel:</b> tap as fast as you can. Taps when the needle is in the <b>green zone</b> are PERFECT and count way more.</p>
        <p>💰 Sell fish at the <b>Fish Market</b>, buy rods & bait at the <b>Tackle Shop</b>, get new looks at the <b>Wardrobe</b>.</p>
        <p>🌙 Some fish only come out at night, some only in the day. A full day lasts 8 minutes.</p>
      </div>`;
    body.querySelectorAll('input[type=range]').forEach(inp => inp.oninput = () => { st[inp.dataset.s] = +inp.value; this.applyAudioSettings(); });
    body.querySelectorAll('input[type=range]').forEach(inp => inp.onchange = () => { persist(); sound.play('ui'); });
    $('tShadows').onclick = () => { st.shadows = !st.shadows; persist(); this.ctx.applyGraphics(); this.renderPanel(); };
    $('tPixels').onclick = () => { st.pixels = !st.pixels; persist(); this.ctx.applyGraphics(); this.renderPanel(); };
    $('saveNow').onclick = () => { save(); sound.play('coin'); this.toast('💾 Game saved!', 'good'); };
    $('switchChar').onclick = () => { this.closePanel(); this.ctx.backToSelect(); };
  }

  // ======================= FISHING OVERLAYS =======================
  fishingMode(on) {
    $('fishingUI').classList.toggle('hidden', !on);
    $('joystick').classList.toggle('hidden', on || !IS_TOUCH);
    $('prompt').classList.add('hidden');
    $('controlsHint').style.opacity = 0;
  }

  fishingStatus(s) {
    const st = $('fishStatus'), ab = $('actionBtn'), lab = $('actionLabel');
    const hold = IS_TOUCH ? 'Hold the 🎣 button (or screen)' : 'Hold click or Space';
    const map = {
      ready: [`${hold} to cast!`, 'CAST'],
      charge: ['Release in the green zone for a PERFECT cast!', 'RELEASE'],
      cast: ['Casting...', '...'],
      wait: ['Waiting for a bite... don\'t tap yet! 🐟', 'WAIT'],
      bite: ['❗ BITE! TAP NOW! ❗', 'HOOK!'],
      reel: ['Reel it in! TAP TAP TAP!', 'REEL!'],
      caught: ['Caught it! 🎉', '🎉'],
      escaped: ['Oh no...', '😢'],
    };
    const [txt, label] = map[s] || ['', ''];
    st.textContent = txt;
    lab.textContent = label;
    ab.classList.toggle('alert', s === 'bite' || s === 'reel');
    $('btnLeave').style.visibility = ['ready', 'wait', 'charge'].includes(s) ? 'visible' : 'hidden';
  }

  setChargeMeter(p) {
    const m = $('chargeMeter');
    if (p === null) { m.classList.add('hidden'); return; }
    m.classList.remove('hidden');
    $('chargeFill').style.height = (p * 100) + '%';
    if (!this._lastTick || performance.now() - this._lastTick > 90) { this._lastTick = performance.now(); sound.play('charge', { p }); }
  }

  biteAlert(pos, k = 1) {
    const b = $('biteAlert');
    if (!pos) { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    b.style.left = pos.x + 'px';
    b.style.top = pos.y + 'px';
    b.querySelector('.ba-ring').style.setProperty('--k', (0.4 + k * 0.8).toFixed(2));
  }

  showMinigame(mg) {
    const r = RARITIES[mg.tier];
    const color = r.id === 'secret' ? '#ff5cf0' : r.color;
    const m = $('minigame');
    m.style.setProperty('--mg-color', color);
    $('mgTitle').innerHTML = r.id === 'secret' ? 'Something <span class="rar-t" style="color:#fff;text-shadow:0 0 12px #ff5cf0">??? SECRET ???</span> is on the line!'
      : `A <span class="rar">${r.name.toUpperCase()}</span> fish is on the line!`;
    $('mgTitle').querySelector('.rar')?.style.setProperty('background', 'none');
    $('mgCombo').textContent = '';
    m.classList.remove('hidden');
    if (mg.tier >= 4) this.bigText(r.id === 'secret' ? '✨ SECRET FISH! ✨' : `⚡ ${r.name.toUpperCase()}! ⚡`, color);
    this.updateMinigame(mg);
  }

  updateMinigame(mg) {
    const p = Math.max(0, Math.min(100, mg.progress));
    $('mgFill').style.width = p + '%';
    $('mgFishIcon').style.left = p + '%';
    $('mgZone').style.left = ((mg.zoneC - mg.zoneW / 2) * 100) + '%';
    $('mgZone').style.width = (mg.zoneW * 100) + '%';
    $('mgNeedle').style.left = (mg.needle * 100) + '%';
    $('mgTimer').style.width = Math.max(0, mg.time / mg.maxTime * 100) + '%';
    $('mgTimer').style.background = mg.time < 4 ? '#ff6b6b' : '#ffe37a';
  }

  minigameHit(perfect, combo) {
    const t = $('mgTiming');
    if (perfect) {
      $('mgCombo').textContent = combo > 1 ? `PERFECT x${combo}!` : 'PERFECT!';
      t.classList.add('hit');
      clearTimeout(this._hitT);
      this._hitT = setTimeout(() => t.classList.remove('hit'), 120);
    } else $('mgCombo').textContent = '';
  }

  minigameStruggle() {
    const m = $('minigame');
    m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
  }

  hideMinigame() { $('minigame').classList.add('hidden'); }

  showCatch(fish, result, onClose) {
    const def = FISH_BY_ID[fish.id], r = RARITIES[fish.tier];
    const color = r.id === 'secret' ? '#ff5cf0' : r.color;
    const cc = $('catchCard');
    const badges = [result.isNew ? '<span class="badge">NEW!</span>' : '', fish.shiny ? '<span class="badge shinyb">✨ SHINY x3</span>' : '', result.newRecord ? '<span class="badge rec">🏅 NEW RECORD</span>' : ''].join('');
    cc.innerHTML = `<div class="cc" style="--cc:${color}">
      <div class="cc-rays"></div>
      <div class="badges">${badges}</div>
      <img src="${fishThumb(def)}" alt="">
      <span class="rar ${r.id}">${r.name}</span>
      <h3>${def.name}</h3>
      <div class="ccs"><span>⚖️ ${fmtW(fish.weight)}</span><span>🪙 ${fmt(fish.value)}</span><span>⭐ +${fmt(result.xp)} XP</span></div>
      <button class="btn primary" id="ccOk">Awesome! 🎣</button>
      <div class="bucket-line">🪣 Added to your bucket (${game.char.bucket.length}/${bucketCap()})</div>
    </div>`;
    cc.classList.remove('hidden');
    this.catchOpen = true;
    this._catchClose = onClose;
    $('ccOk').onclick = () => { sound.play('ui'); this.closeCatch(); };
    if (fish.tier >= 4) document.body.animate([{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], { duration: 600 });
  }

  closeCatch() {
    if (!this.catchOpen) return;
    this.catchOpen = false;
    $('catchCard').classList.add('hidden');
    const cb = this._catchClose; this._catchClose = null;
    cb?.();
  }

  levelUp(levels) {
    const last = levels[levels.length - 1];
    const coins = levels.reduce((a, l) => a + l.reward, 0);
    const newRank = [...levels].reverse().find(l => l.newRank)?.newRank;
    const lu = $('levelUp');
    lu.innerHTML = `<div class="lu"><h2>LEVEL UP!</h2><div class="lv">${last.level}</div>
      <div class="reward">+ 🪙 ${fmt(coins)} bonus · 🍀 luck x${levelLuck(last.level).toFixed(2)}</div>
      ${newRank ? `<div class="newrank"><span class="ic">${newRank.icon}</span>New rank: ${newRank.name}!</div>` : ''}
      <button class="btn primary" id="luOk">Yay! 🎉</button></div>`;
    lu.classList.remove('hidden');
    sound.play('levelUp');
    $('luOk').onclick = () => { sound.play('ui'); lu.classList.add('hidden'); };
    this.refreshHUD();
  }

  bigText(text, color = '#fff') {
    const b = $('bigText');
    b.textContent = text;
    b.style.color = color;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  toast(msg, type = '') {
    const t = el(`<div class="toast ${type}">${msg}</div>`);
    $('toasts').appendChild(t);
    while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
    setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, 2800);
  }

  confirm(text, yes = 'OK', style = 'primary') {
    return new Promise(res => {
      $('confirmText').innerHTML = text;
      const y = $('confirmYes'), n = $('confirmNo');
      y.textContent = yes;
      y.className = 'btn ' + style;
      $('confirm').classList.remove('hidden');
      const done = (v) => { $('confirm').classList.add('hidden'); sound.play('ui'); res(v); };
      y.onclick = () => done(true);
      n.onclick = () => done(false);
    });
  }
}
