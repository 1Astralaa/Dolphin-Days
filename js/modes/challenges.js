// Challenge mode: the challenge list and the rules that run one (rings, rivals, tricks, timers).
// Pure logic with no three.js, so it can be tested in Node. challengeView.js draws it.
//
// Kinds of challenge:
//   rings  - swim through every ring in order, as fast as you can
//   race   - the same, against rival animals who follow the course
//   tricks - score as many points as you can from jumps and spins before time runs out
//   rush   - endless: each ring you reach adds time; how many can you get?
import { groundH } from '../world/heights.js';
import { clamp, lerp, rng, range, wrapAngle, TAU } from '../core/utils.js';

// ---------- courses ----------
// Rings are given as [angle around the island (degrees, 0 = the starting beach side), distance from
// the island's centre, height (negative = underwater)]. Rings above the water need a jump.
const P = ([deg, r, y, size]) => {
  const a = deg * Math.PI / 180;
  return { x: Math.sin(a) * r, y, z: Math.cos(a) * r, r: size || (y > 0 ? 2.7 : 2.3), jump: y > 0 };
};

export const RIVALS = {
  shelly: { name: 'Shelly', kind: 'turtle', blurb: 'a friendly sea turtle', colour: '#9fd66b' },
  rio: { name: 'Rio', kind: 'dolphin', blurb: 'a show-off spinner dolphin', colour: '#ff9fb4' },
  zip: { name: 'Zip', kind: 'sailfish', blurb: 'the fastest fish on the reef', colour: '#7fc6ff' },
};

export const CHALLENGES = [
  {
    id: 'reef-rings', type: 'rings', name: 'Reef Rings', icon: '◎',
    desc: 'Swim through all the rings along the reef.',
    rings: [[0, 112, -2], [18, 100, -2.5], [36, 92, -1.6], [54, 90, -3], [72, 90, -2], [90, 95, -1.5],
      [108, 98, -2.8], [126, 100, -2], [144, 105, -1.6], [162, 105, -2.5], [180, 100, -2], [198, 108, -1.6]],
    medals: [25, 31, 42],             // gold / silver / bronze: seconds
  },
  {
    id: 'island-lap', type: 'rings', name: 'Island Lap', icon: '⟳',
    desc: 'A full lap of the island. Dive deep, and jump for the rings in the air!',
    rings: [[0, 125, -2], [20, 130, -8], [40, 125, -3], [60, 116, 2.6], [80, 112, -2], [100, 122, -9],
      [120, 116, -2], [140, 108, 2.6], [160, 116, -3], [180, 122, -2], [200, 135, -2], [220, 122, -9],
      [240, 112, -2], [260, 112, 2.6], [280, 116, -2], [300, 126, -9], [320, 130, -2], [340, 126, 2.6], [358, 120, -1.6]],
    medals: [58, 70, 90],
  },
  {
    id: 'rio-race', type: 'race', name: 'Race Rio', icon: '⚑',
    desc: 'Rio the spinner dolphin thinks nobody can beat them. Prove them wrong!',
    rivals: ['rio'],
    rings: [[0, 112, -2], [-20, 105, -3], [-40, 115, -2], [-60, 125, -5], [-80, 118, -2], [-100, 108, -2.5],
      [-120, 112, -2], [-140, 125, -6], [-160, 118, -2], [-180, 108, -2]],
  },
  {
    id: 'reef-cup', type: 'race', name: 'Reef Cup', icon: '🏆',
    desc: 'The big race round the island against Shelly, Rio and Zip.',
    rivals: ['shelly', 'rio', 'zip'],
    rings: [[0, 118, -2], [20, 128, -6], [40, 122, -2], [60, 112, -2.5], [80, 114, -2], [100, 124, -7],
      [120, 116, -2], [140, 112, -3], [160, 118, -2], [180, 124, -5], [200, 132, -2], [220, 120, -6],
      [240, 112, -2], [260, 112, -2.5], [280, 118, -2], [300, 126, -6], [320, 130, -2], [340, 124, -3], [358, 118, -1.8]],
  },
  {
    id: 'trick-show', type: 'tricks', name: 'Trick Show', icon: '★',
    desc: 'One minute to wow the crowd. Big jumps, spins and quick combos score the most.',
    time: 60, medals: [20000, 12000, 5000],
  },
  {
    id: 'ring-rush', type: 'rush', name: 'Ring Rush', icon: '∞',
    desc: 'Endless rings! Each one adds time to the clock. How far can you go?',
    time: 20, medals: [40, 25, 12],
  },
];
export const challengeById = (id) => CHALLENGES.find((c) => c.id === id);

// How fast each rival swims (m/s) in each race.
const RIVAL_SPEED = { shelly: 12, rio: 14.8, zip: 15.6 };

// ---------- geometry helpers ----------
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (v) => Math.hypot(v.x, v.y, v.z);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

// Give each ring a facing (the direction you swim through it): mostly level so rings stand upright.
function orientRings(rings, start) {
  rings.forEach((g, i) => {
    const prev = i ? rings[i - 1] : start, next = rings[i + 1];
    const d1 = sub(g, prev), d2 = next ? sub(next, g) : d1;
    const l1 = len(d1) || 1, l2 = len(d2) || 1;
    const n = { x: d1.x / l1 + d2.x / l2, y: (d1.y / l1 + d2.y / l2) * 0.25, z: d1.z / l1 + d2.z / l2 };
    const l = len(n) || 1;
    g.n = { x: n.x / l, y: n.y / l, z: n.z / l };
  });
}

// Where the dolphin starts: a little before the first ring, lined up with the course.
function startFor(rings) {
  const a = rings[0], b = rings[1];
  const d = sub(b, a); const l = Math.hypot(d.x, d.z) || 1;
  const s = { x: a.x - d.x / l * 24, y: -1.2, z: a.z - d.z / l * 24 };
  s.yaw = Math.atan2(a.x - s.x, a.z - s.z);
  return s;
}

// A smooth path through the rings (for rivals to follow), sampled into short straight pieces.
// Kept between the sea floor and just under the surface.
export function buildPath(points, perSeg = 14) {
  const out = [];
  const n = points.length;
  const at = (i) => points[clamp(i, 0, n - 1)];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let k = 0; k < perSeg; k++) {
      const t = k / perSeg, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), z: cr(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  out.push({ ...points[n - 1] });
  for (const p of out) p.y = clamp(p.y, groundH(p.x, p.z) + 1.2, -0.7);
  const L = [0];
  for (let i = 1; i < out.length; i++) L.push(L[i - 1] + len(sub(out[i], out[i - 1])));
  return { pts: out, L, perSeg, total: L[L.length - 1] };
}
// Position + heading at distance s along a path.
export function pathAt(path, s, out = {}) {
  const { pts, L } = path;
  s = clamp(s, 0, path.total);
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], t = (s - L[lo]) / ((L[hi] - L[lo]) || 1);
  out.x = lerp(a.x, b.x, t); out.y = lerp(a.y, b.y, t); out.z = lerp(a.z, b.z, t);
  out.yaw = Math.atan2(b.x - a.x, b.z - a.z);
  out.pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z) || 1);
  return out;
}

// Ring Rush: pick a spot for the next ring somewhere ahead of the dolphin, in open water.
export function rushRing(from, yaw, n, r) {
  for (let k = 0; k < 60; k++) {
    const a = yaw + range(r, -1, 1) * (k < 30 ? 0.9 : 2.2);
    const d = range(r, 28, 46);
    const x = from.x + Math.sin(a) * d, z = from.z + Math.cos(a) * d;
    if (Math.hypot(x, z) > 300) continue;
    const g = groundH(x, z);
    const jump = n % 4 === 3 && g < -6;
    if (!jump && g > -4.5) continue;
    const y = jump ? 2.6 : clamp(range(r, g + 2.8, -1.4), -9, -1.4);
    return { x, y, z, r: jump ? 2.8 : 2.5, jump };
  }
  // fallback: straight out to sea
  const a = Math.atan2(-from.x, -from.z) + Math.PI;
  return { x: from.x + Math.sin(a) * 35, y: -2, z: from.z + Math.cos(a) * 35, r: 2.5, jump: false };
}

export const medalName = (m) => ['Gold', 'Silver', 'Bronze'][m] || '';
// 0 gold, 1 silver, 2 bronze, -1 none. Lower-is-better for times, higher-is-better for scores.
export function medalFor(def, value, place) {
  if (def.type === 'race') {
    if (place == null) return -1;
    return def.rivals.length === 1 ? (place === 1 ? 0 : -1) : place - 1 <= 2 ? place - 1 : -1;
  }
  const m = def.medals;
  for (let i = 0; i < 3; i++) if (def.type === 'rings' ? value <= m[i] : value >= m[i]) return i;
  return -1;
}

// ---------- one run of a challenge ----------
export class ChallengeRun {
  constructor(def, seed = 1) {
    this.def = def;
    this.rand = rng(seed);
    this.state = 'countdown';            // 'countdown' -> 'running' -> 'done'
    this.count = 3;                      // countdown seconds left
    this.t = 0;                          // race clock
    this.events = [];
    this.next = 0;
    this.prev = null;
    this.result = null;
    if (def.type === 'rings' || def.type === 'race') {
      this.rings = def.rings.map(P);
      this.start = startFor(this.rings);
      orientRings(this.rings, this.start);
    } else {
      this.start = { x: 6, y: -1.2, z: 118, yaw: Math.PI * 0.85 };
      this.rings = [];
    }
    if (def.type === 'race') {
      this.path = buildPath([{ x: this.start.x, y: this.start.y, z: this.start.z }, ...this.rings]);
      // each ring's distance along the rival path
      this.ringS = this.rings.map((_, i) => this.path.L[(i + 1) * this.path.perSeg]);
      const side = [-2.6, 2.6, -5.2];
      this.rivals = def.rivals.map((id, i) => ({
        id, ...RIVALS[id], s: 0, speed: 0, base: RIVAL_SPEED[id], offset: side[i % 3], finished: false, time: 0,
        pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 },
      }));
      for (const rv of this.rivals) this.placeRival(rv);
    }
    if (def.type === 'tricks') {
      this.timeLeft = def.time; this.score = 0; this.combo = 0; this.comboTimer = 0;
    }
    if (def.type === 'rush') {
      this.timeLeft = def.time; this.score = 0;
      this.rings.push(this.makeRushRing(this.start, this.start.yaw));
      this.rings.push(this.makeRushRing(this.rings[0], Math.atan2(this.rings[0].x - this.start.x, this.rings[0].z - this.start.z)));
    }
  }

  makeRushRing(from, yaw) {
    const g = rushRing(from, yaw, this.rings.length, this.rand);
    g.n = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    // face along the way you'll arrive
    const d = sub(g, from), l = Math.hypot(d.x, d.z) || 1;
    g.n = { x: d.x / l, y: 0, z: d.z / l };
    return g;
  }

  get inputLocked() { return this.state === 'countdown'; }
  get ring() { return this.rings[this.next]; }
  get total() { return this.def.type === 'rush' ? Infinity : this.rings.length; }

  // Has the dolphin gone through ring g between its last position and now?
  through(g, a, b) {
    const da = dot(sub(a, g), g.n), db = dot(sub(b, g), g.n);
    if (len(sub(b, g)) < g.r * 0.55) return true;
    if ((da > 0) === (db > 0) || da === db) return false;
    const k = da / (da - db);
    const p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
    return len(sub(p, g)) < g.r * 1.12;
  }

  // Player progress along the course (metres along the rival path), for race positions.
  playerS(pos) {
    if (this.next >= this.rings.length) return Infinity;
    const g = this.rings[this.next];
    const s1 = this.ringS[this.next], s0 = this.next ? this.ringS[this.next - 1] : 0;
    return clamp(s1 - len(sub(pos, g)), s0, s1);
  }

  placeRival(rv) {
    pathAt(this.path, rv.s, rv.pos);
    // a sideways offset so racers don't overlap; narrows as they reach a ring, so they swim through it
    const ringGap = Math.min(...this.ringS.map((r) => Math.abs(r - rv.s)));
    const w = rv.offset * clamp(ringGap / 14, 0.25, 1) * (rv.s < 30 ? 1 : 0.55);
    rv.pos.x += Math.cos(rv.pos.yaw) * w; rv.pos.z -= Math.sin(rv.pos.yaw) * w;
    rv.pos.y = Math.min(rv.pos.y, -0.7);
  }

  get place() {
    if (!this.rivals) return 0;
    return 1 + this.rivals.filter((r) => r.finished ? (this.state !== 'done' || r.time < this.t) : r.s > this.pS).length;
  }

  // dolphin: the controller (pos, mode...). gameEvents: the controller's events this frame.
  update(dt, dolphin, gameEvents) {
    const E = this.events; E.length = 0;
    const pos = dolphin.pos;
    if (this.state === 'countdown') {
      const before = Math.ceil(this.count);
      this.count -= dt;
      if (this.count <= 0) { this.state = 'running'; E.push({ type: 'go' }); }
      else if (Math.ceil(this.count) !== before) E.push({ type: 'count', n: Math.ceil(this.count) });
      this.prev = { ...pos };
      return E;
    }
    if (this.state === 'done') { this.prev = { ...pos }; this.tickRivals(dt); return E; }
    this.t += dt;
    const type = this.def.type;

    // rings
    if (this.rings.length && this.prev) {
      const g = this.rings[this.next];
      if (g && this.through(g, this.prev, pos)) this.passRing(pos);
    }
    this.prev = { ...pos };

    if (type === 'race') { this.pS = this.playerS(pos); this.tickRivals(dt); }

    if (type === 'tricks') {
      this.comboTimer -= dt;
      for (const e of gameEvents) {
        if (e.type === 'breach' && this.comboTimer > 0) this.combo = Math.min(3, this.combo + 1);
        if (e.type === 'breach' && this.comboTimer <= 0) this.combo = 1;
        if (e.type === 'splash' && e.airTime > 0.45) {
          const base = Math.round(40 + e.height * 18 + e.spins * 90 + e.airTime * 25);
          const pts = base * Math.max(1, this.combo);
          this.score += pts;
          this.comboTimer = 3;
          E.push({ type: 'trick', points: pts, combo: this.combo, spins: e.spins, height: e.height });
        }
      }
    }
    if (type === 'tricks' || type === 'rush') {
      this.timeLeft -= dt;
      // a jump in progress still counts: wait for the splash
      if (this.timeLeft <= 0 && !(type === 'tricks' && dolphin.mode === 'air')) this.finish(true);
    }
    return E;
  }

  passRing(pos) {
    const E = this.events, type = this.def.type;
    const i = this.next++;
    E.push({ type: 'ring', i, x: this.rings[i].x, y: this.rings[i].y, z: this.rings[i].z });
    if (type === 'rush') {
      this.score++;
      const bonus = Math.max(1.2, 5 - this.score * 0.1); // less extra time as you go
      this.timeLeft += bonus;
      E[E.length - 1].bonus = bonus;
      const last = this.rings[this.rings.length - 1], before = this.rings[this.rings.length - 2];
      this.rings.push(this.makeRushRing(last, Math.atan2(last.x - before.x, last.z - before.z)));
      return;
    }
    if (this.next >= this.rings.length) this.finish(false);
  }

  tickRivals(dt) {
    if (!this.rivals) return;
    const ramp = clamp(this.t / 1.5, 0.25, 1);
    for (const rv of this.rivals) {
      if (rv.finished) { rv.s += rv.speed * dt * 0.5; rv.speed *= Math.exp(-dt); this.placeRival(rv); continue; }
      // gentle catch-up: rivals ease off a little when far ahead and push when far behind,
      // so races stay close without feeling unfair
      const gap = rv.s - (this.pS ?? 0);
      const rubber = gap > 30 ? 0.97 : gap < -25 ? 1.05 : 1;
      rv.speed = rv.base * rubber * ramp;
      rv.s += rv.speed * dt;
      if (rv.s >= this.path.total) { rv.s = this.path.total; rv.finished = true; rv.time = this.t; this.events.push({ type: 'rivalFinish', id: rv.id }); }
      this.placeRival(rv);
    }
  }

  finish(timeUp) {
    this.state = 'done';
    this.pS = Infinity;
    const def = this.def;
    const r = { id: def.id, type: def.type, timeUp };
    if (def.type === 'rings') r.time = this.t;
    if (def.type === 'race') { r.time = this.t; r.place = this.place; r.of = this.rivals.length + 1; }
    if (def.type === 'tricks' || def.type === 'rush') r.score = this.score;
    r.medal = medalFor(def, def.type === 'rings' ? r.time : r.score, r.place);
    this.result = r;
    this.events.push({ type: 'finish', result: r });
  }
}

// ---------- saved bests ----------
const KEY = 'dolphin-days-progress-v1';
export function loadProgress() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
// Record a result. Returns true when it's a new personal best.
export function saveResult(progress, r) {
  const p = progress[r.id] || {};
  const value = r.type === 'tricks' || r.type === 'rush' ? r.score : r.time;
  const lowerBetter = r.type === 'rings' || r.type === 'race';
  let best = false;
  if (r.type === 'race') {
    if (p.place == null || r.place < p.place || (r.place === p.place && r.time < p.best)) { p.place = r.place; p.best = r.time; best = true; }
  } else if (p.best == null || (lowerBetter ? value < p.best : value > p.best)) { p.best = value; best = true; }
  if (r.medal >= 0 && (p.medal == null || p.medal < 0 || r.medal < p.medal)) p.medal = r.medal;
  if (p.medal == null) p.medal = -1;
  progress[r.id] = p;
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* ignore */ }
  return best;
}

export const fmtTime = (s) => {
  const m = Math.floor(s / 60), r = s - m * 60;
  return m ? `${m}:${r.toFixed(2).padStart(5, '0')}` : `${r.toFixed(2)}`;
};
export const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
export { wrapAngle, TAU };
