// Open World: a brand new ocean every time you play. generateOpenWorld(seed) lays out a start
// island, a handful of named places of different kinds (islands, a lighthouse, an arch, a blue
// hole, a shipwreck, sunken ruins, a kelp forest, coral gardens, a lagoon), golden shells, sparkle
// trails, a few currents between places, and the animals who'll ask you for help. It's about the
// size of Free Swim's archipelago.
// Pure JS (no three.js), so it can be tested in Node. useOpenWorld(world) makes it the active map.
import { smoothstep, fbm, noise2, clamp, rng, range, pick, TAU } from '../core/utils.js';
import { registerMap, useMap, isleH, isleT, smax } from './heights.js';

export const OPEN_LIMIT = 560;
export const OPEN_EXTENT = 640;
const R_MAX = 470;          // places stay inside this radius

// ---------- names ----------
const NAMES = {
  island: [['Coconut', 'Sunny', 'Gull', 'Pebble', 'Mango', 'Seashell', 'Breezy', 'Starfish', 'Papaya', 'Driftwood', 'Pelican', 'Sandy'], ['Island', 'Key', 'Isle', 'Cay']],
  cove: [['Turtle', 'Hidden', 'Sunset', 'Lazy', 'Moonlight', 'Secret'], ['Cove', 'Lagoon']],
  lighthouse: [['Lighthouse', 'Beacon', 'Lantern', 'Watchtower', 'Signal'], ['Rock', 'Point', 'Crag']],
  arch: [['Arch', 'Rainbow', 'Keyhole', 'Whale', 'Gull'], ['Rock', 'Gate', 'Arch']],
  hole: [['The Blue Hole', 'The Deep Eye', 'Midnight Hole', 'Whale Well', 'The Big Blue']],
  wreck: [['Old', 'Sleepy', 'Barnacle', 'Captain Coral\'s', 'Lost', 'Rusty'], ['Shipwreck', 'Galleon', 'Wreck']],
  ruins: [['Sunken Ruins', 'Old Temple', 'Lost City', 'Mossy Columns', 'Sleeping Statue']],
  kelp: [['Kelp Forest', 'Whispering Kelp', 'Green Maze', 'Swaying Woods', 'Tangle Wood']],
  garden: [['Coral', 'Rainbow', 'Bubble', 'Anemone', 'Seahorse', 'Clownfish'], ['Garden', 'Reef', 'Patch', 'Meadow']],
};
function nameFor(r, type, used) {
  for (let k = 0; k < 40; k++) {
    const parts = NAMES[type].map((list) => pick(r, list));
    const n = parts.join(' ');
    // no two places with the same name, or starting with the same word (Sandy Isle and Sandy Key)
    if (!used.has(n) && !used.has(`first:${parts[0]}`)) { used.add(n); used.add(`first:${parts[0]}`); return n; }
  }
  return `${NAMES[type][0][0]} ${used.size}`;
}

// the animals who give quests
const FRIEND_NAMES = ['Bubbles', 'Marlo', 'Tilly', 'Squirt', 'Coralie', 'Finnegan', 'Pip', 'Nemo', 'Splash', 'Wavey', 'Dot', 'Sunny', 'Ripple', 'Sandy', 'Kip'];
const FRIEND_KINDS = [
  { kind: 'turtle', icon: '🐢', colour: '#7bd389', scale: 1.3 },
  { kind: 'dolphin', icon: '🐬', colour: '#ffb0c8', colours: { back: '#c0577a', side: '#ffb0c8', fin: '#d77396', mouth: '#8f3a5a' } },
  { kind: 'dolphin', icon: '🐬', colour: '#ffd36e', colours: { back: '#b0822a', side: '#ffd36e', fin: '#d4a441', mouth: '#7a5a1d' } },
  { kind: 'sailfish', icon: '🐟', colour: '#5fb7ff' },
  { kind: 'turtle', icon: '🐢', colour: '#a5e8ff', scale: 1.1 },
];
const THINGS = ['lucky pearl', 'shiny pebble', 'favourite shell', 'starfish badge', 'little toy boat', 'golden ring'];

// What kind of place each site gets. The first few are always there; the rest are a surprise.
const ALWAYS = ['hole', 'wreck', 'ruins', 'kelp', 'arch', 'lighthouse'];
const EXTRA = ['island', 'island', 'cove', 'garden', 'garden', 'island'];

export function generateOpenWorld(seed) {
  const r = rng(seed);
  const ox = range(r, -500, 500), oz = range(r, -500, 500);   // shifts the sea-floor noise
  const used = new Set();

  // ---- the start island, near the middle ----
  const start = { type: 'island', x: range(r, -60, 60), z: range(r, -60, 60) };
  const sites = [start];
  // ---- the other places, spread out ----
  const types = [...ALWAYS, ...shuffle(r, [...EXTRA]).slice(0, 3 + Math.floor(r() * 3))];
  shuffle(r, types);
  for (const type of types) {
    for (let k = 0; k < 400; k++) {
      const a = r() * TAU, d = range(r, 150, R_MAX), x = Math.cos(a) * d, z = Math.sin(a) * d;
      const gap = k < 300 ? 150 : 115;
      if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < gap)) continue;
      sites.push({ type, x, z });
      break;
    }
  }

  // ---- islands ----
  const isles = [];
  const ph = () => [range(r, -3, 3), range(r, -3, 3), range(r, -3, 3)];
  const places = [];
  sites.forEach((s, i) => {
    const id = `p${i}`;
    const P = { id, type: s.type, x: s.x, z: s.z, name: nameFor(r, s.type, used), r: 50 };
    if (s === start) { P.r = 90; P.start = true; }
    if (s.type === 'island' || s.type === 'cove') {
      const I = { id, x: s.x, z: s.z, r: s === start ? range(r, 30, 38) : range(r, 16, 30), ph: ph(), hill: range(r, 5, 10) };
      if (s.type === 'cove') {
        I.r = range(r, 26, 32);
        const a = r() * TAU;
        I.lagoon = { x: s.x + Math.cos(a) * I.r * 0.55, z: s.z + Math.sin(a) * I.r * 0.55, r: I.r * 0.55 };
      }
      isles.push(I); P.isle = I; P.r = Math.max(P.r, I.r * 2.4);
    } else if (s.type === 'lighthouse') {
      const I = { id, x: s.x, z: s.z, r: range(r, 13, 17), ph: ph(), hill: range(r, 8, 10), rocky: true };
      isles.push(I); P.isle = I; P.r = 60;
    } else if (s.type === 'arch') {
      const a = r() * Math.PI, dx = Math.cos(a) * 11, dz = Math.sin(a) * 11;
      const A = { id: `${id}a`, x: s.x - dx, z: s.z - dz, r: 6.5, ph: ph(), hill: 9, rocky: true };
      const B = { id: `${id}b`, x: s.x + dx, z: s.z + dz, r: 6.5, ph: ph(), hill: 9, rocky: true };
      isles.push(A, B); P.arch = { a: A, b: B, x: s.x, z: s.z, span: 22, top: 11.5 }; P.r = 55;
    } else if (s.type === 'hole') P.r = 48;
    else if (s.type === 'wreck') P.r = 45;
    else if (s.type === 'ruins') P.r = 55;
    else if (s.type === 'kelp') P.r = 60;
    else if (s.type === 'garden') P.r = 50;
    places.push(P);
  });

  const W = { seed, places, isles, start: places[0], ox, oz };
  W.ground = (x, z) => groundOf(W, x, z);
  W.reef = (x, z) => reefOf(W, x, z);
  W.id = 'open';
  W.limit = OPEN_LIMIT; W.extent = OPEN_EXTENT;

  // everything below reads the sea floor, so make this world active while placing things
  registerMap(W); useMap('open');
  W.spawn = spawnPoint(W, r);
  W.shells = shellSpots(W, r);
  W.currents = currentLines(W, r);
  W.sparkles = sparkleSpots(W, r);
  W.friends = friends(W, r);
  return W;
}

function shuffle(r, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- the sea floor ----------
function groundOf(W, x, z) {
  const d0 = Math.hypot(x, z);
  let h = -16 + 5.5 * fbm(x * 0.0055 + W.ox, z * 0.0055 + W.oz, 3) - 1 + 0.25 * noise2(x * 0.3, z * 0.3);
  h += 0.9 * fbm(x * 0.035 + W.oz, z * 0.035 - W.ox, 2);
  h -= smoothstep(OPEN_LIMIT, OPEN_LIMIT + 140, d0) * 10;          // deep sea past the edge
  for (const I of W.isles) {
    const dx = x - I.x, dz = z - I.z;
    if (dx * dx + dz * dz < (I.r * 3.4) ** 2) h = smax(h, isleH(I, x, z), 2);
  }
  for (const P of W.places) {
    const d = Math.hypot(x - P.x, z - P.z);
    if (d > 75) continue;
    if (P.type === 'hole') {
      // a ring of reef around a deep, dark pit
      h = smax(h, -17 + 9.5 * Math.exp(-(((d - 34) / 7.5) ** 2)), 2);
      h += (-50 + 2 * noise2(x * 0.2, z * 0.2) - h) * smoothstep(27, 17, d);
    } else if (P.type === 'garden') {
      // a mound of coral heads
      h = smax(h, -12 + 6.5 * Math.exp(-((d / 26) ** 2)) + 1.2 * noise2(x * 0.15, z * 0.15) * smoothstep(30, 10, d), 2);
    } else {
      const bed = { wreck: [-21, 45], ruins: [-13, 52], kelp: [-20, 65] }[P.type];
      if (bed) h += (bed[0] + 0.6 * fbm(x * 0.05, z * 0.05, 2) - h) * smoothstep(bed[1], bed[1] * 0.6, d);
    }
  }
  return h;
}
function reefOf(W, x, z) {
  let a = 0;
  for (const I of W.isles) {
    const ti = isleT(I, x, z);
    if (ti < 3) a = Math.max(a, smoothstep(2.6, 1.9, ti) * smoothstep(1.05, 1.35, ti));
  }
  for (const P of W.places) {
    const d = Math.hypot(x - P.x, z - P.z);
    if (P.type === 'hole') a = Math.max(a, Math.exp(-(((d - 33) / 6) ** 2)));
    if (P.type === 'garden') a = Math.max(a, Math.exp(-((d / 24) ** 2)));
  }
  return clamp(a, 0, 1);
}

// in open water, not too shallow, inside the map
const wet = (W, x, z, deep = -5) => W.ground(x, z) < deep && Math.hypot(x, z) < R_MAX + 40;

function spawnPoint(W, r) {
  const S = W.start;
  for (let k = 0; k < 200; k++) {
    const a = r() * TAU, d = S.isle.r + range(r, 14, 26), x = S.x + Math.cos(a) * d, z = S.z + Math.sin(a) * d;
    if (!wet(W, x, z, -6)) continue;
    // facing along the coast, so the island is on one side and the open sea on the other
    return { x, y: -3, z, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI / 2 };
  }
  return { x: S.x + S.isle.r + 30, y: -3, z: S.z, yaw: 0 };
}

// ---------- golden shells ----------
export const OPEN_SHELLS = 30;
function shellSpots(W, r) {
  const S = [];
  const floor = (x, z, up = 1.2) => { if (wet(W, x, z, -3)) S.push({ x, z, y: W.ground(x, z) + up }); };
  // two or three by every place, and one to jump for by some islands
  for (const P of W.places) {
    for (let k = 0, n = 0; k < 40 && n < 2 + (P.type === 'hole' || P.type === 'wreck' ? 1 : 0); k++) {
      const a = r() * TAU, d = range(r, 6, P.isle ? P.isle.r * 2.2 : 30);
      const before = S.length;
      floor(P.x + Math.cos(a) * d, P.z + Math.sin(a) * d);
      if (S.length > before) n++;
    }
    if (P.arch) S.push({ x: P.x, z: P.z, y: 3.6, air: true });       // right under the arch
  }
  // the rest out in the open sea
  for (let k = 0; k < 2000 && S.length < OPEN_SHELLS; k++) {
    const a = r() * TAU, d = range(r, 60, R_MAX), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (W.places.some((p) => Math.hypot(p.x - x, p.z - z) < p.r)) continue;
    if (S.some((s) => Math.hypot(s.x - x, s.z - z) < 40)) continue;
    floor(x, z);
  }
  return S.slice(0, OPEN_SHELLS);
}

// ---------- currents: a few fast streams from place to place ----------
function currentLines(W, r) {
  const out = [];
  const P = W.places;
  const tries = shuffle(r, P.flatMap((a, i) => P.slice(i + 1).map((b) => [a, b])));
  for (const [a, b] of tries) {
    if (out.length >= 3) break;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 140 || d > 330) continue;
    // from just outside one place to just outside the other, gently curving
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d, nx = -dz, nz = dx, bend = range(r, -40, 40);
    const pts = [];
    let ok = true;
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, s = 0.12 + 0.76 * u;
      const x = a.x + dx * d * s + nx * bend * Math.sin(Math.PI * u), z = a.z + dz * d * s + nz * bend * Math.sin(Math.PI * u);
      if (!wet(W, x, z, -7)) { ok = false; break; }
      pts.push({ x, y: -3.5, z });
    }
    if (!ok) continue;
    // and the whole line must stay over open water
    let clear = true;
    for (let i = 0; i < pts.length - 1 && clear; i++) for (let u = 0; u <= 1; u += 0.1) {
      const x = pts[i].x + (pts[i + 1].x - pts[i].x) * u, z = pts[i].z + (pts[i + 1].z - pts[i].z) * u;
      if (!wet(W, x, z, -6.5)) { clear = false; break; }
    }
    if (!clear) continue;
    if (out.some((c) => c.from === a.id || c.to === b.id)) continue;
    out.push({ id: `c${out.length}`, name: `To ${b.name}`, from: a.id, to: b.id, points: pts, loop: false });
  }
  return out;
}

// ---------- sparkle trails: from the start island out towards a few places ----------
function sparkleSpots(W, r) {
  const out = [];
  const S = W.start;
  for (const P of W.places.slice(1)) {
    if (r() < 0.35) continue;
    const d = Math.hypot(P.x - S.x, P.z - S.z), dx = (P.x - S.x) / d, dz = (P.z - S.z) / d;
    const wob = range(r, 0, TAU);
    for (let s = S.isle.r * 2.4; s < Math.min(d - P.r * 0.5, S.isle.r * 2.4 + 120); s += 3.4) {
      const x = S.x + dx * s + -dz * Math.sin(s * 0.05 + wob) * 6, z = S.z + dz * s + dx * Math.sin(s * 0.05 + wob) * 6;
      if (!wet(W, x, z, -4)) continue;
      out.push({ x, y: Math.max(W.ground(x, z) + 1.5, -3 + Math.sin(s * 0.08) * 1.2), z });
    }
  }
  // and a few loose clouds of them round places
  for (const P of W.places) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = range(r, P.r * 0.6, P.r * 1.1), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
      if (wet(W, x, z, -4)) out.push({ x, y: Math.max(W.ground(x, z) + 1.5, -2.5), z });
    }
  }
  out.forEach((p, i) => { p.id = i; });
  return out;
}

// ---------- animals with a favour to ask ----------
function friends(W, r) {
  const names = shuffle(r, [...FRIEND_NAMES]);
  const homes = shuffle(r, W.places.slice());
  const out = [];
  for (const P of homes) {
    if (out.length >= 5) break;
    // somewhere in open water by the place
    let at = null;
    for (let k = 0; k < 80 && !at; k++) {
      const a = r() * TAU, d = P.isle ? P.isle.r * range(r, 2, 2.8) : range(r, 12, 26), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
      if (wet(W, x, z, -6)) at = { x, y: clamp(-3.5, W.ground(x, z) + 1.6, -2.5), z };
    }
    if (!at) continue;
    const look = pick(r, FRIEND_KINDS);
    out.push({ id: `f${out.length}`, name: names[out.length], home: P.id, at, look, quest: null });
  }
  // what each one asks for: find a lost thing, a race, or take something to another friend
  const kinds = shuffle(r, ['find', 'race', 'deliver', 'find', 'race']);
  out.forEach((f, i) => {
    const others = W.places.filter((p) => p.id !== f.home);
    const kind = kinds[i % kinds.length];
    if (kind === 'deliver' && out.length > 1) {
      const to = out[(i + 1 + Math.floor(r() * (out.length - 1))) % out.length];
      f.quest = { kind, to: to.id, thing: pick(r, ['a birthday card', 'a basket of sea grapes', 'a message in a bottle', 'a pretty shell']) };
    } else if (kind === 'race') {
      // a race to a place not too far away
      // to a place not too far away, in a straight line over open water (the racer can't swim round islands)
      const near = others.filter((p) => Math.hypot(p.x - f.at.x, p.z - f.at.z) < 320).sort((a, b) => Math.hypot(a.x - f.at.x, a.z - f.at.z) - Math.hypot(b.x - f.at.x, b.z - f.at.z));
      for (const P of near) {
        const to = raceGoal(W, P, r);
        if (clearLine(W, f.at, to)) { f.quest = { kind: 'race', place: P.id, to }; break; }
      }
      if (f.quest) return;
      const P = pick(r, others);
      f.quest = { kind: 'find', place: P.id, thing: pick(r, THINGS), at: findSpot(W, P, r) };
      return;
    } else {
      const P = pick(r, others);
      f.quest = { kind: 'find', place: P.id, thing: pick(r, THINGS), at: findSpot(W, P, r) };
    }
  });
  return out;
}
function findSpot(W, P, r) {
  for (let k = 0; k < 80; k++) {
    const a = r() * TAU, d = range(r, 6, P.isle ? P.isle.r * 2.4 : 28), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    if (wet(W, x, z, -4)) return { x, y: W.ground(x, z) + 1.1, z };
  }
  return { x: P.x, y: Math.min(-1.5, W.ground(P.x, P.z) + 1.1), z: P.z };
}
export function clearLine(W, a, b, deep = -4.5) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 4);
  for (let i = 0; i <= n; i++) if (W.ground(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n) > deep) return false;
  return true;
}
function raceGoal(W, P, r) {
  for (let k = 0; k < 80; k++) {
    const a = r() * TAU, d = P.isle ? P.isle.r * range(r, 2.2, 2.8) : range(r, 5, 25), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    if (wet(W, x, z, -6)) return { x, y: -3, z };
  }
  return { x: P.x, y: -3, z: P.z };
}

// a new, random seed
export function newSeed() { return (Math.random() * 2 ** 31) >>> 0; }
