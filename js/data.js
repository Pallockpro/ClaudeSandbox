// ============================================================
//  Lucky Lagoon 3D - game data (fish, rods, bait, cosmetics, ranks)
// ============================================================

// Rarity tiers. `weight` is the base chance (out of ~100).
// `luckExp` controls how strongly luck boosts the tier: weight * luck^luckExp.
export const RARITIES = [
  { id: 'common',    name: 'Common',    color: '#c3ced6', weight: 60,   luckExp: 0.0,  xp: 10,   difficulty: 1.0, needle: 0.9, zone: 0.30 },
  { id: 'uncommon',  name: 'Uncommon',  color: '#5fd068', weight: 25,   luckExp: 0.6,  xp: 25,   difficulty: 1.2, needle: 1.1, zone: 0.27 },
  { id: 'rare',      name: 'Rare',      color: '#3ea8ff', weight: 10,   luckExp: 1.0,  xp: 60,   difficulty: 1.45, needle: 1.3, zone: 0.24 },
  { id: 'epic',      name: 'Epic',      color: '#b45cff', weight: 4,    luckExp: 1.3,  xp: 150,  difficulty: 1.75, needle: 1.55, zone: 0.21 },
  { id: 'legendary', name: 'Legendary', color: '#ffb020', weight: 0.9,  luckExp: 1.6,  xp: 400,  difficulty: 2.1, needle: 1.8, zone: 0.18 },
  { id: 'mythic',    name: 'Mythic',    color: '#ff4d6d', weight: 0.09, luckExp: 1.85,  xp: 1200, difficulty: 2.5, needle: 2.05, zone: 0.16 },
  { id: 'secret',    name: 'Secret',    color: '#ffffff', weight: 0.01, luckExp: 2.0, xp: 5000, difficulty: 2.9, needle: 2.3, zone: 0.14 },
];
export const RARITY_INDEX = Object.fromEntries(RARITIES.map((r, i) => [r.id, i]));
export const rarityOf = (id) => RARITIES[RARITY_INDEX[id]];

// ------------------------------------------------------------
//  FISH
//  shape: standard | slim | deep | round | long | eel | flat | ray | sword
//         shark | hammer | angler | whale | duck | spiky
//  time: any | day | night      bait: required bait id (optional)
// ------------------------------------------------------------
export const FISH = [
  // ---------- COMMON ----------
  { id: 'minnow', name: 'Minnow', rarity: 'common', shape: 'slim', body: '#9fb4c0', belly: '#eef3f6', fin: '#7f97a5', size: 0.5, w: [0.02, 0.1], price: 4, time: 'any',
    desc: 'Tiny and speedy. Practically every angler\'s first catch.' },
  { id: 'sardine', name: 'Sardine', rarity: 'common', shape: 'slim', body: '#6f9cc2', belly: '#eaf3f8', fin: '#5d84a6', size: 0.55, w: [0.05, 0.2], price: 5, time: 'any', pattern: 'spots', patternColor: '#2f4f6a',
    desc: 'Travels in huge shiny schools.' },
  { id: 'goby', name: 'Mud Goby', rarity: 'common', shape: 'standard', body: '#8d7b62', belly: '#d8ccb6', fin: '#6d5d48', size: 0.5, w: [0.05, 0.3], price: 6, time: 'any', pattern: 'spots', patternColor: '#5a4a36',
    desc: 'Loves hiding in the muddy lagoon floor.' },
  { id: 'bluegill', name: 'Bluegill', rarity: 'common', shape: 'deep', body: '#4f7fa6', belly: '#f2b45a', fin: '#3d6488', size: 0.6, w: [0.1, 0.6], price: 7, time: 'day',
    desc: 'A sunny-bellied fish that loves warm shallow water.' },
  { id: 'perch', name: 'Perch', rarity: 'common', shape: 'standard', body: '#b9b04a', belly: '#f4ecc0', fin: '#e07a3a', size: 0.65, w: [0.2, 1.2], price: 8, time: 'any', pattern: 'stripes', patternColor: '#4c5a22',
    desc: 'Striped and stubborn. Bites on almost anything.' },
  { id: 'carp', name: 'Carp', rarity: 'common', shape: 'standard', body: '#b08a4f', belly: '#e9d6a8', fin: '#8e6a35', size: 0.85, w: [1, 8], price: 10, time: 'any', whiskers: true,
    desc: 'Big, golden-brown and very patient.' },

  // ---------- UNCOMMON ----------
  { id: 'trout', name: 'Rainbow Trout', rarity: 'uncommon', shape: 'standard', body: '#7ba05b', belly: '#f2c3cc', fin: '#6a8a4c', size: 0.8, w: [0.5, 4], price: 18, time: 'any', pattern: 'band', patternColor: '#ff7d9c',
    desc: 'A pink stripe runs along its speckled side.' },
  { id: 'bass', name: 'Largemouth Bass', rarity: 'uncommon', shape: 'standard', body: '#5d7f3a', belly: '#dfe6b0', fin: '#4b6a2c', size: 0.85, w: [0.5, 5], price: 20, time: 'day', pattern: 'spots', patternColor: '#2f4220',
    desc: 'Its mouth is big enough to swallow a duckling!' },
  { id: 'mackerel', name: 'Mackerel', rarity: 'uncommon', shape: 'slim', body: '#3f7fa0', belly: '#e0ecf2', fin: '#2f6380', size: 0.75, w: [0.3, 2], price: 16, time: 'any', pattern: 'stripes', patternColor: '#173a4f',
    desc: 'Wavy blue stripes help it vanish in the waves.' },
  { id: 'catfish', name: 'Catfish', rarity: 'uncommon', shape: 'standard', body: '#6b6255', belly: '#cfc4b0', fin: '#554c40', size: 0.95, w: [1, 15], price: 24, time: 'night', whiskers: true,
    desc: 'Comes out at night to sniff around with its whiskers.' },
  { id: 'clownfish', name: 'Clownfish', rarity: 'uncommon', shape: 'standard', body: '#ff7a1a', belly: '#ff9a4a', fin: '#ff7a1a', size: 0.45, w: [0.05, 0.25], price: 28, time: 'day', pattern: 'stripes', patternColor: '#ffffff', finEdge: '#111111',
    desc: 'Funny-looking, but don\'t tell it that.' },
  { id: 'puffer', name: 'Pufferfish', rarity: 'uncommon', shape: 'round', body: '#e8d28a', belly: '#fff6d6', fin: '#c9b060', size: 0.6, w: [0.3, 2], price: 30, time: 'any', pattern: 'spots', patternColor: '#7a6a30',
    desc: 'Puffs up into a spiky ball when startled.' },

  // ---------- RARE ----------
  { id: 'salmon', name: 'Salmon', rarity: 'rare', shape: 'standard', body: '#c46a5a', belly: '#f6c8b8', fin: '#a65446', size: 1.0, w: [2, 15], price: 65, time: 'any', pattern: 'spots', patternColor: '#7a3a30',
    desc: 'Strong swimmer that can leap up waterfalls.' },
  { id: 'pike', name: 'Northern Pike', rarity: 'rare', shape: 'long', body: '#6c8a4a', belly: '#e6efc8', fin: '#a2502c', size: 1.15, w: [2, 20], price: 75, time: 'any', pattern: 'spots', patternColor: '#d8e6a0',
    desc: 'A sneaky ambush hunter with lots of sharp teeth.' },
  { id: 'flounder', name: 'Flounder', rarity: 'rare', shape: 'flat', body: '#a08a6a', belly: '#f0e6d0', fin: '#8a7456', size: 0.9, w: [1, 8], price: 70, time: 'any', pattern: 'spots', patternColor: '#6a5a40',
    desc: 'Both of its eyes are on the same side of its head.' },
  { id: 'angelfish', name: 'Angelfish', rarity: 'rare', shape: 'deep', body: '#ffd84a', belly: '#fff2b0', fin: '#ffcc22', size: 0.7, w: [0.2, 1], price: 90, time: 'day', pattern: 'stripes', patternColor: '#222222', tallFins: true,
    desc: 'Glides gracefully with super tall fins.' },
  { id: 'lionfish', name: 'Lionfish', rarity: 'rare', shape: 'spiky', body: '#d9534f', belly: '#fff0e0', fin: '#e88a6a', size: 0.7, w: [0.4, 1.5], price: 105, time: 'any', pattern: 'stripes', patternColor: '#fff0e0',
    desc: 'Pretty, but those spines are no joke.' },
  { id: 'eel', name: 'Electric Eel', rarity: 'rare', shape: 'eel', body: '#3c4a5c', belly: '#f5d442', fin: '#2c3848', size: 1.2, w: [2, 20], price: 110, time: 'night', glow: '#ffe24a',
    desc: 'Zap! Glows faintly in the dark water at night.' },

  // ---------- EPIC ----------
  { id: 'barracuda', name: 'Barracuda', rarity: 'epic', shape: 'long', body: '#8aa0b0', belly: '#eef3f6', fin: '#5e7484', size: 1.3, w: [5, 40], price: 230, time: 'any', pattern: 'stripes', patternColor: '#58707f',
    desc: 'Fast as a torpedo with a toothy grin.' },
  { id: 'swordfish', name: 'Swordfish', rarity: 'epic', shape: 'sword', body: '#3d5f8f', belly: '#d8e4f0', fin: '#2d4a70', size: 1.5, w: [50, 300], price: 260, time: 'any',
    desc: 'Its long bill slices through the water.' },
  { id: 'koi', name: 'Koi', rarity: 'epic', shape: 'standard', body: '#ffffff', belly: '#ffffff', fin: '#ffffff', size: 0.9, w: [1, 12], price: 280, time: 'day', pattern: 'koi', patternColor: '#ff5a1f', whiskers: true,
    desc: 'A lucky fish said to bring good fortune.' },
  { id: 'manta', name: 'Manta Ray', rarity: 'epic', shape: 'ray', body: '#2c3e55', belly: '#f2f2f2', fin: '#2c3e55', size: 1.6, w: [100, 900], price: 320, time: 'any',
    desc: 'A gentle giant that flies through the sea.' },
  { id: 'hammerhead', name: 'Hammerhead', rarity: 'epic', shape: 'hammer', body: '#7a8c99', belly: '#e8edf0', fin: '#66788a', size: 1.7, w: [80, 450], price: 380, time: 'any',
    desc: 'Its wide head helps it spot prey from far away.' },
  { id: 'lanternfish', name: 'Lanternfish', rarity: 'epic', shape: 'angler', body: '#2a2440', belly: '#5a4f80', fin: '#3a3360', size: 0.8, w: [0.5, 4], price: 420, time: 'night', glow: '#7fffd4',
    desc: 'Lights up the deep with its glowing lure.' },

  // ---------- LEGENDARY ----------
  { id: 'marlin', name: 'Blue Marlin', rarity: 'legendary', shape: 'sword', body: '#1f4fa0', belly: '#cfe0f5', fin: '#16397a', size: 2.0, w: [100, 800], price: 1200, time: 'day', pattern: 'stripes', patternColor: '#7fb4ff', tallFins: true,
    desc: 'The ultimate trophy fish. Incredibly powerful.' },
  { id: 'ghostfish', name: 'Ghost Fish', rarity: 'legendary', shape: 'standard', body: '#dfe8ff', belly: '#ffffff', fin: '#c8d6ff', size: 1.0, w: [0.1, 1], price: 1400, time: 'night', glow: '#bcd0ff', ghost: true,
    desc: 'You can see right through it. Spooky!' },
  { id: 'greatwhite', name: 'Great White', rarity: 'legendary', shape: 'shark', body: '#6f7f8c', belly: '#f4f4f4', fin: '#5f6f7c', size: 2.2, w: [600, 2000], price: 1500, time: 'any',
    desc: 'The king of sharks. You\'re gonna need a bigger dock.' },
  { id: 'serpent', name: 'Sea Serpent', rarity: 'legendary', shape: 'eel', body: '#1f8a6a', belly: '#b8f0d0', fin: '#ff7a3a', size: 2.0, w: [200, 900], price: 1700, time: 'any', pattern: 'spots', patternColor: '#0e5a44',
    desc: 'Sailors swore it was a myth. They were wrong.' },
  { id: 'goldkoi', name: 'Golden Koi', rarity: 'legendary', shape: 'standard', body: '#ffcc33', belly: '#fff0a8', fin: '#ffd966', size: 1.0, w: [2, 15], price: 1800, time: 'day', whiskers: true, metallic: true, glow: '#ffcc33',
    desc: 'Pure shimmering gold from nose to tail.' },

  // ---------- MYTHIC ----------
  { id: 'crystalray', name: 'Crystal Ray', rarity: 'mythic', shape: 'ray', body: '#9ff3ff', belly: '#ffffff', fin: '#9ff3ff', size: 1.6, w: [50, 400], price: 6500, time: 'any', glow: '#7fefff', ghost: true,
    desc: 'Made of living crystal. It hums softly.' },
  { id: 'phoenix', name: 'Phoenix Fish', rarity: 'mythic', shape: 'standard', body: '#ff5a1f', belly: '#ffd23f', fin: '#ff9a1f', size: 1.2, w: [5, 30], price: 7000, time: 'day', glow: '#ff7a1f', tallFins: true, pattern: 'flame', patternColor: '#ffd23f',
    desc: 'Warm to the touch. Is the water... boiling?' },
  { id: 'leviathan', name: 'Abyssal Leviathan', rarity: 'mythic', shape: 'eel', body: '#20103a', belly: '#7a3cff', fin: '#5a2cbf', size: 2.6, w: [2000, 9000], price: 8000, time: 'night', glow: '#9a5cff',
    desc: 'Rises from the deepest trench only after dark.' },
  { id: 'moonwhale', name: 'Moon Whale', rarity: 'mythic', shape: 'whale', body: '#9aa8d6', belly: '#e8ecff', fin: '#8090c0', size: 2.8, w: [5000, 30000], price: 9500, time: 'night', glow: '#cdd8ff', pattern: 'spots', patternColor: '#e8ecff',
    desc: 'Sings to the moon on quiet nights.' },

  // ---------- SECRET ----------
  { id: 'duck', name: 'Golden Rubber Duck', rarity: 'secret', shape: 'duck', body: '#ffd700', belly: '#ffd700', fin: '#ff8c00', size: 0.8, w: [0.2, 0.5], price: 35000, time: 'day', metallic: true, glow: '#ffd700',
    desc: 'Nobody knows how it got here. Squeak!', hint: 'Something golden floats around on sunny days...' },
  { id: 'voidangler', name: 'Void Angler', rarity: 'secret', shape: 'angler', body: '#08060f', belly: '#1a0030', fin: '#22003a', size: 1.2, w: [10, 60], price: 40000, time: 'night', glow: '#ff3cff',
    desc: 'A hole in the ocean with teeth.', hint: 'A strange pink light flickers deep down at night...' },
  { id: 'unicorn', name: 'Prism Unicornfish', rarity: 'secret', shape: 'sword', body: '#ffffff', belly: '#ffffff', fin: '#ffffff', size: 1.3, w: [10, 80], price: 50000, time: 'any', rainbow: true, glow: '#ffffff',
    desc: 'Leaves a trail of rainbows wherever it swims.', hint: 'Rumor says a rainbow lives somewhere in the lagoon.' },
  { id: 'cosmic', name: 'Cosmic Leviathan', rarity: 'secret', shape: 'eel', body: '#0b0b2e', belly: '#2a3aff', fin: '#4aa8ff', size: 3.0, w: [10000, 99999], price: 100000, time: 'any', bait: 'cosmic', glow: '#4aa8ff', stars: true,
    desc: 'A whole galaxy wrapped in scales.', hint: 'Only bites on bait from beyond the stars.' },
];
export const FISH_BY_ID = Object.fromEntries(FISH.map(f => [f.id, f]));

// ------------------------------------------------------------
//  RODS   luck = multiplies luck, power = reeling strength
// ------------------------------------------------------------
export const RODS = [
  { id: 'twig',       name: 'Twig Rod',        price: 0,       luck: 1.0,  power: 1.0,  handle: '#5a3a1e', shaft: '#8b5a2b', reel: '#555555', desc: 'A stick with some string. It\'s a start!' },
  { id: 'bamboo',     name: 'Bamboo Rod',      price: 300,     luck: 1.25, power: 1.15, handle: '#6b4a24', shaft: '#d8c27a', reel: '#777777', nodes: '#a08a4a', desc: 'Light and bendy. A classic.' },
  { id: 'fiberglass', name: 'Fiberglass Rod',  price: 1200,    luck: 1.55, power: 1.3,  handle: '#222222', shaft: '#f2f2f2', reel: '#3a7bd5', accent: '#3a7bd5', desc: 'Sturdy and reliable.' },
  { id: 'carbon',     name: 'Carbon Rod',      price: 3000,    luck: 1.9,  power: 1.5,  handle: '#1a1a1a', shaft: '#333a40', reel: '#d03030', accent: '#d03030', desc: 'Super light carbon fiber. Feel every nibble.' },
  { id: 'steel',      name: 'Steel Pro Rod',   price: 6000,   luck: 2.3,  power: 1.75, handle: '#2a2a2a', shaft: '#c8d0d8', reel: '#e0e6ea', metal: true, desc: 'Pro-grade steel. Doesn\'t bend, doesn\'t break.' },
  { id: 'coral',      name: 'Coral Reef Rod',  price: 10000,   luck: 2.8, power: 2.0,  handle: '#c85a7a', shaft: '#ff8fa3', reel: '#ffd2a6', accent: '#3fd6c6', desc: 'Grown from a magic reef. Fish love it.' },
  { id: 'golden',     name: 'Golden Rod',      price: 16000,   luck: 3.4,  power: 2.3,  handle: '#7a4a10', shaft: '#ffd34d', reel: '#fff2a8', metal: true, glow: '#ffb700', desc: 'Solid gold. Shines like the sun.' },
  { id: 'crystal',    name: 'Crystal Rod',     price: 25000,  luck: 4.1,  power: 2.7,  handle: '#3a5a8a', shaft: '#a8f4ff', reel: '#e8fdff', glow: '#5fe8ff', crystal: true, desc: 'Carved from a single glowing crystal.' },
  { id: 'dragon',     name: 'Dragon Rod',      price: 40000,  luck: 5.0,  power: 3.1,  handle: '#2a0a0a', shaft: '#9a1a1a', reel: '#ffb020', accent: '#ffb020', glow: '#ff4a10', desc: 'Forged in dragon fire. Still warm.' },
  { id: 'cosmic',     name: 'Cosmic Rod',      price: 60000, luck: 6.0,  power: 3.6,  handle: '#140a30', shaft: '#6a3cff', reel: '#ffffff', accent: '#ff5cf0', glow: '#9a7aff', cosmic: true, desc: 'Woven from stardust. The ultimate rod.' },
];
export const ROD_BY_ID = Object.fromEntries(RODS.map(r => [r.id, r]));

// ------------------------------------------------------------
//  BAIT  (consumed one per cast, worms are free & unlimited)
// ------------------------------------------------------------
export const BAITS = [
  { id: 'worm',    name: 'Worm',        icon: '🪱', price: 0,    luck: 1.0,  speed: 1.0,  desc: 'Free and unlimited. Gets the job done.' },
  { id: 'cricket', name: 'Cricket',     icon: '🦗', price: 4,    luck: 1.1, speed: 1.1,  desc: 'Crunchy! A little more luck.' },
  { id: 'shrimp',  name: 'Shrimp',      icon: '🦐', price: 10,   luck: 1.2, speed: 1.15, desc: 'Fish find shrimp irresistible.' },
  { id: 'glowgrub',name: 'Glow Grub',   icon: '🐛', price: 20,   luck: 1.35,  speed: 1.2,  night: 1.25, desc: 'Glows in the dark. Extra luck at night!' },
  { id: 'lure',    name: 'Golden Lure', icon: '🪝', price: 40,  luck: 1.5,  speed: 1.3,  desc: 'Shiny lure that attracts rare fish.' },
  { id: 'magic',   name: 'Magic Bait',  icon: '🔮', price: 75,  luck: 1.7,  speed: 1.4,  desc: 'Sparkles with mysterious magic.' },
  { id: 'cosmic',  name: 'Cosmic Bait', icon: '🌌', price: 150, luck: 2.0,  speed: 1.5,  desc: 'Bait from beyond the stars. Something huge craves it...' },
];
export const BAIT_BY_ID = Object.fromEntries(BAITS.map(b => [b.id, b]));
export const BAIT_PACKS = [1, 10, 50];

// ------------------------------------------------------------
//  BUCKET upgrades (how many fish you can hold before selling)
// ------------------------------------------------------------
export const BUCKETS = [
  { cap: 15, price: 0 },
  { cap: 30, price: 300 },
  { cap: 50, price: 1500 },
  { cap: 80, price: 5000 },
  { cap: 120, price: 15000 },
  { cap: 200, price: 40000 },
];

// ------------------------------------------------------------
//  CHARACTER COSMETICS
// ------------------------------------------------------------
export const SKINS = ['#ffe0c4', '#f6cfa3', '#e8b98a', '#c98e5d', '#a46a3f', '#7a4a2a', '#5a3520'];
export const HAIR_COLORS = ['#2a1a10', '#5a3a1e', '#a0622d', '#e3b95b', '#f2e0a8', '#c0392b', '#e86fa8', '#5a8cff', '#7a5cff', '#2fbf71', '#f2f2f2', '#111111', '#f4b3c6'];
export const CLOTH_COLORS = ['#e74c3c', '#ff8a3d', '#ffd23f', '#2ecc71', '#1abc9c', '#3e8ef7', '#2d3a7a', '#9b59b6', '#ff6fb5', '#ffffff', '#9aa5b1', '#2b2b2b', '#8b5a2b', '#6b8e23'];

export const HAIRS = [
  { id: 'short',    name: 'Short' },
  { id: 'spiky',    name: 'Spiky' },
  { id: 'curly',    name: 'Curly' },
  { id: 'long',     name: 'Long' },
  { id: 'ponytail', name: 'Ponytail' },
  { id: 'pigtails', name: 'Pigtails' },
  { id: 'bun',      name: 'Bun' },
  { id: 'bald',     name: 'Bald' },
];

// Outfits dress the adult character models (CC0, see CREDITS.md): each picks a
// model for each body type, a starting colour palette [top, bottom], an optional
// finish (r = roughness, m = metalness) and parts to hide.
const MAN_CASUAL = 'man_casual', MAN_EXPLORER = 'man_explorer', WOMAN = 'marina';
export const OUTFITS = [
  { id: 'tshirt',   name: 'Casual Tee',  price: 0,     model: { boy: MAN_CASUAL,   girl: WOMAN }, palette: ['#3e8ef7', '#2d3a7a'] },
  { id: 'hoodie',   name: 'Explorer',    price: 0,     model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#55703a', '#6b5530'] },
  { id: 'overalls', name: 'Work Wear',   price: 0,     model: { boy: MAN_CASUAL,   girl: WOMAN }, palette: ['#ff8a3d', '#2d3a7a'] },
  { id: 'dress',    name: 'Summer',      price: 0,     model: { boy: MAN_CASUAL,   girl: WOMAN }, palette: ['#ffffff', '#1abc9c'] },
  { id: 'raincoat', name: 'Rain Gear',   price: 300,   model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#ffd23f', '#2d3a7a'], finish: { top: { r: 0.3 } } },
  { id: 'sailor',   name: 'Sailor',      price: 900,   model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#f4f4f4', '#1f3a6e'], hide: ['Backpack'] },
  { id: 'vest',     name: 'Angler Vest', price: 1800,  model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#b8a46a', '#4a5a2a'] },
  { id: 'wetsuit',  name: 'Wetsuit',     price: 3500,  model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#1a1d22', '#1abc9c'], finish: { top: { r: 0.25 }, bottom: { r: 0.25 } }, hide: ['Backpack'] },
  { id: 'tuxedo',   name: 'Formal Suit', price: 8000,  model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#1b1b1f', '#2b2b30'], hide: ['Backpack'] },
  { id: 'robe',     name: 'Royal Garb',  price: 40000, level: 20, model: { boy: MAN_EXPLORER, girl: WOMAN }, palette: ['#6a2c91', '#d4a017'], finish: { bottom: { m: 0.8, r: 0.3 } }, hide: ['Backpack'] },
];
export const OUTFIT_BY_ID = Object.fromEntries(OUTFITS.map(o => [o.id, o]));

export const HATS = [
  { id: 'none',     name: 'No Hat',        price: 0 },
  { id: 'cap',      name: 'Cap',           price: 0 },
  { id: 'beanie',   name: 'Beanie',        price: 0 },
  { id: 'bucket',   name: 'Bucket Hat',    price: 0 },
  { id: 'bow',      name: 'Big Bow',       price: 0 },
  { id: 'straw',    name: 'Straw Hat',     price: 150 },
  { id: 'party',    name: 'Party Hat',     price: 300 },
  { id: 'flowers',  name: 'Flower Crown',  price: 600 },
  { id: 'cowboy',   name: 'Cowboy Hat',    price: 1000 },
  { id: 'bunny',    name: 'Bunny Ears',    price: 1500 },
  { id: 'pirate',   name: 'Pirate Hat',    price: 2500 },
  { id: 'captain',  name: 'Captain Hat',   price: 4000 },
  { id: 'tophat',   name: 'Top Hat',       price: 6000 },
  { id: 'viking',   name: 'Viking Helmet', price: 10000 },
  { id: 'shark',    name: 'Shark Hat',     price: 16000 },
  { id: 'wizard',   name: 'Wizard Hat',    price: 25000 },
  { id: 'crown',    name: 'Crown',         price: 60000, level: 30 },
  { id: 'halo',     name: 'Halo',          price: 120000, level: 40 },
];
export const HAT_BY_ID = Object.fromEntries(HATS.map(h => [h.id, h]));

export const DEFAULT_LOOKS = {
  boy:  { gender: 'boy',  skin: SKINS[1], hair: 'short',    hairColor: HAIR_COLORS[1], outfit: 'hoodie', top: '#55703a', bottom: '#6b5530', hat: 'none' },
  girl: { gender: 'girl', skin: SKINS[1], hair: 'ponytail', hairColor: HAIR_COLORS[12], outfit: 'tshirt', top: '#c8455c', bottom: '#2d3a6e', hat: 'none' },
};

// ------------------------------------------------------------
//  RANKS & LEVELS
// ------------------------------------------------------------
export const RANKS = [
  { level: 1,  name: 'Rookie',             icon: '🐟', color: '#c3ced6' },
  { level: 3,  name: 'Novice Angler',      icon: '🎣', color: '#9be29f' },
  { level: 6,  name: 'Apprentice',         icon: '🪝', color: '#5fd068' },
  { level: 10, name: 'Angler',             icon: '🐠', color: '#3ec5ff' },
  { level: 15, name: 'Skilled Angler',     icon: '🐡', color: '#3ea8ff' },
  { level: 20, name: 'Expert Angler',      icon: '🦈', color: '#7a7aff' },
  { level: 26, name: 'Master Angler',      icon: '🐋', color: '#b45cff' },
  { level: 33, name: 'Grandmaster',        icon: '🔱', color: '#ff7ad9' },
  { level: 40, name: 'Legend',             icon: '👑', color: '#ffb020' },
  { level: 50, name: 'Mythic Angler',      icon: '🐉', color: '#ff4d6d' },
  { level: 65, name: 'Lord of the Lagoon', icon: '🌌', color: '#ffffff' },
];
export const MAX_LEVEL = 99;
export const xpToNext = (level) => Math.round(50 * Math.pow(level, 1.5));
export const rankForLevel = (level) => {
  let r = RANKS[0];
  for (const rk of RANKS) if (level >= rk.level) r = rk;
  return r;
};
export const nextRank = (level) => RANKS.find(r => r.level > level) || null;
export const levelLuck = (level) => 1 + 0.008 * (level - 1);
export const levelUpCoins = (level) => 25 * level;

// Day / night: one full day lasts this many real seconds
export const DAY_LENGTH = 480;

export const SHINY_CHANCE = 1 / 80;
