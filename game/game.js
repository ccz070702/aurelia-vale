'use strict';
/* ============================================================================
   Aurelia Vale — Beacon of the Five Roads
   An original, fully offline open-world adventure in one canvas file.
   Cross five biomes on foot or on horseback, follow the quest chain from
   Elder Maren's village to the volcano beacon, and relight the Five Roads.
   No network, no image or audio assets: every sprite is drawn in code and
   every sound is synthesized with WebAudio. Decoration is seeded, so the
   world is identical on every visit.
   ============================================================================ */

// ------------------------------------------------------------------ canvas
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const VIEW_W = 1280, VIEW_H = 720;
const WORLD_W = 3600, WORLD_H = 2600;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);

// ------------------------------------------------------- deterministic RNG
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261224);
const rand = (a, b) => a + rng() * (b - a);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

// ------------------------------------------------------------- world layout
// Six landmarks joined by five roads. Coordinates are world pixels.
const LANDMARKS = [
  { id: 'village',    name: 'Emberbrook Village', x: 820,  y: 1680, icon: '⌂' },
  { id: 'windmill',   name: 'Old Windmill',       x: 1420, y: 1180, icon: '✦' },
  { id: 'ruins',      name: 'Sunken Ruins',       x: 780,  y: 560,  icon: '♜' },
  { id: 'lighthouse', name: 'Gullspire Lighthouse', x: 560, y: 2280, icon: '♟' },
  { id: 'castle',     name: 'Castle Aurelia',     x: 2820, y: 620,  icon: '♔' },
  { id: 'beacon',     name: 'Volcano Beacon',     x: 3120, y: 1960, icon: '▲' },
];
const landmark = (id) => LANDMARKS.find((l) => l.id === id);

// Roads are polylines; they give a speed bonus and carry the dashed route.
const ROADS = [
  [[820, 1680], [1080, 1500], [1420, 1180]],                       // village → windmill
  [[1420, 1180], [1180, 900], [900, 700], [780, 560]],             // windmill → ruins
  [[820, 1680], [700, 1980], [560, 2280]],                         // village → lighthouse
  [[1420, 1180], [1900, 1020], [2380, 820], [2820, 620]],          // windmill → castle
  [[2820, 620], [2980, 1100], [3060, 1560], [3120, 1960]],         // castle → beacon
  [[820, 1680], [1500, 1780], [2200, 1880], [2820, 1940], [3120, 1960]], // south road
  [[1420, 1180], [1750, 1500], [2200, 1880]],                      // meadow cut
];
const roadPoints = [];
for (const road of ROADS) {
  for (let i = 0; i < road.length - 1; i++) {
    const [ax, ay] = road[i], [bx, by] = road[i + 1];
    const steps = Math.ceil(dist(ax, ay, bx, by) / 26);
    for (let s = 0; s <= steps; s++) roadPoints.push([lerp(ax, bx, s / steps), lerp(ay, by, s / steps)]);
  }
}
function nearRoad(x, y, radius) {
  for (const [rx, ry] of roadPoints) if (Math.abs(rx - x) < radius && Math.abs(ry - y) < radius && dist(x, y, rx, ry) < radius) return true;
  return false;
}

// Biome regions painted onto the ground layer (cx, cy, rx, ry).
const BIOMES = [
  { name: 'Pine Forest',  cx: 700,  cy: 620,  rx: 780, ry: 620, fill: '#3f7046' },
  { name: 'Snowfield',    cx: 2950, cy: 430,  rx: 860, ry: 560, fill: '#e9f2f7' },
  { name: 'Sunscar Desert', cx: 2720, cy: 2050, rx: 980, ry: 660, fill: '#e8c67e' },
  { name: 'Emberbrook Meadow', cx: 1650, cy: 1500, rx: 1250, ry: 950, fill: '#7fb069' },
];
const LAKE = { cx: 430, cy: 2150, rx: 520, ry: 430 };        // Gullmere lake / coast
const POND = { cx: 2050, cy: 760, rx: 260, ry: 170 };        // meadow pond
const VOLCANO = { cx: 3260, cy: 2140, rx: 430, ry: 380 };
function inEllipse(x, y, e, pad = 0) {
  const dx = (x - e.cx) / (e.rx + pad), dy = (y - e.cy) / (e.ry + pad);
  return dx * dx + dy * dy < 1;
}
function biomeAt(x, y) {
  if (inEllipse(x, y, LAKE)) return 'lake';
  if (inEllipse(x, y, VOLCANO)) return 'volcano';
  if (y < 950 && x > 2250) return 'snow';
  if (x > 2150 && y > 1500) return 'desert';
  if (x < 1350 && y < 1150) return 'forest';
  return 'meadow';
}

// ------------------------------------------------------------ quest script
const QUESTS = [
  { title: 'A Village in Shadow', text: 'Talk to Elder Maren in Emberbrook Village', target: () => ({ x: 880, y: 1600, label: 'Elder Maren' }) },
  { title: 'Five Sun Shards', text: 'Collect the 5 sun shards at the landmarks', target: nextShardTarget },
  { title: 'The Keeper\'s Light', text: 'Deliver the shards to Keeper Wren at Gullspire Lighthouse', target: () => ({ x: 640, y: 2200, label: 'Keeper Wren' }) },
  { title: 'Slimes in the Ruins', text: 'Defeat 3 slimes haunting the Sunken Ruins', target: () => ({ x: 780, y: 560, label: 'Sunken Ruins' }) },
  { title: 'Ride for the Castle', text: 'Ride your horse to Castle Aurelia and report to Captain Ivo', target: () => ({ x: 2820, y: 760, label: 'Castle Aurelia' }) },
  { title: 'Light the Beacon', text: 'Climb the volcano shrine and light the Beacon of the Five Roads', target: () => ({ x: 3120, y: 1960, label: 'Volcano Beacon' }) },
];
const SHARD_SPOTS = [
  { x: 1420, y: 1050, where: 'Old Windmill' },
  { x: 700, y: 470, where: 'Sunken Ruins' },
  { x: 2380, y: 2050, where: 'Sunscar Desert oasis' },
  { x: 2620, y: 430, where: 'Snowfield pines' },
  { x: 980, y: 2050, where: 'Gullmere dock' },
];
function nextShardTarget() {
  const s = state.shards.find((sh) => !sh.taken);
  return s ? { x: s.x, y: s.y, label: 'Sun shard · ' + s.where } : { x: 640, y: 2200, label: 'Keeper Wren' };
}
const DIALOGUES = {
  elder: ['Elder Maren', 'The beacon went dark three nights ago, and the Five Roads feel longer already.', 'Gather the five sun shards scattered at our landmarks. Keeper Wren at Gullspire will know what to do. Take Biscuit, my horse — press E beside her to ride.'],
  keeper: ['Keeper Wren', 'Five shards, still warm from the sun. I\'ll set them in the lamp housing.', 'But slimes have nested in the Sunken Ruins and they\'re drinking the light. Clear three of them out, then ride for the castle.'],
  captain: ['Captain Ivo', 'You cleared the ruins? Then the road is ours again.', 'The shrine brazier waits on the volcano. Light it, and every road in the Vale will shine home.'],
  villager: ['Villager', 'Roads are faster than grass, and Biscuit is faster than both. Hold Shift to sprint, Space to dash.'],
  baker: ['Baker Sella', 'Coins along the roads, hearts in the grass — the Vale looks after travellers who look around.'],
  fisher: ['Fisher Tam', 'Gullmere\'s too deep to wade. Mind the shore, and say hello to Keeper Wren for me.'],
};

// ------------------------------------------------------------------- state
const state = {
  mode: 'title',            // title | play | pause | map | over | victory
  time: 0, dayT: 0.32,      // dayT 0..1, starts mid-morning
  quest: 0, coins: 0, kills: 0, startedAt: 0, finishedIn: 0,
  dialogue: null, toast: '', toastT: 0, muted: false, shot: 0,
  cam: { x: 820, y: 1680 },
  player: null, horse: null, npcs: [], enemies: [], pickups: [], shards: [],
  particles: [], floaters: [],
};
const keys = new Set();
let mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false };

function makePlayer() {
  return { x: 820, y: 1760, vx: 0, vy: 0, face: -Math.PI / 2, walk: 0, moving: false,
    hp: 100, maxHp: 100, stamina: 100, attackT: 0, dashT: 0, dashCd: 0, hurtT: 0, mounted: false, speedNow: 0 };
}
function makeHorse() {
  return { x: 950, y: 1800, vx: 0, vy: 0, face: Math.PI, gallop: 0, moving: false, name: 'Biscuit' };
}
function makeNpcs() {
  const defs = [
    { id: 'elder', name: 'Elder Maren', x: 880, y: 1600, home: [880, 1600], cloak: '#7b4b94', wander: 40, key: true },
    { id: 'keeper', name: 'Keeper Wren', x: 640, y: 2200, home: [640, 2200], cloak: '#2e6f8e', wander: 36, key: true },
    { id: 'captain', name: 'Captain Ivo', x: 2820, y: 780, home: [2820, 780], cloak: '#a63d40', wander: 30, key: true },
    { id: 'villager', name: 'Pip', x: 760, y: 1720, home: [760, 1720], cloak: '#3f7d4e', wander: 130 },
    { id: 'baker', name: 'Baker Sella', x: 900, y: 1740, home: [900, 1740], cloak: '#c97b3f', wander: 90 },
    { id: 'fisher', name: 'Fisher Tam', x: 980, y: 1980, home: [980, 1980], cloak: '#4a6fa5', wander: 70 },
    { id: 'villager', name: 'Noor', x: 1460, y: 1240, home: [1460, 1240], cloak: '#b5547d', wander: 110 },
    { id: 'villager', name: 'Fen', x: 2900, y: 820, home: [2900, 820], cloak: '#5d6e8c', wander: 120 },
  ];
  return defs.map((d) => ({ ...d, face: rand(0, TAU), walk: rand(0, 9), tx: d.x, ty: d.y, wait: rand(0, 3), moving: false }));
}
function makeEnemies() {
  const spots = [
    [720, 520, 'ruins'], [850, 600, 'ruins'], [760, 660, 'ruins'], [660, 600, 'ruins'],
    [1100, 700, 'forest'], [520, 900, 'forest'], [2450, 1900, 'desert'], [2650, 2250, 'desert'],
    [2700, 520, 'snow'], [1900, 1350, 'meadow'],
  ];
  const colors = { ruins: '#7ac74f', forest: '#4fae62', desert: '#e0a83e', snow: '#9fd4e8', meadow: '#8fce5a' };
  return spots.map(([x, y, kind]) => ({ x, y, homeX: x, homeY: y, kind, color: colors[kind],
    hp: 3, r: 24, hop: rand(0, 9), vx: 0, vy: 0, hurtT: 0, dead: false, touchCd: 0 }));
}
function makePickups() {
  const out = [];
  // Coins strung along the roads reward travelling the Five Roads.
  for (let i = 0; i < roadPoints.length; i += 7) {
    const [x, y] = roadPoints[i];
    out.push({ kind: 'coin', x: x + rand(-16, 16), y: y + rand(-16, 16), taken: false, bob: rand(0, 9) });
  }
  const hearts = [[1150, 1400], [900, 820], [2100, 1100], [2500, 1750], [2900, 1000], [700, 2050], [1700, 2050]];
  for (const [x, y] of hearts) out.push({ kind: 'heart', x, y, taken: false, bob: rand(0, 9) });
  return out;
}
function resetGame() {
  state.player = makePlayer();
  state.horse = makeHorse();
  state.npcs = makeNpcs();
  state.enemies = makeEnemies();
  state.pickups = makePickups();
  state.shards = SHARD_SPOTS.map((s) => ({ ...s, taken: false }));
  state.quest = 0; state.coins = 0; state.kills = 0;
  state.dialogue = null; state.particles = []; state.floaters = [];
  state.dayT = 0.32; state.startedAt = state.time;
  state.cam.x = state.player.x; state.cam.y = state.player.y;
}

// ------------------------------------------------- decoration & colliders
// Trees, rocks, cacti and flowers are placed once from the seeded RNG and
// kept clear of roads, water and landmark plazas.
const decor = [];       // {kind, x, y, s, hue}
const colliders = [];   // {x, y, r}
function clearOfWorld(x, y, margin) {
  if (x < 60 || y < 60 || x > WORLD_W - 60 || y > WORLD_H - 60) return false;
  if (inEllipse(x, y, LAKE, 30) || inEllipse(x, y, POND, 20)) return false;
  if (nearRoad(x, y, margin)) return false;
  for (const l of LANDMARKS) if (dist(x, y, l.x, l.y) < (l.id === 'village' ? 305 : 190)) return false;
  return true;
}
function scatterDecor() {
  let guard = 0;
  while (decor.length < 1150 && guard++ < 20000) {
    const x = rand(40, WORLD_W - 40), y = rand(40, WORLD_H - 40);
    const biome = biomeAt(x, y);
    if (biome === 'lake' || biome === 'volcano') continue;
    if (!clearOfWorld(x, y, 58)) continue;
    let kind;
    const r = rng();
    if (biome === 'forest') kind = r < 0.78 ? 'pine' : r < 0.9 ? 'oak' : 'rock';
    else if (biome === 'snow') kind = r < 0.66 ? 'snowpine' : r < 0.93 ? 'rock' : 'snowman';
    else if (biome === 'desert') kind = r < 0.34 ? 'cactus' : r < 0.55 ? 'rock' : r < 0.72 ? 'bones' : 'tuft';
    else kind = r < 0.3 ? 'oak' : r < 0.42 ? 'pine' : r < 0.78 ? 'flower' : r < 0.92 ? 'tuft' : 'rock';
    const d = { kind, x, y, s: rand(0.75, 1.35), hue: rng() };
    decor.push(d);
    if (['pine', 'oak', 'snowpine', 'cactus', 'rock'].includes(kind)) colliders.push({ x, y: y + 6, r: 13 * d.s });
  }
  // Building colliders (village houses, castle, lighthouse, windmill, shrine).
  const buildings = [[700, 1560, 62], [960, 1540, 58], [700, 1780, 56], [980, 1720, 50], [820, 1480, 54],
    [1420, 1180, 46], [560, 2280, 52], [2820, 620, 150], [3120, 1960, 60]];
  for (const [x, y, r] of buildings) colliders.push({ x, y, r });
  // Ruin pillars and volcano rocks.
  for (const [x, y] of [[680, 480], [880, 480], [680, 640], [880, 640], [780, 430]]) colliders.push({ x, y, r: 24 });
}
scatterDecor();

// ------------------------------------------------------- ground pre-render
// The whole 3600×2600 ground (biomes, lake, roads, fields, plazas) is painted
// once to an offscreen canvas; each frame blits only the visible window.
const ground = document.createElement('canvas');
ground.width = WORLD_W; ground.height = WORLD_H;
function paintGround() {
  const g = ground.getContext('2d');
  g.fillStyle = '#79a95c'; g.fillRect(0, 0, WORLD_W, WORLD_H);
  for (const b of [...BIOMES].reverse()) {
    for (const [scale, alpha] of [[1.08, 0.35], [1.0, 0.65], [0.92, 0.95]]) {
      g.globalAlpha = alpha; g.fillStyle = b.fill;
      g.beginPath(); g.ellipse(b.cx, b.cy, b.rx * scale, b.ry * scale, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }
  // Volcano cone with lava seams.
  const vg = g.createRadialGradient(VOLCANO.cx, VOLCANO.cy, 40, VOLCANO.cx, VOLCANO.cy, VOLCANO.rx);
  vg.addColorStop(0, '#4a3a3a'); vg.addColorStop(0.55, '#6b4a3f'); vg.addColorStop(1, 'rgba(107,74,63,0)');
  g.fillStyle = vg; g.beginPath(); g.ellipse(VOLCANO.cx, VOLCANO.cy, VOLCANO.rx, VOLCANO.ry, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,110,40,.75)'; g.lineWidth = 5; g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.4;
    g.beginPath(); g.moveTo(VOLCANO.cx + Math.cos(a) * 60, VOLCANO.cy + Math.sin(a) * 50);
    g.quadraticCurveTo(VOLCANO.cx + Math.cos(a + 0.3) * 200, VOLCANO.cy + Math.sin(a + 0.3) * 170,
      VOLCANO.cx + Math.cos(a) * 330, VOLCANO.cy + Math.sin(a) * 280); g.stroke();
  }
  // Ground speckle per biome for texture.
  for (let i = 0; i < 5200; i++) {
    const x = rng() * WORLD_W, y = rng() * WORLD_H, biome = biomeAt(x, y);
    if (biome === 'lake') continue;
    g.fillStyle = biome === 'snow' ? 'rgba(255,255,255,.5)'
      : biome === 'desert' ? 'rgba(190,150,80,.35)'
      : biome === 'forest' ? 'rgba(30,70,35,.30)' : 'rgba(60,110,50,.28)';
    g.beginPath(); g.ellipse(x, y, rand(4, 15), rand(2, 6), rng() * TAU, 0, TAU); g.fill();
  }
  // Crop fields near the village and windmill.
  const fields = [[1050, 1900, 300, 170, '#c9a84c'], [1080, 1020, 260, 150, '#a8bf5a'], [480, 1400, 220, 150, '#c9a84c']];
  for (const [x, y, w, h, col] of fields) {
    g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill();
    g.strokeStyle = 'rgba(120,90,30,.45)'; g.lineWidth = 4;
    for (let ry = y + 16; ry < y + h; ry += 22) { g.beginPath(); g.moveTo(x + 8, ry); g.lineTo(x + w - 8, ry); g.stroke(); }
  }
  // Lake and pond with sandy shores and wave arcs.
  for (const lake of [LAKE, POND]) {
    g.fillStyle = '#e8d8a8'; g.beginPath(); g.ellipse(lake.cx, lake.cy, lake.rx + 26, lake.ry + 22, 0, 0, TAU); g.fill();
    const wg = g.createRadialGradient(lake.cx - 120, lake.cy - 100, 60, lake.cx, lake.cy, lake.rx);
    wg.addColorStop(0, '#7fd0e8'); wg.addColorStop(1, '#2e7fb8');
    g.fillStyle = wg; g.beginPath(); g.ellipse(lake.cx, lake.cy, lake.rx, lake.ry, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const x = lake.cx + rand(-lake.rx * 0.8, lake.rx * 0.8), y = lake.cy + rand(-lake.ry * 0.8, lake.ry * 0.8);
      if (!inEllipse(x, y, lake, -40)) continue;
      g.beginPath(); g.arc(x, y, rand(10, 26), 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
  }
  // Desert oasis.
  g.fillStyle = '#57b8c9'; g.beginPath(); g.ellipse(2380, 2080, 95, 62, 0, 0, TAU); g.fill();
  g.strokeStyle = '#e8d8a8'; g.lineWidth = 10; g.stroke();
  // Roads: dark edge, warm dirt, pale centre dashes, wheel ruts.
  const strokeRoad = (width, style, dash) => {
    g.strokeStyle = style; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
    g.setLineDash(dash || []);
    for (const road of ROADS) {
      g.beginPath(); g.moveTo(road[0][0], road[0][1]);
      for (let i = 1; i < road.length; i++) g.lineTo(road[i][0], road[i][1]);
      g.stroke();
    }
    g.setLineDash([]);
  };
  strokeRoad(54, 'rgba(120,90,55,.55)');
  strokeRoad(44, '#d9b878');
  strokeRoad(36, '#e6cc92');
  strokeRoad(3, 'rgba(255,246,220,.8)', [26, 30]);
  // Plazas at each landmark.
  for (const l of LANDMARKS) {
    g.fillStyle = l.id === 'castle' ? '#cfd6dd' : l.id === 'beacon' ? '#5a4640' : '#e2cf9e';
    g.beginPath(); g.ellipse(l.x, l.y + 40, l.id === 'castle' ? 240 : 130, l.id === 'castle' ? 120 : 78, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(110,85,50,.35)'; g.lineWidth = 3; g.stroke();
  }
  // Village well, dock planks and fences are drawn with the buildings layer.
}
paintGround();

// Minimap ground: a tiny copy of the pre-rendered world.
const miniGround = document.createElement('canvas');
miniGround.width = 360; miniGround.height = 260;
miniGround.getContext('2d').drawImage(ground, 0, 0, 360, 260);

// ------------------------------------------------------------- WebAudio
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; } }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (!audioCtx || state.muted) return;
  const t0 = audioCtx.currentTime + (delay || 0);
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol || 0.12, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
const sfx = {
  coin: () => { tone(1180, 0.09, 'sine', 0.08); tone(1560, 0.14, 'sine', 0.07, null, 0.06); },
  shard: () => [880, 1174, 1568].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, null, i * 0.09)),
  heart: () => tone(660, 0.2, 'sine', 0.1, 990),
  swing: () => tone(520, 0.12, 'sawtooth', 0.035, 180),
  hit: () => tone(220, 0.12, 'square', 0.07, 90),
  hurt: () => tone(160, 0.2, 'square', 0.09, 80),
  quest: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.26, 'triangle', 0.11, null, i * 0.11)),
  neigh: () => tone(740, 0.28, 'sawtooth', 0.045, 420),
  dash: () => tone(300, 0.16, 'sine', 0.06, 720),
  talk: () => tone(440, 0.08, 'triangle', 0.06, 560),
  bird: () => { tone(rand(2100, 2600), 0.09, 'sine', 0.025, 3000); tone(2400, 0.08, 'sine', 0.02, 1900, 0.13); },
  victory: () => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.34, 'triangle', 0.12, null, i * 0.16)),
};

// ------------------------------------------------------------------- input
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  ensureAudio();
  if (e.repeat) return;
  keys.add(k);
  handleKeyPress(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * VIEW_W / r.width;
  mouse.y = (e.clientY - r.top) * VIEW_H / r.height;
});
canvas.addEventListener('mousedown', () => { ensureAudio(); mouse.down = true; if (state.mode === 'play') tryAttack(); });
window.addEventListener('mouseup', () => { mouse.down = false; });

function handleKeyPress(k) {
  if (k === 'n') { state.muted = !state.muted; toast(state.muted ? 'Sound off (N)' : 'Sound on (N)'); return; }
  if (state.mode === 'title') { if (k === 'enter' || k === ' ') startAdventure(); return; }
  if (state.mode === 'over' || state.mode === 'victory') { if (k === 'r' || k === 'enter') { resetGame(); state.mode = 'play'; } return; }
  if (k === 'p') { state.mode = state.mode === 'pause' ? 'play' : 'pause'; return; }
  if (state.mode === 'pause') return;
  if (k === 'm') { state.mode = state.mode === 'map' ? 'play' : 'map'; return; }
  if (state.mode === 'map') return;
  if (k === 'r') { resetGame(); state.mode = 'play'; toast('A new journey begins'); return; }
  if (state.dialogue) { if (k === 'e' || k === 'enter' || k === ' ') advanceDialogue(); return; }
  if (k === 'f') tryAttack();
  if (k === ' ') tryDash();
  if (k === 'e') tryInteract();
}
function startAdventure() { resetGame(); state.mode = 'play'; sfx.quest(); toast('Quest: talk to Elder Maren'); }
function toast(msg) { state.toast = msg; state.toastT = 3.4; }

// --------------------------------------------------------------- quest flow
function advanceQuest(next, msg) {
  state.quest = next;
  sfx.quest();
  toast(msg || ('Quest complete — ' + QUESTS[next].title));
  burst(state.player.x, state.player.y - 30, '#ffd95e', 26, 130);
}
function currentTarget() { return state.quest < QUESTS.length ? QUESTS[state.quest].target() : null; }

function openDialogue(id, onDone) {
  const lines = DIALOGUES[id];
  state.dialogue = { name: lines[0], lines: lines.slice(1), idx: 0, onDone };
  sfx.talk();
}
function advanceDialogue() {
  const d = state.dialogue;
  if (!d) return;
  d.idx++;
  sfx.talk();
  if (d.idx >= d.lines.length) { state.dialogue = null; if (d.onDone) d.onDone(); }
}

function tryInteract() {
  const p = state.player;
  // Beacon brazier finishes the final quest.
  if (state.quest === 5 && dist(p.x, p.y, 3120, 1960) < 130) { lightBeacon(); return; }
  // Talk to the nearest NPC in reach.
  let best = null, bestD = 92;
  for (const npc of state.npcs) { const d = dist(p.x, p.y, npc.x, npc.y); if (d < bestD) { bestD = d; best = npc; } }
  if (best && !p.mounted) {
    best.face = angleTo(best.x, best.y, p.x, p.y);
    if (best.id === 'elder' && state.quest === 0) openDialogue('elder', () => advanceQuest(1, 'New quest: collect the 5 sun shards'));
    else if (best.id === 'keeper' && state.quest === 2) openDialogue('keeper', () => advanceQuest(3, 'New quest: defeat 3 slimes in the ruins'));
    else if (best.id === 'captain' && state.quest === 4) openDialogue('captain', () => advanceQuest(5, 'Final quest: light the volcano beacon'));
    else openDialogue(best.id);
    return;
  }
  // Mount or dismount Biscuit.
  if (p.mounted) {
    p.mounted = false;
    p.x = state.horse.x + Math.cos(state.horse.face + Math.PI / 2) * 44;
    p.y = state.horse.y + Math.sin(state.horse.face + Math.PI / 2) * 44;
    toast('You dismount. Biscuit waits here.');
  } else if (dist(p.x, p.y, state.horse.x, state.horse.y) < 96) {
    p.mounted = true; sfx.neigh();
    toast('Riding Biscuit — roads are fastest. E to dismount.');
  }
}
function lightBeacon() {
  state.quest = 6;
  state.finishedIn = Math.max(1, Math.round(state.time - state.startedAt));
  state.mode = 'victory';
  sfx.victory();
  for (let i = 0; i < 5; i++) burst(3120 + rand(-120, 120), 1880 + rand(-60, 60), pick(['#ffd95e', '#ff9e4f', '#fff3c4']), 30, 220);
}
function tryAttack() {
  const p = state.player;
  if (state.dialogue || p.attackT > 0.12) return;
  p.attackT = 0.32;
  sfx.swing();
  const reach = p.mounted ? 96 : 82;
  for (const e of state.enemies) {
    if (e.dead) continue;
    const d = dist(p.x, p.y, e.x, e.y);
    const ang = Math.abs(((angleTo(p.x, p.y, e.x, e.y) - p.face + Math.PI * 3) % TAU) - Math.PI);
    if (d < reach + e.r && ang < 1.15) damageEnemy(e);
  }
}
function damageEnemy(e) {
  e.hp--; e.hurtT = 0.25;
  const p = state.player;
  e.vx += Math.cos(angleTo(p.x, p.y, e.x, e.y)) * 260;
  e.vy += Math.sin(angleTo(p.x, p.y, e.x, e.y)) * 260;
  burst(e.x, e.y - 14, e.color, 12, 110);
  sfx.hit();
  if (e.hp <= 0) {
    e.dead = true; state.kills++;
    burst(e.x, e.y - 14, '#c8f7a0', 26, 170);
    addFloater(e.x, e.y - 44, 'Slime defeated!', '#dfffc8');
    if (rng() < 0.6) state.pickups.push({ kind: 'heart', x: e.x, y: e.y, taken: false, bob: 0 });
    if (state.quest === 3 && state.kills >= 3) advanceQuest(4, 'Ruins cleared — ride for Castle Aurelia');
    else if (state.quest === 3) toast('Slimes defeated: ' + state.kills + ' / 3');
  }
}
function tryDash() {
  const p = state.player;
  if (p.mounted || p.dashCd > 0 || state.dialogue) return;
  p.dashT = 0.22; p.dashCd = 0.9; sfx.dash();
  burst(p.x, p.y, 'rgba(255,255,255,.8)', 8, 60);
}

// ---------------------------------------------------------------- particles
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, v = rand(0.25, 1) * (speed || 120);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rand(0.4, 0.95), t: 0, color, r: rand(2, 5) });
  }
}
function addFloater(x, y, text, color) { state.floaters.push({ x, y, text, color, t: 0 }); }

// ------------------------------------------------------------------- update
function collide(x, y, r) {
  // Returns a pushed-out position against building/tree colliders and water.
  let px = clamp(x, 46, WORLD_W - 46), py = clamp(y, 46, WORLD_H - 46);
  for (const c of colliders) {
    const d = dist(px, py, c.x, c.y), min = c.r + r * 0.55;
    if (d > 0.01 && d < min) { px = c.x + (px - c.x) / d * min; py = c.y + (py - c.y) / d * min; }
  }
  for (const lake of [LAKE, POND]) {
    if (inEllipse(px, py, lake, -14)) {
      // Slide back toward shore along the gradient.
      const a = angleTo(lake.cx, lake.cy, px, py);
      px += Math.cos(a) * 7; py += Math.sin(a) * 7;
    }
  }
  return [px, py];
}

let birdTimer = 4;
function update(dt) {
  state.time += dt;
  if (state.toastT > 0) state.toastT -= dt;
  updateParticles(dt);
  if (state.mode !== 'play') { updateAmbient(dt); return; }
  state.dayT = (state.dayT + dt / 240) % 1;   // a full day every four minutes
  birdTimer -= dt;
  if (birdTimer < 0) { birdTimer = rand(5, 11); if (state.dayT > 0.22 && state.dayT < 0.72) sfx.bird(); }
  updatePlayer(dt);
  updateNpcs(dt);
  updateEnemies(dt);
  updatePickups(dt);
  updateAmbient(dt);
  // Camera follows with a gentle look-ahead.
  const p = state.player;
  state.cam.x = lerp(state.cam.x, p.x + p.vx * 0.22, 1 - Math.pow(0.0015, dt));
  state.cam.y = lerp(state.cam.y, p.y + p.vy * 0.22, 1 - Math.pow(0.0015, dt));
  state.cam.x = clamp(state.cam.x, VIEW_W / 2, WORLD_W - VIEW_W / 2);
  state.cam.y = clamp(state.cam.y, VIEW_H / 2, WORLD_H - VIEW_H / 2);
}

function updatePlayer(dt) {
  const p = state.player, h = state.horse;
  let ix = 0, iy = 0;
  if (!state.dialogue) {
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iy += 1;
  }
  const len = Math.hypot(ix, iy) || 1;
  ix /= len; iy /= len;
  p.moving = (ix !== 0 || iy !== 0);
  const onRoad = nearRoad(p.x, p.y, 34);
  const sprinting = keys.has('shift') && p.stamina > 1 && p.moving;
  let speed;
  if (p.mounted) speed = (sprinting ? 520 : 395) * (onRoad ? 1.22 : 0.82);
  else speed = (sprinting ? 330 : 215) * (onRoad ? 1.14 : 1);
  if (biomeAt(p.x, p.y) === 'snow' && !onRoad) speed *= 0.85;
  if (p.dashT > 0) { speed = 760; ix = Math.cos(p.face); iy = Math.sin(p.face); p.moving = true; }
  if (sprinting && !p.mounted) p.stamina = Math.max(0, p.stamina - 26 * dt);
  else p.stamina = Math.min(100, p.stamina + (p.mounted ? 20 : 15) * dt);
  p.dashT = Math.max(0, p.dashT - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.attackT = Math.max(0, p.attackT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  const accel = p.mounted ? 5.5 : 11;
  p.vx = lerp(p.vx, ix * speed, 1 - Math.pow(0.5, dt * accel));
  p.vy = lerp(p.vy, iy * speed, 1 - Math.pow(0.5, dt * accel));
  p.speedNow = Math.hypot(p.vx, p.vy);
  if (p.moving) {
    const targetFace = Math.atan2(iy, ix);
    let diff = ((targetFace - p.face + Math.PI * 3) % TAU) - Math.PI;
    p.face += diff * Math.min(1, dt * (p.mounted ? 6 : 14));
    p.walk += dt * (p.mounted ? 11 : p.speedNow / 26);
  }
  const [nx, ny] = collide(p.x + p.vx * dt, p.y + p.vy * dt, p.mounted ? 30 : 20);
  p.x = nx; p.y = ny;
  if (p.mounted) {
    h.x = p.x; h.y = p.y; h.face = p.face; h.moving = p.speedNow > 30;
    h.gallop += dt * p.speedNow / 34;
    if (h.moving && rng() < dt * 22) {
      state.particles.push({ x: h.x - Math.cos(h.face) * 34, y: h.y + 16, vx: rand(-24, 24), vy: rand(-38, -8),
        life: rand(0.35, 0.7), t: 0, color: 'rgba(220,195,150,.75)', r: rand(3, 7) });
    }
  }
  // Quest arrival checks that need no dialogue.
  if (state.quest === 5 && dist(p.x, p.y, 3120, 1960) < 120 && !state.toastT) toast('Press E to light the beacon');
}

function updateNpcs(dt) {
  for (const npc of state.npcs) {
    const dHome = dist(npc.x, npc.y, npc.home[0], npc.home[1]);
    npc.wait -= dt;
    if (npc.wait <= 0) {
      npc.wait = rand(2.5, 6);
      npc.tx = npc.home[0] + rand(-npc.wander, npc.wander);
      npc.ty = npc.home[1] + rand(-npc.wander, npc.wander);
    }
    const d = dist(npc.x, npc.y, npc.tx, npc.ty);
    npc.moving = d > 8 && dHome < npc.wander + 90;
    if (npc.moving) {
      const a = angleTo(npc.x, npc.y, npc.tx, npc.ty);
      npc.face = a; npc.walk += dt * 7;
      npc.x += Math.cos(a) * 52 * dt; npc.y += Math.sin(a) * 52 * dt;
    }
  }
}

function updateEnemies(dt) {
  const p = state.player;
  for (const e of state.enemies) {
    if (e.dead) continue;
    e.hop += dt * 6; e.hurtT = Math.max(0, e.hurtT - dt); e.touchCd = Math.max(0, e.touchCd - dt);
    const d = dist(e.x, e.y, p.x, p.y);
    let mx = 0, my = 0;
    if (d < 340 && !state.dialogue) { const a = angleTo(e.x, e.y, p.x, p.y); mx = Math.cos(a); my = Math.sin(a); }
    else if (dist(e.x, e.y, e.homeX, e.homeY) > 60) { const a = angleTo(e.x, e.y, e.homeX, e.homeY); mx = Math.cos(a) * 0.5; my = Math.sin(a) * 0.5; }
    const hopBoost = 0.55 + 0.45 * Math.abs(Math.sin(e.hop));
    e.vx = lerp(e.vx, mx * 118 * hopBoost, 1 - Math.pow(0.5, dt * 4));
    e.vy = lerp(e.vy, my * 118 * hopBoost, 1 - Math.pow(0.5, dt * 4));
    const [nx, ny] = collide(e.x + e.vx * dt, e.y + e.vy * dt, e.r);
    e.x = nx; e.y = ny;
    if (d < e.r + 24 && e.touchCd <= 0 && p.hurtT <= 0) {
      e.touchCd = 0.9; p.hurtT = 0.7;
      p.hp = Math.max(0, p.hp - (p.mounted ? 6 : 11));
      sfx.hurt(); burst(p.x, p.y - 24, '#ff8f8f', 10, 100);
      addFloater(p.x, p.y - 56, '-' + (p.mounted ? 6 : 11) + ' HP', '#ffb3b3');
      if (p.hp <= 0) { state.mode = 'over'; }
    }
  }
}

function updatePickups(dt) {
  const p = state.player;
  const reach = p.mounted ? 58 : 42;
  for (const item of state.pickups) {
    if (item.taken) continue;
    if (dist(p.x, p.y, item.x, item.y) < reach) {
      if (item.kind === 'coin') { item.taken = true; state.coins++; sfx.coin(); addFloater(item.x, item.y - 26, '+1 coin', '#ffe9a3'); }
      else if (p.hp < p.maxHp) {
        item.taken = true; p.hp = Math.min(p.maxHp, p.hp + 26); sfx.heart();
        addFloater(item.x, item.y - 26, '+26 HP', '#ffc4d1'); burst(item.x, item.y, '#ff9eb5', 12, 90);
      }
    }
  }
  if (state.quest >= 1) {
    for (const s of state.shards) {
      if (!s.taken && dist(p.x, p.y, s.x, s.y) < 54) {
        s.taken = true; sfx.shard();
        const got = state.shards.filter((sh) => sh.taken).length;
        burst(s.x, s.y - 20, '#ffd95e', 30, 170);
        addFloater(s.x, s.y - 52, 'Sun shard ' + got + ' / 5', '#ffe9a3');
        if (state.quest === 1 && got >= 5) advanceQuest(2, 'All shards found — deliver them to Keeper Wren');
        else toast('Sun shards: ' + got + ' / 5');
      }
    }
  }
}

function updateParticles(dt) {
  for (const pt of state.particles) { pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 130 * dt; }
  state.particles = state.particles.filter((pt) => pt.t < pt.life);
  for (const f of state.floaters) { f.t += dt; f.y -= 34 * dt; }
  state.floaters = state.floaters.filter((f) => f.t < 1.5);
}

// Drifting leaves by day, fireflies after dark, always a little wind.
const ambient = [];
for (let i = 0; i < 70; i++) ambient.push({ x: rng() * VIEW_W, y: rng() * VIEW_H, s: rand(0.5, 1.4), ph: rand(0, TAU) });
function updateAmbient(dt) {
  for (const a of ambient) {
    a.x += (14 + Math.sin(state.time * 0.7 + a.ph) * 12) * dt * a.s;
    a.y += Math.cos(state.time * 0.9 + a.ph) * 10 * dt;
    if (a.x > VIEW_W + 20) { a.x = -20; a.y = rng() * VIEW_H; }
    if (a.y < -20) a.y = VIEW_H + 20; if (a.y > VIEW_H + 20) a.y = -20;
  }
}
function darkness() {
  // 0 at noon, up to 0.52 deep night; dayT 0.25 sunrise, 0.75 sunset.
  const sun = Math.sin((state.dayT - 0.25) / 0.5 * Math.PI);
  return clamp(0.52 - Math.max(0, sun) * 0.62, 0, 0.52);
}

// ------------------------------------------------------------------ drawing
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function shadow(x, y, rx, ry, alpha) {
  ctx.fillStyle = 'rgba(20,40,25,' + (alpha || 0.22) + ')';
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
}
function label(x, y, text, size, color) {
  ctx.font = '700 ' + (size || 17) + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = 'rgba(24,36,28,.62)'; rr(x - w / 2, y - (size || 17) - 7, w, (size || 17) + 13, 9); ctx.fill();
  ctx.fillStyle = color || '#fff7dd'; ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

// ---------------------------------------------------------- building painters
function drawHouse(x, y, w, roof, wall) {
  shadow(x, y + 8, w * 0.62, 20, 0.25);
  ctx.fillStyle = wall; rr(x - w / 2, y - 58, w, 66, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,35,.5)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = roof;
  ctx.beginPath(); ctx.moveTo(x - w / 2 - 14, y - 52); ctx.lineTo(x, y - 108); ctx.lineTo(x + w / 2 + 14, y - 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  ctx.beginPath(); ctx.moveTo(x, y - 108); ctx.lineTo(x + w / 2 + 14, y - 52); ctx.lineTo(x, y - 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6b4630'; rr(x - 13, y - 40, 26, 48, 9); ctx.fill();
  ctx.fillStyle = '#ffd95e'; ctx.beginPath(); ctx.arc(x + 7, y - 16, 3, 0, TAU); ctx.fill();
  for (const wx of [x - w / 2 + 20, x + w / 2 - 20]) {
    ctx.fillStyle = darkness() > 0.18 ? '#ffe9a3' : '#bfe3ef';
    rr(wx - 10, y - 42, 20, 22, 4); ctx.fill();
    ctx.strokeStyle = '#6b4630'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, y - 42); ctx.lineTo(wx, y - 20); ctx.stroke();
  }
  ctx.fillStyle = '#8a8f96'; rr(x + w / 4, y - 104, 16, 30, 3); ctx.fill();
}
function drawCastle(x, y) {
  shadow(x, y + 66, 250, 42, 0.28);
  ctx.fillStyle = '#aeb9c4'; rr(x - 190, y - 60, 380, 130, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(70,85,100,.55)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(90,105,120,.35)';
  for (let i = 0; i < 9; i++) ctx.fillRect(x - 180 + i * 42, y - 78, 26, 22);
  const tower = (tx, h, r) => {
    ctx.fillStyle = '#c3cedb'; rr(tx - r, y - h, r * 2, h + 70, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(70,85,100,.5)'; ctx.stroke();
    ctx.fillStyle = '#4a6fa5';
    ctx.beginPath(); ctx.moveTo(tx - r - 12, y - h + 6); ctx.lineTo(tx, y - h - 74); ctx.lineTo(tx + r + 12, y - h + 6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d9b878'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(tx, y - h - 74); ctx.lineTo(tx, y - h - 104); ctx.stroke();
    const wave = Math.sin(state.time * 4 + tx) * 5;
    ctx.fillStyle = '#e0a83e';
    ctx.beginPath(); ctx.moveTo(tx, y - h - 104); ctx.lineTo(tx + 34, y - h - 96 + wave); ctx.lineTo(tx, y - h - 86); ctx.closePath(); ctx.fill();
    ctx.fillStyle = darkness() > 0.18 ? '#ffe9a3' : '#33475e';
    rr(tx - 8, y - h + 34, 16, 26, 7); ctx.fill();
  };
  tower(x - 185, 190, 44); tower(x + 185, 190, 44); tower(x, 270, 58);
  // Gate, banners and steps.
  ctx.fillStyle = '#5a4632'; rr(x - 42, y - 8, 84, 78, 36); ctx.fill();
  ctx.strokeStyle = '#d9b878'; ctx.lineWidth = 5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 70); ctx.stroke();
  for (const bx of [x - 110, x + 110]) {
    ctx.fillStyle = '#a63d40'; rr(bx - 17, y - 52, 34, 86, 5); ctx.fill();
    ctx.fillStyle = '#ffd95e'; ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.fillText('☀', bx, y - 8); ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#d7dee6'; rr(x - 90, y + 70, 180, 16, 6); ctx.fill();
}
function drawLighthouse(x, y) {
  shadow(x, y + 10, 84, 22, 0.28);
  const bands = ['#f4f1e8', '#d94f4f', '#f4f1e8', '#d94f4f', '#f4f1e8'];
  bands.forEach((col, i) => {
    const wTop = 34 - i * 2.5, wBot = 38 - i * 2.5, top = y - 210 + i * 44;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(x - wBot, top + 44); ctx.lineTo(x - wTop, top); ctx.lineTo(x + wTop, top); ctx.lineTo(x + wBot, top + 44); ctx.closePath(); ctx.fill();
  });
  ctx.strokeStyle = 'rgba(90,60,50,.4)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x - 38, y + 10); ctx.lineTo(x - 22, y - 210); ctx.moveTo(x + 38, y + 10); ctx.lineTo(x + 22, y - 210); ctx.stroke();
  ctx.fillStyle = '#33475e'; rr(x - 36, y - 238, 72, 30, 8); ctx.fill();
  const lit = state.quest >= 3 || darkness() > 0.15;
  ctx.fillStyle = lit ? '#ffe9a3' : '#bfe3ef'; rr(x - 17, y - 232, 34, 20, 5); ctx.fill();
  if (lit) {
    const glow = ctx.createRadialGradient(x, y - 222, 6, x, y - 222, 150);
    glow.addColorStop(0, 'rgba(255,233,163,.55)'); glow.addColorStop(1, 'rgba(255,233,163,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y - 222, 150, 0, TAU); ctx.fill();
    const beamA = state.time * 0.45;
    ctx.fillStyle = 'rgba(255,240,180,.16)';
    ctx.beginPath(); ctx.moveTo(x, y - 222);
    ctx.lineTo(x + Math.cos(beamA - 0.13) * 430, y - 222 + Math.sin(beamA - 0.13) * 430);
    ctx.lineTo(x + Math.cos(beamA + 0.13) * 430, y - 222 + Math.sin(beamA + 0.13) * 430);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#d94f4f';
  ctx.beginPath(); ctx.moveTo(x - 44, y - 238); ctx.lineTo(x, y - 282); ctx.lineTo(x + 44, y - 238); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5a4632'; rr(x - 13, y - 38, 26, 48, 10); ctx.fill();
  drawHouse(x + 128, y + 6, 96, '#2e6f8e', '#f7ecd2');
}
function drawWindmill(x, y) {
  shadow(x, y + 10, 78, 22, 0.26);
  ctx.fillStyle = '#e8dcc2';
  ctx.beginPath(); ctx.moveTo(x - 46, y + 8); ctx.lineTo(x - 30, y - 150); ctx.lineTo(x + 30, y - 150); ctx.lineTo(x + 46, y + 8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(110,85,50,.5)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#8a5a3b';
  ctx.beginPath(); ctx.moveTo(x - 40, y - 146); ctx.lineTo(x, y - 196); ctx.lineTo(x + 40, y - 146); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6b4630'; rr(x - 13, y - 40, 26, 48, 9); ctx.fill();
  ctx.fillStyle = darkness() > 0.18 ? '#ffe9a3' : '#bfe3ef'; rr(x - 10, y - 112, 20, 24, 5); ctx.fill();
  // Four lattice sails turning in the meadow wind.
  const rot = state.time * 0.55;
  ctx.save(); ctx.translate(x, y - 158); ctx.rotate(rot);
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 2);
    ctx.fillStyle = 'rgba(250,244,224,.94)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(14, -118); ctx.lineTo(46, -104); ctx.lineTo(18, -8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a5a3b'; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, -34); ctx.lineTo(34, -30); ctx.moveTo(8, -70); ctx.lineTo(40, -66); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#6b4630'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawRuins(x, y) {
  shadow(x, y + 30, 170, 34, 0.2);
  ctx.fillStyle = 'rgba(150,155,140,.5)';
  ctx.beginPath(); ctx.ellipse(x, y + 16, 175, 74, 0, 0, TAU); ctx.fill();
  const pillar = (px, py, h, broken) => {
    shadow(px, py + 6, 30, 10, 0.25);
    ctx.fillStyle = '#cfc9b4'; rr(px - 17, py - h, 34, h, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(100,95,75,.55)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px - 8, py - h + 8); ctx.lineTo(px - 8, py - 8);
    ctx.moveTo(px + 8, py - h + 8); ctx.lineTo(px + 8, py - 8); ctx.stroke();
    ctx.fillStyle = '#b8b198'; rr(px - 23, py - h - 12, 46, 15, 4); ctx.fill();
    if (!broken) { ctx.fillStyle = '#7fae5a'; ctx.beginPath(); ctx.ellipse(px + 12, py - h - 14, 16, 7, 0.4, 0, TAU); ctx.fill(); }
  };
  pillar(x - 100, y - 60, 128); pillar(x + 100, y - 60, 128);
  pillar(x - 100, y + 80, 84, true); pillar(x + 100, y + 80, 108);
  pillar(x, y - 110, 66, true);
  ctx.fillStyle = '#c4bda4'; rr(x - 128, y - 204, 256, 24, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(100,95,75,.55)'; ctx.stroke();
  // Fallen statue head and scattered blocks.
  ctx.fillStyle = '#cfc9b4'; ctx.beginPath(); ctx.arc(x + 52, y + 44, 24, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8a8468';
  ctx.beginPath(); ctx.arc(x + 44, y + 40, 3.5, 0, TAU); ctx.arc(x + 60, y + 40, 3.5, 0, TAU); ctx.fill();
  ctx.fillRect(x - 70, y + 52, 44, 22); ctx.fillRect(x - 30, y + 66, 34, 18);
}
function drawBeacon(x, y) {
  shadow(x, y + 16, 110, 28, 0.3);
  ctx.fillStyle = '#5a4640';
  ctx.beginPath(); ctx.moveTo(x - 96, y + 18); ctx.lineTo(x - 52, y - 86); ctx.lineTo(x + 52, y - 86); ctx.lineTo(x + 96, y + 18); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,140,60,.5)'; ctx.lineWidth = 3; ctx.stroke();
  for (const px of [x - 78, x + 78]) {
    ctx.fillStyle = '#4a3a3a'; rr(px - 13, y - 128, 26, 128, 6); ctx.fill();
    ctx.fillStyle = '#ff9e4f'; ctx.beginPath(); ctx.arc(px, y - 138, 10 + Math.sin(state.time * 6 + px) * 2, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#3d2f2c'; rr(x - 44, y - 118, 88, 34, 10); ctx.fill();
  const lit = state.quest >= 6;
  const flame = lit ? 1 : 0.32;
  for (let i = 0; i < 3; i++) {
    const fx = x + (i - 1) * 20, fh = (52 + Math.sin(state.time * 7 + i * 2) * 10) * flame;
    ctx.fillStyle = ['#ff7a2f', '#ffa53e', '#ffd95e'][i];
    ctx.beginPath(); ctx.moveTo(fx - 15, y - 112);
    ctx.quadraticCurveTo(fx - 6, y - 112 - fh * 0.6, fx, y - 112 - fh);
    ctx.quadraticCurveTo(fx + 8, y - 112 - fh * 0.55, fx + 15, y - 112); ctx.closePath(); ctx.fill();
  }
  if (lit) {
    const beam = ctx.createLinearGradient(x, y - 160, x, y - 720);
    beam.addColorStop(0, 'rgba(255,220,120,.5)'); beam.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = beam; ctx.fillRect(x - 15, y - 720, 30, 560);
  }
}
function drawVillageExtras() {
  // Well, market stalls, fences and lamp posts around Emberbrook.
  const well = [820, 1660];
  shadow(well[0], well[1] + 8, 44, 14, 0.25);
  ctx.fillStyle = '#9aa3ab'; ctx.beginPath(); ctx.ellipse(well[0], well[1], 38, 24, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3d7ea6'; ctx.beginPath(); ctx.ellipse(well[0], well[1] - 3, 28, 16, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#6b4630'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(well[0] - 36, well[1]); ctx.lineTo(well[0] - 36, well[1] - 62);
  ctx.moveTo(well[0] + 36, well[1]); ctx.lineTo(well[0] + 36, well[1] - 62); ctx.stroke();
  ctx.fillStyle = '#b5543f';
  ctx.beginPath(); ctx.moveTo(well[0] - 50, well[1] - 58); ctx.lineTo(well[0], well[1] - 92); ctx.lineTo(well[0] + 50, well[1] - 58); ctx.closePath(); ctx.fill();
  const stall = (x, y, col) => {
    shadow(x, y + 8, 62, 16, 0.22);
    ctx.fillStyle = '#8a5a3b'; rr(x - 52, y - 26, 104, 34, 5); ctx.fill();
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#f7ecd2' : col; ctx.fillRect(x - 58 + i * 24, y - 74, 24, 30); }
    ctx.fillStyle = '#e0a83e';
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x - 38 + i * 16, y - 20, 7, 0, TAU); ctx.fill(); }
  };
  stall(660, 1640, '#a63d40'); stall(1000, 1620, '#2e6f8e');
  // Stable where Biscuit waits.
  ctx.fillStyle = '#8a5a3b'; rr(1010, 1760, 150, 90, 6); ctx.fill();
  ctx.fillStyle = '#6b4630';
  ctx.beginPath(); ctx.moveTo(998, 1764); ctx.lineTo(1085, 1706); ctx.lineTo(1172, 1764); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4a3423'; rr(1040, 1796, 44, 54, 5); ctx.fill(); rr(1106, 1796, 34, 54, 5); ctx.fill();
  ctx.fillStyle = '#e6cc92'; ctx.beginPath(); ctx.ellipse(1085, 1862, 56, 13, 0, 0, TAU); ctx.fill();
  // Dock on Gullmere with a little boat.
  ctx.fillStyle = '#8a5a3b';
  for (let i = 0; i < 7; i++) ctx.fillRect(930 + i * 4, 2026 + i * 3, 15, 74);
  ctx.fillStyle = '#a63d40';
  ctx.beginPath(); ctx.moveTo(884, 2130); ctx.lineTo(952, 2130); ctx.lineTo(934, 2156); ctx.lineTo(900, 2156); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6b4630'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(918, 2130); ctx.lineTo(918, 2068); ctx.stroke();
  ctx.fillStyle = '#f7ecd2';
  ctx.beginPath(); ctx.moveTo(918, 2072); ctx.lineTo(918, 2124); ctx.lineTo(948, 2124); ctx.closePath(); ctx.fill();
}
function drawLandmarkBuildings() {
  drawHouse(700, 1560, 128, '#b5543f', '#f7ecd2');
  drawHouse(960, 1540, 118, '#3f7d4e', '#fdf6e0');
  drawHouse(700, 1780, 112, '#2e6f8e', '#f7ecd2');
  drawHouse(980, 1720, 100, '#c97b3f', '#fdf6e0');
  drawHouse(820, 1480, 108, '#7b4b94', '#f7ecd2');
  drawVillageExtras();
  drawWindmill(1420, 1180);
  drawRuins(780, 560);
  drawLighthouse(560, 2280);
  drawCastle(2820, 620);
  drawBeacon(3120, 1960);
  // Signposts where the roads part.
  for (const [x, y] of [[880, 1620], [1470, 1130], [610, 2220], [2870, 720], [3060, 1900]]) {
    ctx.fillStyle = '#6b4630'; ctx.fillRect(x - 3, y - 46, 6, 46);
    ctx.fillStyle = '#a87c4f'; rr(x - 26, y - 62, 52, 18, 4); ctx.fill();
    ctx.fillStyle = '#fff7dd'; ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✦', x, y - 49); ctx.textAlign = 'left';
  }
}

// ------------------------------------------------------------- decor painters
function drawDecor(d) {
  const { x, y, s } = d;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (d.kind === 'pine' || d.kind === 'snowpine') {
    shadow(4, 6, 30, 10, 0.22);
    ctx.fillStyle = '#6b4630'; ctx.fillRect(-4, -16, 8, 20);
    const greens = d.kind === 'pine' ? ['#2e5d3a', '#38734a', '#44875a'] : ['#3a6b5c', '#4a8271', '#5c9a87'];
    greens.forEach((col, i) => {
      const w = 40 - i * 10, top = -92 + i * 26;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(-w, top + 44); ctx.lineTo(0, top); ctx.lineTo(w, top + 44); ctx.closePath(); ctx.fill();
      if (d.kind === 'snowpine') {
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.moveTo(-w * 0.45, top + 22); ctx.lineTo(0, top); ctx.lineTo(w * 0.45, top + 22); ctx.closePath(); ctx.fill();
      }
    });
  } else if (d.kind === 'oak') {
    shadow(5, 7, 38, 12, 0.22);
    ctx.fillStyle = '#7a5138'; ctx.fillRect(-5, -30, 10, 36);
    const cols = ['#4a8a4f', '#5da35f', '#74b86a'];
    cols.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc((i - 1) * 20, -56 - (i === 1 ? 14 : 0), 30 - i * 3, 0, TAU); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    ctx.beginPath(); ctx.arc(-12, -74, 15, 0, TAU); ctx.fill();
    if (d.hue > 0.6) { ctx.fillStyle = '#e2604f'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(-24 + i * 12, -48 - (i % 2) * 16, 3.5, 0, TAU); ctx.fill(); } }
  } else if (d.kind === 'cactus') {
    shadow(4, 6, 22, 8, 0.2);
    ctx.fillStyle = '#4a8a5c';
    rr(-9, -62, 18, 66, 9); ctx.fill(); rr(-28, -44, 13, 30, 6); ctx.fill(); rr(15, -52, 13, 34, 6); ctx.fill();
    ctx.fillRect(-28, -20, 20, 10); ctx.fillRect(8, -24, 20, 10);
    ctx.fillStyle = '#e87fa8'; ctx.beginPath(); ctx.arc(0, -66, 6, 0, TAU); ctx.fill();
  } else if (d.kind === 'rock') {
    shadow(3, 5, 26, 9, 0.2);
    ctx.fillStyle = '#9aa3ab';
    ctx.beginPath(); ctx.moveTo(-26, 4); ctx.lineTo(-14, -20); ctx.lineTo(8, -27); ctx.lineTo(26, -6); ctx.lineTo(22, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.beginPath(); ctx.moveTo(-14, -20); ctx.lineTo(8, -27); ctx.lineTo(14, -12); ctx.lineTo(-6, -8); ctx.closePath(); ctx.fill();
  } else if (d.kind === 'flower') {
    const cols = ['#f2f0f7', '#ffd95e', '#f29ec4', '#b79ced'];
    for (let i = 0; i < 5; i++) {
      const fx = (d.hue * 37 + i * 13) % 34 - 17, fy = (i * 11) % 16 - 8;
      ctx.strokeStyle = '#4a8a4f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(fx, fy + 6); ctx.lineTo(fx, fy - 4); ctx.stroke();
      ctx.fillStyle = cols[(i + Math.floor(d.hue * 4)) % 4];
      for (let p = 0; p < 5; p++) { ctx.beginPath(); ctx.arc(fx + Math.cos(p * TAU / 5) * 4, fy - 6 + Math.sin(p * TAU / 5) * 4, 3.4, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#e0a83e'; ctx.beginPath(); ctx.arc(fx, fy - 6, 2.6, 0, TAU); ctx.fill();
    }
  } else if (d.kind === 'tuft') {
    ctx.strokeStyle = biomeAt(x, y) === 'desert' ? '#c9a84c' : '#5da35f'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 4, 4); ctx.quadraticCurveTo(i * 6, -8, i * 8, -15 - Math.abs(i)); ctx.stroke(); }
  } else if (d.kind === 'bones') {
    ctx.strokeStyle = '#f0e8d4'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-18 + i * 12, 2, 13, Math.PI, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-26, 4); ctx.lineTo(30, 4); ctx.stroke();
  } else if (d.kind === 'snowman') {
    shadow(3, 5, 22, 8, 0.18);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -12, 17, 0, TAU); ctx.arc(0, -38, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = '#33475e';
    ctx.beginPath(); ctx.arc(-4, -41, 2, 0, TAU); ctx.arc(4, -41, 2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e07a2f';
    ctx.beginPath(); ctx.moveTo(0, -37); ctx.lineTo(13, -34); ctx.lineTo(0, -33); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a63d40'; rr(-11, -30, 22, 7, 3); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------- character painters
function drawPerson(x, y, face, walk, moving, cloak, isPlayer, attackT) {
  const bob = moving ? Math.abs(Math.sin(walk)) * 4 : Math.sin(state.time * 2 + x) * 1.2;
  const side = Math.cos(face);           // -1 facing left … 1 facing right
  const back = Math.sin(face) < -0.45;   // walking away from camera
  shadow(x, y + 4, 20, 8, 0.28);
  ctx.save(); ctx.translate(x, y - bob);
  // Cloak body with a swinging hem.
  const sway = moving ? Math.sin(walk) * 5 : 0;
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-15, 2); ctx.quadraticCurveTo(-17, -30, -8, -42);
  ctx.lineTo(8, -42); ctx.quadraticCurveTo(17, -30, 15, 2);
  ctx.quadraticCurveTo(6 + sway, -4, 0, 2); ctx.quadraticCurveTo(-6 + sway, -4, -15, 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(8, -42); ctx.quadraticCurveTo(17, -30, 15, 2); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
  // Boots stepping under the hem.
  ctx.fillStyle = '#4a3423';
  const step = moving ? Math.sin(walk) * 9 : 0;
  rr(-11 + step * side, -2, 9, 7, 3); ctx.fill();
  rr(3 - step * side, -2, 9, 7, 3); ctx.fill();
  // Belt and satchel for the hero.
  if (isPlayer) {
    ctx.fillStyle = '#8a5a3b'; ctx.fillRect(-13, -24, 26, 6);
    ctx.fillStyle = '#ffd95e'; ctx.fillRect(-3, -24, 6, 6);
    ctx.fillStyle = '#a87c4f'; rr(-19, -22, 11, 13, 3); ctx.fill();
  }
  // Head, hair and hood.
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(0, -52, 12, 0, TAU); ctx.fill();
  ctx.fillStyle = isPlayer ? '#5a3a26' : '#3d2c20';
  ctx.beginPath(); ctx.arc(0, -56, 12.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath(); ctx.arc(-10, -48, 5, 0, TAU); ctx.arc(10, -48, 5, 0, TAU); ctx.fill();
  if (!back) {
    ctx.fillStyle = '#2c2118';
    ctx.beginPath(); ctx.arc(-4.5 + side * 2.5, -51, 1.8, 0, TAU); ctx.arc(4.5 + side * 2.5, -51, 1.8, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#b57a52'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(side * 2.5, -46, 4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = 'rgba(242,140,130,.55)';
    ctx.beginPath(); ctx.arc(-8 + side * 2, -46, 3, 0, TAU); ctx.arc(8 + side * 2, -46, 3, 0, TAU); ctx.fill();
  }
  // Scarf in the hero's colours.
  if (isPlayer) {
    ctx.fillStyle = '#e0a83e'; rr(-10, -43, 20, 7, 3); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-8, -37); ctx.lineTo(-14 - sway, -18); ctx.lineTo(-4, -20); ctx.closePath(); ctx.fill();
  }
  // Sword arm: idle at the side, sweeping arc while attacking.
  if (isPlayer) {
    const swing = attackT > 0 ? (0.32 - attackT) / 0.32 : 0;
    const armA = attackT > 0 ? face - 1.5 + swing * 3 : face + 0.7;
    const hx = Math.cos(armA) * 20, hy = -26 + Math.sin(armA) * 14;
    ctx.strokeStyle = cloak; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(side * 10, -36); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(armA + Math.PI / 2);
    ctx.fillStyle = '#dfe7ee';
    ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(0, -42); ctx.lineTo(3.5, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5a3b'; ctx.fillRect(-8, -2, 16, 4); ctx.fillRect(-2.5, 2, 5, 10);
    ctx.fillStyle = '#ffd95e'; ctx.beginPath(); ctx.arc(0, 14, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
    if (attackT > 0) {
      ctx.strokeStyle = 'rgba(220,240,255,' + (0.75 * (1 - swing)) + ')';
      ctx.lineWidth = 13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, -24, 58, face - 1.4 + swing * 0.6, face - 0.2 + swing * 2.2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * (1 - swing)) + ')'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, -24, 64, face - 1.2 + swing * 0.6, face + swing * 2.2); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHorse(h, rider) {
  const gallop = h.moving ? Math.sin(h.gallop * 2.2) : 0;
  const bob = h.moving ? Math.abs(Math.cos(h.gallop * 2.2)) * 6 : Math.sin(state.time * 1.6) * 1.5;
  shadow(h.x, h.y + 18, 52, 15, 0.3);
  ctx.save(); ctx.translate(h.x, h.y - bob); ctx.rotate(0);
  const dir = Math.cos(h.face) >= 0 ? 1 : -1;
  const up = Math.sin(h.face) < -0.55, down = Math.sin(h.face) > 0.55;
  ctx.scale(dir, 1);
  // Tail streaming behind.
  ctx.strokeStyle = '#4a3423'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-46, -44);
  ctx.quadraticCurveTo(-66, -34 + gallop * 6, -62, -6 + gallop * 8); ctx.stroke();
  // Legs: gallop cycle or standing.
  ctx.strokeStyle = '#8a5a3b'; ctx.lineWidth = 10;
  const legs = h.moving
    ? [[30, Math.sin(h.gallop * 2.2) * 26], [18, Math.sin(h.gallop * 2.2 + 0.7) * 26],
       [-32, Math.sin(h.gallop * 2.2 + Math.PI) * 26], [-20, Math.sin(h.gallop * 2.2 + Math.PI + 0.7) * 26]]
    : [[30, 2], [18, -2], [-32, -2], [-20, 2]];
  for (const [lx, swing] of legs) {
    ctx.beginPath(); ctx.moveTo(lx, -26);
    ctx.quadraticCurveTo(lx + swing * 0.4, -8, lx + swing, 12 - Math.abs(swing) * 0.25); ctx.stroke();
    ctx.fillStyle = '#3d2c20'; ctx.beginPath(); ctx.arc(lx + swing, 13 - Math.abs(swing) * 0.25, 5, 0, TAU); ctx.fill();
  }
  // Body, neck and head.
  ctx.fillStyle = '#a9713f';
  ctx.beginPath(); ctx.ellipse(0, -42, 52, 27, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  ctx.beginPath(); ctx.ellipse(-6, -54, 38, 15, -0.12, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(42, -56); ctx.rotate(up ? -0.25 : down ? 0.3 : -0.5 + gallop * 0.06);
  ctx.fillStyle = '#a9713f'; rr(-8, -34, 30, 52, 13); ctx.fill();
  ctx.beginPath(); ctx.ellipse(20, -30, 24, 13, 0.35, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c98d54'; ctx.beginPath(); ctx.ellipse(38, -22, 11, 8, 0.35, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3d2c20';
  ctx.beginPath(); ctx.arc(44, -24, 2.6, 0, TAU); ctx.arc(12, -38, 3.4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a5a3b';
  ctx.beginPath(); ctx.moveTo(-2, -46); ctx.lineTo(3, -62); ctx.lineTo(10, -45); ctx.closePath(); ctx.fill();
  // Mane.
  ctx.fillStyle = '#4a3423';
  ctx.beginPath(); ctx.moveTo(-10, -48); ctx.quadraticCurveTo(-20, -10, -12, 16); ctx.lineTo(0, 10);
  ctx.quadraticCurveTo(-6, -18, 2, -44); ctx.closePath(); ctx.fill();
  ctx.restore();
  // Saddle and blanket.
  ctx.fillStyle = '#a63d40'; rr(-22, -70, 46, 24, 7); ctx.fill();
  ctx.fillStyle = '#ffd95e'; ctx.fillRect(-22, -50, 46, 4);
  ctx.fillStyle = '#6b4630'; rr(-15, -78, 32, 15, 6); ctx.fill();
  ctx.restore();
  if (rider) {
    const p = state.player;
    drawPerson(h.x, h.y - 52 - bob, h.face, p.walk, h.moving, '#2e6f8e', true, p.attackT);
  }
}

function drawSlime(e) {
  const squash = 1 + Math.sin(e.hop) * 0.16;
  shadow(e.x, e.y + 8, 26, 9, 0.25);
  ctx.save(); ctx.translate(e.x, e.y); ctx.scale(2 - squash, squash);
  ctx.fillStyle = e.hurtT > 0 ? '#ffffff' : e.color;
  ctx.beginPath(); ctx.arc(0, -14, 25, Math.PI, TAU);
  ctx.quadraticCurveTo(25, 2, 12, 3); ctx.quadraticCurveTo(0, -3, -12, 3);
  ctx.quadraticCurveTo(-25, 2, -25, -14); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.beginPath(); ctx.ellipse(-9, -27, 8, 5, -0.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#23301c';
  ctx.beginPath(); ctx.arc(-8, -16, 3.4, 0, TAU); ctx.arc(8, -16, 3.4, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#23301c'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(0, -8, 6, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
  ctx.fillStyle = 'rgba(255,150,150,.6)';
  ctx.beginPath(); ctx.arc(-15, -9, 4, 0, TAU); ctx.arc(15, -9, 4, 0, TAU); ctx.fill();
  ctx.restore();
  if (e.hp < 3) {
    ctx.fillStyle = 'rgba(20,30,20,.55)'; rr(e.x - 22, e.y - 56, 44, 8, 4); ctx.fill();
    ctx.fillStyle = '#a5e07a'; rr(e.x - 20, e.y - 54, 40 * e.hp / 3, 4, 2); ctx.fill();
  }
}

function drawPickupsAndShards() {
  const t = state.time;
  for (const item of state.pickups) {
    if (item.taken) continue;
    const bob = Math.sin(t * 3 + item.bob) * 3;
    if (item.kind === 'coin') {
      shadow(item.x, item.y + 8, 10, 4, 0.2);
      const squish = Math.abs(Math.cos(t * 3.4 + item.bob)) * 0.75 + 0.25;
      ctx.fillStyle = '#f5c542';
      ctx.beginPath(); ctx.ellipse(item.x, item.y - 8 + bob, 10 * squish, 12, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#c9922e'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#ffe9a3'; ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center';
      if (squish > 0.55) ctx.fillText('✦', item.x, item.y - 3 + bob);
      ctx.textAlign = 'left';
    } else {
      shadow(item.x, item.y + 8, 12, 4, 0.2);
      ctx.save(); ctx.translate(item.x, item.y - 10 + bob); ctx.scale(1.15, 1.15);
      ctx.fillStyle = '#e84f6f';
      ctx.beginPath(); ctx.moveTo(0, 10);
      ctx.bezierCurveTo(-16, -2, -10, -14, 0, -6);
      ctx.bezierCurveTo(10, -14, 16, -2, 0, 10); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(-5, -6, 3.4, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  if (state.quest >= 1) {
    for (const s of state.shards) {
      if (s.taken) continue;
      const bob = Math.sin(t * 2.6 + s.x) * 5;
      const glow = ctx.createRadialGradient(s.x, s.y - 34 + bob, 4, s.x, s.y - 34 + bob, 62);
      glow.addColorStop(0, 'rgba(255,217,94,.65)'); glow.addColorStop(1, 'rgba(255,217,94,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(s.x, s.y - 34 + bob, 62, 0, TAU); ctx.fill();
      shadow(s.x, s.y + 8, 16, 6, 0.25);
      ctx.save(); ctx.translate(s.x, s.y - 34 + bob); ctx.rotate(Math.sin(t * 2 + s.x) * 0.18);
      ctx.fillStyle = '#ffd95e';
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(15, 0); ctx.lineTo(0, 30); ctx.lineTo(-15, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(15, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#c9922e'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(15, 0); ctx.lineTo(0, 30); ctx.lineTo(-15, 0); ctx.closePath(); ctx.stroke();
      ctx.restore();
      if (state.quest === 1) label(s.x, s.y - 82 + bob, '☀ Sun shard', 14, '#ffe9a3');
    }
  }
}

// ------------------------------------------------------------------- render
function render() {
  const camX = clamp(state.cam.x, VIEW_W / 2, WORLD_W - VIEW_W / 2);
  const camY = clamp(state.cam.y, VIEW_H / 2, WORLD_H - VIEW_H / 2);
  const ox = camX - VIEW_W / 2, oy = camY - VIEW_H / 2;
  ctx.drawImage(ground, ox, oy, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-ox, -oy);
  // Objective route dots in the world, from hero toward the marker.
  drawWorldRoute();
  drawPickupsAndShards();
  // Depth-sorted layer: buildings, decor, people, horse and slimes by base y.
  const drawables = [];
  drawables.push({ y: 1500, fn: drawLandmarkBuildings });
  for (const d of decor) {
    if (d.x < ox - 90 || d.x > ox + VIEW_W + 90 || d.y < oy - 130 || d.y > oy + VIEW_H + 60) continue;
    drawables.push({ y: d.y, fn: () => drawDecor(d) });
  }
  for (const npc of state.npcs) {
    drawables.push({ y: npc.y, fn: () => {
      drawPerson(npc.x, npc.y, npc.face, npc.walk, npc.moving, npc.cloak, false, 0);
      if (npc.key && !isQuestNpc(npc)) label(npc.x, npc.y - 82, npc.name, 14);
    } });
  }
  for (const e of state.enemies) if (!e.dead) drawables.push({ y: e.y, fn: () => drawSlime(e) });
  const p = state.player, h = state.horse;
  if (p.mounted) drawables.push({ y: h.y + 6, fn: () => drawHorse(h, true) });
  else {
    drawables.push({ y: h.y, fn: () => { drawHorse(h, false); label(h.x, h.y - 104, 'Biscuit — E to ride', 13); } });
    drawables.push({ y: p.y, fn: () => {
      if (p.hurtT > 0 && Math.floor(state.time * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      drawPerson(p.x, p.y, p.face, p.walk, p.moving, '#2e6f8e', true, p.attackT);
      ctx.globalAlpha = 1;
    } });
  }
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
  // Landmark nameplates.
  for (const l of LANDMARKS) {
    if (l.x < ox - 200 || l.x > ox + VIEW_W + 200 || l.y < oy - 200 || l.y > oy + VIEW_H + 200) continue;
    const lift = l.id === 'castle' ? 372 : l.id === 'lighthouse' ? 312 : l.id === 'windmill' ? 232 : l.id === 'beacon' ? 196 : l.id === 'village' ? 238 : 150;
    label(l.x, l.y - lift, l.icon + ' ' + l.name, 17, '#fff7dd');
  }
  drawObjectiveMarker();
  // Particles and floating text.
  for (const pt of state.particles) {
    ctx.globalAlpha = 1 - pt.t / pt.life;
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '700 17px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = 1 - f.t / 1.5;
    ctx.strokeStyle = 'rgba(30,40,30,.8)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
  ctx.restore();
  drawDayNightAndAmbient();
  if (state.mode !== 'map') drawHud();
  if (state.mode === 'map') drawFullMap();
  if (state.mode === 'title') drawTitle();
  if (state.mode === 'pause') drawPause();
  if (state.mode === 'over') drawGameOver();
  if (state.mode === 'victory') drawVictory();
}
function isQuestNpc(npc) {
  return (state.quest === 0 && npc.id === 'elder') || (state.quest === 2 && npc.id === 'keeper') ||
         (state.quest === 4 && npc.id === 'captain');
}
function drawWorldRoute() {
  const target = currentTarget();
  if (!target || state.mode === 'title') return;
  const p = state.player;
  const d = dist(p.x, p.y, target.x, target.y);
  if (d < 130) return;
  ctx.fillStyle = 'rgba(255,217,94,.9)';
  const steps = Math.min(26, Math.floor(d / 64));
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    const x = lerp(p.x, target.x, t), y = lerp(p.y, target.y, t);
    const pulse = 4.5 + Math.sin(state.time * 5 - i * 0.7) * 1.6;
    ctx.beginPath(); ctx.arc(x, y - 6, pulse, 0, TAU); ctx.fill();
  }
}
function drawObjectiveMarker() {
  const target = currentTarget();
  if (!target || state.mode === 'title') return;
  const bob = Math.sin(state.time * 3.4) * 7;
  const glow = ctx.createRadialGradient(target.x, target.y - 96 + bob, 4, target.x, target.y - 96 + bob, 58);
  glow.addColorStop(0, 'rgba(255,217,94,.6)'); glow.addColorStop(1, 'rgba(255,217,94,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(target.x, target.y - 96 + bob, 58, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd95e';
  ctx.beginPath();
  ctx.moveTo(target.x, target.y - 62 + bob);
  ctx.lineTo(target.x - 15, target.y - 96 + bob);
  ctx.lineTo(target.x + 15, target.y - 96 + bob);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#a8741a'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#7a5410'; ctx.font = '900 19px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('!', target.x, target.y - 84 + bob); ctx.textAlign = 'left';
  const d = Math.round(dist(state.player.x, state.player.y, target.x, target.y) / 10);
  if (!state.dialogue) label(target.x, target.y - 118 + bob, target.label + ' · ' + d + 'm', 14, '#ffe9a3');
}
function drawDayNightAndAmbient() {
  const dark = darkness();
  if (dark > 0.02) {
    ctx.fillStyle = 'rgba(16,24,64,' + dark + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Stars fade in with the dark.
    ctx.fillStyle = 'rgba(255,255,255,' + clamp(dark * 1.7, 0, 0.9) + ')';
    const starRng = mulberry32(777);
    for (let i = 0; i < 130; i++) {
      const x = starRng() * VIEW_W, y = starRng() * VIEW_H * 0.55;
      ctx.beginPath(); ctx.arc(x, y, starRng() * 1.7 + 0.4, 0, TAU); ctx.fill();
    }
    // Warm pools of light around the hero and lamps.
    const p = state.player;
    const sx = p.x - (clamp(state.cam.x, VIEW_W / 2, WORLD_W - VIEW_W / 2) - VIEW_W / 2);
    const sy = p.y - (clamp(state.cam.y, VIEW_H / 2, WORLD_H - VIEW_H / 2) - VIEW_H / 2);
    const lamp = ctx.createRadialGradient(sx, sy - 30, 10, sx, sy - 30, 240);
    lamp.addColorStop(0, 'rgba(255,214,130,' + dark * 0.55 + ')'); lamp.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = lamp; ctx.beginPath(); ctx.arc(sx, sy - 30, 240, 0, TAU); ctx.fill();
  }
  // Golden hour wash near sunrise and sunset.
  const golden = clamp(1 - Math.abs(state.dayT - 0.27) * 9, 0, 1) + clamp(1 - Math.abs(state.dayT - 0.73) * 9, 0, 1);
  if (golden > 0.03) { ctx.fillStyle = 'rgba(255,150,70,' + golden * 0.13 + ')'; ctx.fillRect(0, 0, VIEW_W, VIEW_H); }
  // Drifting leaves by day, fireflies by night.
  for (const a of ambient) {
    if (dark > 0.2) {
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 2.2 + a.ph));
      ctx.fillStyle = 'rgba(220,255,150,' + tw * 0.85 + ')';
      ctx.beginPath(); ctx.arc(a.x, a.y, 2.4 * a.s, 0, TAU); ctx.fill();
    } else {
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(state.time + a.ph);
      ctx.fillStyle = 'rgba(120,180,90,.5)';
      ctx.beginPath(); ctx.ellipse(0, 0, 5 * a.s, 2.6 * a.s, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  // Soft vignette.
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.52, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(10,20,25,.30)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

// ---------------------------------------------------------------------- HUD
function panel(x, y, w, h, alpha) {
  ctx.fillStyle = 'rgba(22,36,34,' + (alpha || 0.72) + ')';
  rr(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,200,.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function bar(x, y, w, h, frac, fill, labelText) {
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fill; rr(x + 2, y + 2, Math.max(0, (w - 4) * clamp(frac, 0, 1)), h - 4, (h - 4) / 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '700 12px "Trebuchet MS", sans-serif';
  ctx.fillText(labelText, x + 9, y + h - 4);
}
function drawHud() {
  const p = state.player;
  if (state.mode !== 'title') {
    // Health, stamina, coins and shards.
    panel(16, 14, 332, 92);
    ctx.font = '20px sans-serif'; ctx.fillText('❤️', 28, 44);
    bar(58, 26, 228, 19, p.hp / p.maxHp, p.hp > 30 ? '#e84f6f' : '#ff7a4f', Math.ceil(p.hp) + ' / ' + p.maxHp);
    ctx.font = '17px sans-serif'; ctx.fillText('⚡', 30, 70);
    bar(58, 54, 228, 15, p.stamina / 100, '#7ac74f', 'stamina');
    ctx.fillStyle = '#ffe9a3'; ctx.font = '700 16px "Trebuchet MS", sans-serif';
    const shards = state.shards.filter((s) => s.taken).length;
    ctx.fillText('Coins ' + state.coins + '      Sun shards ' + shards + ' / 5' + (p.mounted ? '      Riding Biscuit' : ''), 28, 96);
    drawQuestTracker();
    drawCompass();
  }
  drawMinimap();
  // Context prompt + toast + controls reminder.
  if (state.mode === 'play' && !state.dialogue) {
    const prompt = interactPrompt();
    if (prompt) {
      ctx.font = '700 17px "Trebuchet MS", sans-serif';
      const w = ctx.measureText(prompt).width + 36;
      panel(VIEW_W / 2 - w / 2, VIEW_H - 86, w, 38, 0.82);
      ctx.fillStyle = '#fff7dd'; ctx.textAlign = 'center';
      ctx.fillText(prompt, VIEW_W / 2, VIEW_H - 61); ctx.textAlign = 'left';
    }
  }
  if (state.toastT > 0 && state.mode !== 'title') {
    ctx.globalAlpha = clamp(state.toastT, 0, 1);
    ctx.font = '700 18px "Trebuchet MS", sans-serif';
    const w = ctx.measureText(state.toast).width + 44;
    panel(VIEW_W / 2 - w / 2, 64, w, 40, 0.85);
    ctx.fillStyle = '#ffe9a3'; ctx.textAlign = 'center';
    ctx.fillText(state.toast, VIEW_W / 2, 90); ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
  if (state.mode === 'play') {
    ctx.fillStyle = 'rgba(255,247,221,.78)'; ctx.font = '600 13.5px "Trebuchet MS", sans-serif';
    ctx.fillText('WASD move · Shift sprint · Space dash · F/click sword · E talk/mount · M map · P pause · N sound · R restart', 18, VIEW_H - 16);
  }
  if (state.dialogue) drawDialogue();
}
function interactPrompt() {
  const p = state.player;
  if (state.quest === 5 && dist(p.x, p.y, 3120, 1960) < 130) return 'E — Light the Beacon of the Five Roads';
  if (!p.mounted) {
    for (const npc of state.npcs) if (dist(p.x, p.y, npc.x, npc.y) < 92) return 'E — Talk to ' + npc.name;
    if (dist(p.x, p.y, state.horse.x, state.horse.y) < 96) return 'E — Ride Biscuit';
  } else return 'E — Dismount';
  return '';
}
function drawQuestTracker() {
  if (state.quest >= QUESTS.length) return;
  const q = QUESTS[state.quest];
  const target = currentTarget();
  const d = Math.round(dist(state.player.x, state.player.y, target.x, target.y) / 10);
  panel(16, 116, 330, 98);
  ctx.fillStyle = '#ffd95e'; ctx.font = '700 13px "Trebuchet MS", sans-serif';
  ctx.fillText('QUEST ' + (state.quest + 1) + ' / ' + QUESTS.length + ' · ' + q.title.toUpperCase(), 30, 140);
  ctx.fillStyle = '#fff7dd'; ctx.font = '600 15.5px "Trebuchet MS", sans-serif';
  wrapText(q.text, 30, 162, 302, 19);
  ctx.fillStyle = '#bfe3c8'; ctx.font = '700 13.5px "Trebuchet MS", sans-serif';
  ctx.fillText('➤ ' + target.label + ' · ' + d + 'm', 30, 202);
}
function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, cy); line = word; cy += lineH; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}
function drawCompass() {
  const cx = VIEW_W / 2, w = 340;
  panel(cx - w / 2, 14, w, 36, 0.62);
  const heading = ((state.player.face * 180 / Math.PI) + 90 + 360) % 360; // 0 = north
  const marks = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
  ctx.textAlign = 'center';
  for (const [deg, name] of marks) {
    let rel = ((deg - heading + 540) % 360) - 180;
    if (Math.abs(rel) > 82) continue;
    const x = cx + rel * 1.95;
    ctx.fillStyle = name === 'N' ? '#ff9e8a' : '#fff7dd';
    ctx.font = '800 16px "Trebuchet MS", sans-serif';
    ctx.fillText(name, x, 38);
  }
  const target = currentTarget();
  if (target) {
    const bearing = ((angleTo(state.player.x, state.player.y, target.x, target.y) * 180 / Math.PI) + 90 + 360) % 360;
    let rel = ((bearing - heading + 540) % 360) - 180;
    rel = clamp(rel, -82, 82);
    ctx.fillStyle = '#ffd95e'; ctx.font = '11px sans-serif';
    ctx.fillText('◆', cx + rel * 1.95, 27);
  }
  ctx.fillStyle = '#ffd95e';
  ctx.beginPath(); ctx.moveTo(cx - 6, 16); ctx.lineTo(cx + 6, 16); ctx.lineTo(cx, 24); ctx.closePath(); ctx.fill();
  ctx.textAlign = 'left';
}
function drawMinimap() {
  const w = 228, h = 168, x = VIEW_W - w - 16, y = 14;
  panel(x - 6, y - 6, w + 12, h + 34, 0.78);
  ctx.save();
  rr(x, y, w, h, 10); ctx.clip();
  ctx.drawImage(miniGround, 0, 0, 360, 260, x, y, w, h);
  const sx = (wx) => x + wx / WORLD_W * w, sy = (wy) => y + wy / WORLD_H * h;
  drawMapRoute(sx, sy);
  for (const l of LANDMARKS) {
    ctx.fillStyle = '#fff7dd'; ctx.strokeStyle = 'rgba(60,45,20,.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(sx(l.x), sy(l.y), 4.5, 0, TAU); ctx.fill(); ctx.stroke();
  }
  if (state.quest >= 1) for (const s of state.shards) if (!s.taken) {
    ctx.fillStyle = '#ffd95e'; ctx.beginPath(); ctx.arc(sx(s.x), sy(s.y), 3.6, 0, TAU); ctx.fill();
  }
  // Player arrow.
  const p = state.player;
  ctx.save(); ctx.translate(sx(p.x), sy(p.y)); ctx.rotate(p.face);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2e6f8e'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
  ctx.fillStyle = '#fff7dd'; ctx.font = '700 13px "Trebuchet MS", sans-serif';
  const biomeName = { meadow: 'Emberbrook Meadow', forest: 'Pine Forest', desert: 'Sunscar Desert', snow: 'Snowfield', lake: 'Gullmere', volcano: 'Volcano Shrine' }[biomeAt(p.x, p.y)];
  ctx.fillText(biomeName + '   ·   M full map', x + 2, y + h + 21);
}
function drawMapRoute(sx, sy) {
  const target = currentTarget();
  if (!target) return;
  ctx.strokeStyle = '#ffd95e'; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -state.time * 26;
  ctx.beginPath();
  ctx.moveTo(sx(state.player.x), sy(state.player.y));
  ctx.lineTo(sx(target.x), sy(target.y));
  ctx.stroke(); ctx.setLineDash([]);
  const pulse = 6 + Math.sin(state.time * 5) * 2;
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(sx(target.x), sy(target.y), pulse, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#ffd95e';
  ctx.beginPath(); ctx.arc(sx(target.x), sy(target.y), 4, 0, TAU); ctx.fill();
}
function drawFullMap() {
  ctx.fillStyle = 'rgba(10,22,30,.78)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 980, h = 556, x = (VIEW_W - w) / 2, y = 30;
  panel(x - 14, y - 14, w + 28, h + 108, 0.94);
  ctx.save(); rr(x, y, w, h, 14); ctx.clip();
  ctx.drawImage(ground, 0, 0, WORLD_W, WORLD_H, x, y, w, h);
  const sx = (wx) => x + wx / WORLD_W * w, sy = (wy) => y + wy / WORLD_H * h;
  // Biome names.
  ctx.font = 'italic 700 21px Georgia, serif'; ctx.textAlign = 'center';
  const biomeLabels = [['Pine Forest', 700, 330], ['Snowfield', 3000, 300], ['Sunscar Desert', 2620, 2380],
    ['Emberbrook Meadow', 1780, 1430], ['Gullmere Lake', 430, 2150]];
  for (const [name, bx, by] of biomeLabels) {
    ctx.strokeStyle = 'rgba(255,250,230,.75)'; ctx.lineWidth = 4;
    ctx.strokeText(name, sx(bx), sy(by));
    ctx.fillStyle = 'rgba(52,64,44,.92)'; ctx.fillText(name, sx(bx), sy(by));
  }
  drawMapRoute(sx, sy);
  if (state.quest >= 1) for (const s of state.shards) if (!s.taken) {
    ctx.fillStyle = '#ffd95e'; ctx.strokeStyle = '#a8741a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx(s.x), sy(s.y), 7, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7a5410'; ctx.font = '11px sans-serif'; ctx.fillText('☀', sx(s.x), sy(s.y) + 4);
  }
  for (const l of LANDMARKS) {
    ctx.fillStyle = '#fff7dd'; ctx.strokeStyle = '#6b4a1f'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx(l.x), sy(l.y), 9, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6b4a1f'; ctx.font = '13px sans-serif'; ctx.fillText(l.icon, sx(l.x), sy(l.y) + 4.5);
    ctx.font = '700 17px "Trebuchet MS", sans-serif';
    ctx.strokeStyle = 'rgba(255,250,230,.85)'; ctx.lineWidth = 4.5;
    const ly = sy(l.y) - 18;
    ctx.strokeText(l.name, sx(l.x), ly);
    ctx.fillStyle = '#2c3a2c'; ctx.fillText(l.name, sx(l.x), ly);
  }
  // Horse and player markers.
  ctx.font = '17px sans-serif';
  ctx.fillText('♞', sx(state.horse.x), sy(state.horse.y) + 6);
  const p = state.player;
  ctx.save(); ctx.translate(sx(p.x), sy(p.y)); ctx.rotate(p.face);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2e6f8e'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-9, -9); ctx.lineTo(-4, 0); ctx.lineTo(-9, 9); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd95e'; ctx.font = '800 26px Georgia, serif';
  ctx.fillText('✦  Aurelia Vale — Map of the Five Roads  ✦', VIEW_W / 2, y + h + 42);
  ctx.textAlign = 'left';
  if (state.quest < QUESTS.length) {
    ctx.fillStyle = '#fff7dd'; ctx.font = '600 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Quest: ' + QUESTS[state.quest].text + '   ·   M to close', VIEW_W / 2, y + h + 72);
    ctx.textAlign = 'left';
  }
}
function drawDialogue() {
  const d = state.dialogue;
  const w = 860, x = (VIEW_W - w) / 2, y = VIEW_H - 168;
  panel(x, y, w, 132, 0.92);
  ctx.fillStyle = '#ffd95e'; rr(x + 22, y - 17, ctx.measureText(d.name).width + 130, 34, 10); ctx.fill();
  ctx.fillStyle = '#4a3410'; ctx.font = '800 19px "Trebuchet MS", sans-serif';
  ctx.fillText(d.name, x + 40, y + 6);
  ctx.fillStyle = '#fff7dd'; ctx.font = '600 20px "Trebuchet MS", sans-serif';
  wrapText(d.lines[d.idx], x + 34, y + 52, w - 68, 27);
  ctx.fillStyle = '#bfe3c8'; ctx.font = '700 14.5px "Trebuchet MS", sans-serif'; ctx.textAlign = 'right';
  ctx.fillText((d.idx + 1) + ' / ' + d.lines.length + '   ·   E / Enter ▸', x + w - 26, y + 112);
  ctx.textAlign = 'left';
}

// ------------------------------------------------------------------ screens
function bigPanel(w, h) {
  const x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2;
  panel(x, y, w, h, 0.84);
  ctx.strokeStyle = 'rgba(255,217,94,.65)'; ctx.lineWidth = 3; rr(x + 7, y + 7, w - 14, h - 14, 12); ctx.stroke();
  return [x, y];
}
function drawTitle() {
  const [x, y] = bigPanel(760, 452);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd95e'; ctx.font = '700 17px "Trebuchet MS", sans-serif';
  ctx.fillText('✦  A N   O P E N - W O R L D   A D V E N T U R E  ✦', VIEW_W / 2, y + 52);
  ctx.fillStyle = '#fff7dd'; ctx.font = '800 74px Georgia, serif';
  ctx.fillText('Aurelia Vale', VIEW_W / 2, y + 128);
  ctx.fillStyle = '#bfe3c8'; ctx.font = 'italic 600 26px Georgia, serif';
  ctx.fillText('— Beacon of the Five Roads —', VIEW_W / 2, y + 170);
  ctx.fillStyle = '#e8f2e4'; ctx.font = '600 18px "Trebuchet MS", sans-serif';
  wrapCentered('The beacon has gone dark. Cross meadow, pine forest, desert, snowfield and lake — on foot or on Biscuit the horse — gather the five sun shards and relight the roads home.', VIEW_W / 2, y + 214, 640, 26);
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffd95e'; ctx.font = '800 27px "Trebuchet MS", sans-serif';
  ctx.fillText('Press ENTER to begin', VIEW_W / 2, y + 332);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#cfe0d2'; ctx.font = '600 15.5px "Trebuchet MS", sans-serif';
  ctx.fillText('WASD move · Shift sprint · Space dash · F/click sword · E talk & ride · M map', VIEW_W / 2, y + 378);
  ctx.fillText('6 quests · 6 landmarks · 5 biomes · slimes · day & night · fully offline', VIEW_W / 2, y + 404);
  ctx.textAlign = 'left';
}
function wrapCentered(text, cx, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, cx, cy); line = word; cy += lineH; }
    else line = test;
  }
  if (line) ctx.fillText(line, cx, cy);
}
function drawPause() {
  ctx.fillStyle = 'rgba(10,22,30,.55)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const [, y] = bigPanel(520, 330);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7dd'; ctx.font = '800 46px Georgia, serif';
  ctx.fillText('Paused', VIEW_W / 2, y + 82);
  ctx.font = '600 18px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#e8f2e4';
  const lines = ['WASD / arrows — move', 'Shift — sprint · Space — dash', 'F / click — sword · E — talk & ride',
    'M — map · N — sound · R — restart'];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 140 + i * 34));
  ctx.fillStyle = '#ffd95e'; ctx.font = '800 20px "Trebuchet MS", sans-serif';
  ctx.fillText('Press P to keep exploring', VIEW_W / 2, y + 292);
  ctx.textAlign = 'left';
}
function statsLines() {
  const shards = state.shards.filter((s) => s.taken).length;
  return [
    'Quests completed   ' + Math.min(state.quest, 6) + ' / 6',
    'Sun shards   ' + shards + ' / 5        Coins   ' + state.coins,
    'Slimes defeated   ' + state.kills,
  ];
}
function drawGameOver() {
  ctx.fillStyle = 'rgba(40,10,14,.55)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const [, y] = bigPanel(600, 380);
  ctx.textAlign = 'center';
  ctx.font = '52px sans-serif'; ctx.fillStyle = '#cfd8ff'; ctx.fillText('☾', VIEW_W / 2, y + 84);
  ctx.fillStyle = '#ffb3b3'; ctx.font = '800 50px Georgia, serif';
  ctx.fillText('The road goes dark…', VIEW_W / 2, y + 146);
  ctx.fillStyle = '#f2e4e4'; ctx.font = '600 18px "Trebuchet MS", sans-serif';
  ctx.fillText('Biscuit nudges you awake back in Emberbrook.', VIEW_W / 2, y + 188);
  statsLines().forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 236 + i * 32));
  ctx.fillStyle = '#ffd95e'; ctx.font = '800 22px "Trebuchet MS", sans-serif';
  ctx.fillText('Press R to try again', VIEW_W / 2, y + 348);
  ctx.textAlign = 'left';
}
function drawVictory() {
  const [, y] = bigPanel(660, 430);
  ctx.textAlign = 'center';
  ctx.font = '54px sans-serif'; ctx.fillStyle = '#ffb84f'; ctx.fillText('☀', VIEW_W / 2, y + 80);
  ctx.fillStyle = '#ffd95e'; ctx.font = '800 52px Georgia, serif';
  ctx.fillText('The Beacon Burns!', VIEW_W / 2, y + 146);
  ctx.fillStyle = '#fff7dd'; ctx.font = '600 19px "Trebuchet MS", sans-serif';
  wrapCentered('Light spills down all Five Roads. From Gullspire to Castle Aurelia, every traveller can find the way home — thanks to you and Biscuit.', VIEW_W / 2, y + 192, 540, 27);
  const mins = Math.floor(state.finishedIn / 60), secs = state.finishedIn % 60;
  const lines = statsLines().concat(['Journey time   ' + mins + 'm ' + String(secs).padStart(2, '0') + 's']);
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 268 + i * 30));
  ctx.fillStyle = '#ffd95e'; ctx.font = '800 22px "Trebuchet MS", sans-serif';
  ctx.fillText('Press R to ride the Vale again', VIEW_W / 2, y + 398);
  ctx.textAlign = 'left';
}

// ------------------------------------------------- staged screenshot scenes
// ?shot=1..4 renders one deterministic scene (used for screenshots/);
// normal play never passes the parameter.
function stageShot(n) {
  state.shot = n;
  resetGame();
  state.time = 12.5;
  if (n === 1) {
    // Title over the village vista, horse and villagers in frame.
    state.mode = 'title';
    state.dayT = 0.34;
    state.player.x = 950; state.player.y = 1580; state.player.face = -0.6;
    state.horse.x = 1090; state.horse.y = 1560; state.horse.face = -0.4;
    state.cam.x = 1380; state.cam.y = 1220;
  } else if (n === 2) {
    // Elder's dialogue in the village, quest tracker and minimap live.
    state.mode = 'play';
    state.dayT = 0.36;
    state.player.x = 862; state.player.y = 1724; state.player.face = -2.2;
    state.horse.x = 1090; state.horse.y = 1710; state.horse.face = Math.PI;
    state.cam.x = 850; state.cam.y = 1580;
    const elder = state.npcs[0]; elder.x = 888; elder.y = 1606; elder.face = 2.4;
    openDialogue('elder', null);
  } else if (n === 3) {
    // Galloping the castle road at golden hour, route dashed on the minimap.
    state.mode = 'play';
    state.quest = 4;
    state.shards.forEach((s) => { s.taken = true; });
    state.coins = 23; state.kills = 3;
    state.dayT = 0.68;
    state.player.x = 2350; state.player.y = 880;
    state.player.face = angleTo(2350, 880, 2820, 700);
    state.player.mounted = true; state.player.moving = true; state.player.walk = 2.2;
    state.player.vx = 380; state.player.vy = -140;
    state.horse.x = 2350; state.horse.y = 880;
    state.horse.face = state.player.face; state.horse.moving = true; state.horse.gallop = 3.1;
    state.cam.x = 2520; state.cam.y = 640;
    for (let i = 0; i < 16; i++) {
      state.particles.push({ x: 2350 - i * 9 + rand(-8, 8), y: 897 + i * 3 + rand(-6, 6),
        vx: -30, vy: -14, life: 1.4, t: i * 0.05, color: 'rgba(220,195,150,.8)', r: rand(3, 7) });
    }
  } else if (n === 4) {
    // Full map: biomes, roads, landmarks and the dashed route to Gullspire.
    state.mode = 'map';
    state.quest = 2;
    state.shards.forEach((s) => { s.taken = true; });
    state.coins = 31;
    state.dayT = 0.4;
    state.player.x = 1180; state.player.y = 1470; state.player.face = 2.5;
    state.horse.x = 1210; state.horse.y = 1500;
    state.cam.x = 1180; state.cam.y = 1470;
  }
}

// ---------------------------------------------------------------- main loop
resetGame();
state.mode = 'title';
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(parseInt(shotParam, 10) || 1);

let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (state.shot) {
    // Frozen, reproducible frame: advance only cosmetic animation a touch.
    state.time += dt * 0.35;
    updateParticles(dt * 0.35);
    updateAmbient(dt);
  } else {
    update(dt);
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
