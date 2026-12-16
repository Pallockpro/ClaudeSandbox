// ============================================================
//  Game rules: luck, fish RNG, money, XP/ranks, shop purchases
// ============================================================
import {
  RARITIES, RARITY_INDEX, FISH, FISH_BY_ID, ROD_BY_ID, BAIT_BY_ID, BUCKETS, HAT_BY_ID, OUTFIT_BY_ID,
  xpToNext, levelLuck, levelUpCoins, MAX_LEVEL, SHINY_CHANCE, rankForLevel,
} from './data.js';
import { persist, newFishId, getStore } from './save.js';

export const events = new EventTarget();
const emit = (type, detail) => events.dispatchEvent(new CustomEvent(type, { detail }));

export const game = { char: null };

export function setActiveCharacter(c) {
  game.char = c;
  emit('change', { all: true });
}

export const save = () => persist();

// ---------- luck ----------
export function luckBreakdown({ night = false, perfect = false } = {}) {
  const c = game.char;
  const rod = ROD_BY_ID[c.rod];
  const bait = currentBait();
  const rank = levelLuck(c.level);
  const baitLuck = bait.luck * (night && bait.night ? bait.night : 1);
  const perfectK = perfect ? 1.2 : 1;
  return {
    rod: rod.luck, bait: baitLuck, rank, perfect: perfectK,
    total: rod.luck * baitLuck * rank * perfectK,
  };
}

export function currentBait() {
  const c = game.char;
  if (c.bait !== 'worm' && !(c.baits[c.bait] > 0)) c.bait = 'worm';
  return BAIT_BY_ID[c.bait];
}

// chance (0..1) of each rarity tier for the given luck
export function tierChances(luck) {
  const w = RARITIES.map(r => r.weight * Math.pow(luck, r.luckExp));
  const tot = w.reduce((a, b) => a + b, 0);
  return w.map(x => x / tot);
}

function eligible(fish, night, baitId) {
  if (fish.bait && fish.bait !== baitId) return false;
  if (fish.time === 'day' && night) return false;
  if (fish.time === 'night' && !night) return false;
  return true;
}

// The RNG: pick a rarity by weighted roll, then a species, weight, and shiny
export function rollFish({ luck, night, baitId }) {
  const chances = tierChances(luck);
  let roll = Math.random(), tier = 0;
  for (let i = 0; i < chances.length; i++) { roll -= chances[i]; if (roll <= 0) { tier = i; break; } tier = i; }
  let pool = [];
  for (let t = tier; t >= 0 && !pool.length; t--) {
    pool = FISH.filter(f => RARITY_INDEX[f.rarity] === t && eligible(f, night, baitId));
    // bait-exclusive fish are extra likely when you use their bait
    if (pool.length) {
      const special = pool.filter(f => f.bait);
      if (special.length && Math.random() < 0.5) pool = special;
    }
  }
  const species = pool[Math.floor(Math.random() * pool.length)];
  // weight: skewed so big ones are rarer; luck nudges it up a little
  const wNorm = Math.min(1, Math.pow(Math.random(), 1.6 / Math.pow(luck, 0.15)));
  const weight = species.w[0] + (species.w[1] - species.w[0]) * wNorm;
  const shiny = Math.random() < SHINY_CHANCE * Math.pow(luck, 0.3);
  return makeCatch(species, weight, wNorm, shiny);
}

export function makeCatch(species, weight, wNorm, shiny) {
  const r = RARITIES[RARITY_INDEX[species.rarity]];
  const value = Math.max(1, Math.round(species.price * (0.7 + 0.6 * wNorm) * (shiny ? 3 : 1)));
  const xp = Math.round(r.xp * (0.8 + 0.4 * wNorm) * (shiny ? 2 : 1));
  return { uid: newFishId(), id: species.id, weight: +weight.toFixed(weight < 1 ? 3 : 1), wNorm, shiny, value, xp, tier: RARITY_INDEX[species.rarity], locked: false, t: Date.now() };
}

// ---------- catching ----------
export function bucketCap() { return BUCKETS[game.char.bucketLevel].cap; }
export function bucketFull() { return game.char.bucket.length >= bucketCap(); }

export function recordCatch(fish) {
  const c = game.char;
  const entry = c.index[fish.id];
  const isNew = !entry;
  if (isNew) c.index[fish.id] = { count: 0, best: 0, shiny: false, first: Date.now() };
  const e = c.index[fish.id];
  e.count++;
  const newRecord = fish.weight > e.best;
  if (newRecord) e.best = fish.weight;
  if (fish.shiny) { e.shiny = true; c.stats.shinies++; }
  c.stats.caught++;
  if (fish.tier > c.stats.bestRarity || (fish.tier === c.stats.bestRarity && fish.value > (c.stats.bestFish?.value || 0))) {
    c.stats.bestRarity = fish.tier;
    c.stats.bestFish = { id: fish.id, weight: fish.weight, value: fish.value };
  }
  c.bucket.push(fish);
  let xp = fish.xp;
  if (isNew) xp = Math.round(xp * 1.5);
  const levels = addXP(xp);
  emit('bucket'); emit('index');
  persist();
  return { isNew, newRecord: newRecord && !isNew, xp, levels };
}

export function addXP(n) {
  const c = game.char;
  const levels = [];
  c.xp += n;
  while (c.level < MAX_LEVEL && c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    const before = rankForLevel(c.level);
    c.level++;
    const reward = levelUpCoins(c.level);
    c.coins += reward;
    const after = rankForLevel(c.level);
    levels.push({ level: c.level, reward, newRank: after !== before ? after : null });
  }
  if (c.level >= MAX_LEVEL) c.xp = Math.min(c.xp, xpToNext(c.level));
  emit('xp', { levels });
  if (levels.length) emit('coins');
  return levels;
}

// ---------- market ----------
export function sellFish(uids) {
  const c = game.char;
  const set = new Set(uids);
  let total = 0, n = 0;
  c.bucket = c.bucket.filter(f => {
    if (set.has(f.uid) && !f.locked) { total += f.value; n++; return false; }
    return true;
  });
  c.coins += total;
  c.stats.earned += total;
  c.stats.sold += n;
  emit('coins'); emit('bucket');
  persist();
  return { total, n };
}

export function toggleLock(uid) {
  const f = game.char.bucket.find(x => x.uid === uid);
  if (f) f.locked = !f.locked;
  emit('bucket');
  persist();
}

// ---------- shop ----------
function spend(price) {
  const c = game.char;
  if (c.coins < price) return false;
  c.coins -= price;
  emit('coins');
  return true;
}

export function buyRod(id) {
  const c = game.char, rod = ROD_BY_ID[id];
  if (c.rodsOwned.includes(id)) return { ok: false, msg: 'Already owned' };
  if (!spend(rod.price)) return { ok: false, msg: 'Not enough coins' };
  c.rodsOwned.push(id);
  c.rod = id;
  emit('equip'); persist();
  return { ok: true };
}
export function equipRod(id) {
  const c = game.char;
  if (!c.rodsOwned.includes(id)) return false;
  c.rod = id;
  emit('equip'); persist();
  return true;
}
export function buyBait(id, qty) {
  const c = game.char, b = BAIT_BY_ID[id];
  if (!spend(b.price * qty)) return { ok: false, msg: 'Not enough coins' };
  c.baits[id] = (c.baits[id] || 0) + qty;
  if (c.bait === 'worm') c.bait = id;
  emit('equip'); persist();
  return { ok: true };
}
export function equipBait(id) {
  const c = game.char;
  if (id !== 'worm' && !(c.baits[id] > 0)) return false;
  c.bait = id;
  emit('equip'); persist();
  return true;
}
export function consumeBait() {
  const c = game.char;
  if (c.bait === 'worm') return;
  c.baits[c.bait] = Math.max(0, (c.baits[c.bait] || 0) - 1);
  if (c.baits[c.bait] === 0) { c.bait = 'worm'; emit('baitOut'); }
  emit('equip');
}
export function buyBucket() {
  const c = game.char;
  const next = BUCKETS[c.bucketLevel + 1];
  if (!next) return { ok: false, msg: 'Max bucket' };
  if (!spend(next.price)) return { ok: false, msg: 'Not enough coins' };
  c.bucketLevel++;
  emit('bucket'); persist();
  return { ok: true };
}

export function ownsHat(id) { const h = HAT_BY_ID[id]; return !h || h.price === 0 || game.char?.hatsOwned.includes(id); }
export function ownsOutfit(id) { const o = OUTFIT_BY_ID[id]; return !o || o.price === 0 || game.char?.outfitsOwned.includes(id); }
export function buyHat(id) {
  const c = game.char, h = HAT_BY_ID[id];
  if (ownsHat(id)) return { ok: true };
  if (h.level && c.level < h.level) return { ok: false, msg: `Reach level ${h.level} first` };
  if (!spend(h.price)) return { ok: false, msg: 'Not enough coins' };
  c.hatsOwned.push(id); persist();
  return { ok: true };
}
export function buyOutfit(id) {
  const c = game.char, o = OUTFIT_BY_ID[id];
  if (ownsOutfit(id)) return { ok: true };
  if (o.level && c.level < o.level) return { ok: false, msg: `Reach level ${o.level} first` };
  if (!spend(o.price)) return { ok: false, msg: 'Not enough coins' };
  c.outfitsOwned.push(id); persist();
  return { ok: true };
}

export function discoveredCount() { return Object.keys(game.char.index).length; }
export function fishName(id) { return FISH_BY_ID[id]?.name || id; }
export function settings() { return getStore().settings; }
export { emit };
