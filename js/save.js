// ============================================================
//  Save system: several character slots, each with its own progress.
//  Everything lives in localStorage and is saved automatically.
// ============================================================
import { DEFAULT_LOOKS } from './data.js';

const KEY = 'luckyLagoon3D.save.v1';
export const MAX_SLOTS = 6;

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function emptyStore() {
  return {
    version: 1,
    characters: [],
    lastCharacterId: null,
    settings: { sfx: 0.8, music: 0.35, ambience: 0.6, shadows: true, pixels: false },
  };
}

let store = emptyStore();
let dirty = false;

export function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      store = Object.assign(emptyStore(), parsed);
      store.settings = Object.assign(emptyStore().settings, parsed.settings || {});
      store.characters = (store.characters || []).map(migrateCharacter);
    }
  } catch (e) {
    console.warn('Could not load save, starting fresh.', e);
    store = emptyStore();
  }
  return store;
}

export function getStore() { return store; }

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    dirty = false;
    return true;
  } catch (e) {
    console.warn('Save failed', e);
    return false;
  }
}

export function markDirty() { dirty = true; }
export function isDirty() { return dirty; }

export function newCharacter(name, look) {
  const gender = look?.gender === 'girl' ? 'girl' : 'boy';
  const c = {
    id: uid(),
    name: (name || '').trim().slice(0, 16) || (gender === 'girl' ? 'Marina' : 'Finn'),
    look: Object.assign({}, DEFAULT_LOOKS[gender], look || {}),
    coins: 0,
    xp: 0,
    level: 1,
    rod: 'twig',
    rodsOwned: ['twig'],
    bait: 'worm',
    baits: {},             // baitId -> count
    bucketLevel: 0,
    bucket: [],            // caught fish waiting to be sold
    index: {},             // speciesId -> { count, best, shiny, first }
    hatsOwned: [],
    outfitsOwned: [],
    stats: { caught: 0, casts: 0, escaped: 0, earned: 0, sold: 0, perfectCasts: 0, bestRarity: -1, bestFish: null, shinies: 0 },
    createdAt: Date.now(),
    lastPlayed: Date.now(),
  };
  return c;
}

function migrateCharacter(c) {
  const base = newCharacter(c.name, c.look);
  const out = Object.assign(base, c);
  out.look = Object.assign({}, DEFAULT_LOOKS[out.look?.gender === 'girl' ? 'girl' : 'boy'], c.look || {});
  out.stats = Object.assign(base.stats, c.stats || {});
  out.baits = c.baits || {};
  out.index = c.index || {};
  out.bucket = Array.isArray(c.bucket) ? c.bucket : [];
  out.rodsOwned = Array.isArray(c.rodsOwned) && c.rodsOwned.length ? c.rodsOwned : ['twig'];
  if (!out.rodsOwned.includes(out.rod)) out.rod = out.rodsOwned[0];
  return out;
}

export function addCharacter(c) {
  if (store.characters.length >= MAX_SLOTS) return false;
  store.characters.push(c);
  store.lastCharacterId = c.id;
  persist();
  return true;
}

export function deleteCharacter(id) {
  store.characters = store.characters.filter(c => c.id !== id);
  if (store.lastCharacterId === id) store.lastCharacterId = store.characters[0]?.id || null;
  persist();
}

export function getCharacter(id) {
  return store.characters.find(c => c.id === id) || null;
}

export function setLastCharacter(id) {
  store.lastCharacterId = id;
  const c = getCharacter(id);
  if (c) c.lastPlayed = Date.now();
  persist();
}

export const newFishId = uid;
