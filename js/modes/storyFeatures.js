// Things that make swimming around Coral Atoll fun (Story mode):
//  - currents: streams of fast water you can ride. One loops round the lagoon, two more shoot out
//    through the passes to the Old Wreck and to the Blue.
//  - sparkle trails: glowing plankton along the routes, chiming higher and higher as you collect
//    them in a row. They come back after a while.
//  - Gnash, a grumpy (but not really bad) shark who chases you in chapter 4.
// Pure logic, no rendering, so it can be tested in Node. Call setupAtoll() with the story map
// active (StoryRun does).
import { clamp, damp, dampAngle, lerp, wrapAngle, smoothstep } from '../core/utils.js';
import { groundH, useMap } from '../world/heights.js';
import { ATOLL } from '../world/storyMap.js';

const TAU = Math.PI * 2;

// ---------------- currents ----------------
export const CURRENT_SPEED = 13;      // how fast the water carries you (m/s), on top of your own speed
const CORE = 2.5, EDGE = 4.5;         // full push inside CORE metres of the middle of the stream, none past EDGE

export function smoothPath(points, loop, step = 2) {
  const n = points.length, at = (i) => points[loop ? (i + n) % n : clamp(i, 0, n - 1)];
  const raw = [];
  const segs = loop ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const len = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const k = Math.max(2, Math.ceil(len / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), z: cr(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  if (!loop) raw.push({ ...points[n - 1] });
  for (const p of raw) p.y = clamp(p.y, groundH(p.x, p.z) + 1.8, -1.6);
  // direction at each point, and distance along the stream
  let s = 0;
  raw.forEach((p, i) => {
    const q = raw[loop ? (i + 1) % raw.length : Math.min(i + 1, raw.length - 1)], o = raw[loop ? (i - 1 + raw.length) % raw.length : Math.max(i - 1, 0)];
    const dx = q.x - o.x, dy = q.y - o.y, dz = q.z - o.z, l = Math.hypot(dx, dy, dz) || 1;
    p.dx = dx / l; p.dy = dy / l; p.dz = dz / l;
    if (i) s += Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y, p.z - raw[i - 1].z);
    p.s = s;
  });
  return { pts: raw, loop, length: s };
}

const ring = (r, y, n, start = 0, dir = 1) => Array.from({ length: n }, (_, i) => {
  const a = start + dir * i / n * TAU;
  return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
});

// the active map's currents and sparkles (Coral Atoll's, or an Open World's)
export let CURRENTS = null;
export let SPARKLES = null;
let atoll = null;
export function setFlow(currents, sparkles) { CURRENTS = currents; SPARKLES = sparkles; }

export function setupAtoll() {
  useMap('story');
  if (atoll) { setFlow(atoll.currents, atoll.sparkles); return; }
  CURRENTS = [
    // round the lagoon, anticlockwise seen from above (east -> north -> west -> south)
    { id: 'loop', name: 'Lagoon Loop', ...smoothPath(ring(70, -3.2, 14, 0, -1), true) },
    // out through the east pass to the Old Wreck
    { id: 'east', name: 'East Pass', ...smoothPath([{ x: 74, y: -3.5, z: 32 }, { x: 90, y: -4, z: 35 }, { x: 108, y: -5, z: 40 }, { x: 128, y: -8, z: 50 }, { x: 140, y: -12, z: 56 }], false) },
    // and back in through the west pass from the Blue
    { id: 'west', name: 'West Pass', ...smoothPath([{ x: -150, y: -10, z: -4 }, { x: -128, y: -6, z: -2 }, { x: -106, y: -4.5, z: 0 }, { x: -86, y: -3.5, z: -4 }, { x: -68, y: -3.2, z: -14 }], false) },
  ];
  SPARKLES = [];
  const trail = (pts, every = 3.2, lift = 0) => {
    const P = smoothPath(pts, false, 1);
    for (let s = 0; s < P.length; s += every) {
      const p = P.pts.find((q) => q.s >= s) || P.pts[P.pts.length - 1];
      SPARKLES.push({ x: p.x, y: Math.min(p.y + lift, -0.8), z: p.z });
    }
  };
  // along the currents (in the middle of the stream: grab them as you whizz by)
  for (const c of CURRENTS) for (let i = 0; i < c.pts.length; i += 4) { const p = c.pts[i]; SPARKLES.push({ x: p.x, y: p.y, z: p.z }); }
  // routes between the places
  const H = ATOLL;
  trail([{ x: 0, y: -4, z: 92 }, { x: 4, y: -5, z: 80 }, { x: -2, y: -4, z: 68 }]);
  trail([{ x: 2, y: -3, z: 50 }, { x: 20, y: -4, z: 46 }, { x: H.cave.x - 10, y: -5, z: H.cave.z - 4 }]);
  trail([{ x: H.garden.x - 10, y: -4, z: H.garden.z + 26 }, { x: H.garden.x - 4, y: -4, z: H.garden.z + 12 }]);
  trail([{ x: H.kelp.x + 22, y: -6, z: H.kelp.z + 10 }, { x: H.kelp.x + 8, y: -8, z: H.kelp.z + 2 }]);
  trail([{ x: -10, y: -3, z: -40 }, { x: -4, y: -3, z: -60 }, { x: 0, y: -3, z: -74 }]);
  SPARKLES.forEach((p, i) => { p.id = i; });
  atoll = { currents: CURRENTS, sparkles: SPARKLES };
}

// How the water moves at a point: { x, y, z } velocity (zero outside the currents), plus which current.
// With `yaw` (the way the dolphin faces), a current only carries you if you swim along with it:
// cross it or swim against it and it leaves you alone; turn out of it and it lets you go.
const _flow = { x: 0, y: 0, z: 0, id: null, k: 0 };
export function flowAt(p, yaw) {
  _flow.x = _flow.y = _flow.z = 0; _flow.id = null; _flow.k = 0;
  if (!CURRENTS) return _flow;
  let best = EDGE, bp = null, bc = null;
  for (const c of CURRENTS) {
    for (let i = 0; i < c.pts.length; i += 2) {
      const q = c.pts[i], d = Math.abs(q.x - p.x) + Math.abs(q.z - p.z);
      if (d > EDGE * 2.5) continue;
      const dd = Math.hypot(q.x - p.x, (q.y - p.y) * 1.3, q.z - p.z);
      if (dd < best) { best = dd; bp = q; bc = c; }
    }
  }
  if (!bp) return _flow;
  // fade in at the start and out at the end of one-way streams
  let k = clamp((EDGE - best) / (EDGE - CORE), 0, 1);
  if (!bc.loop) k *= clamp(bp.s / 6, 0, 1) * clamp((bc.length - bp.s) / 8, 0, 1);
  if (yaw !== undefined) {
    const h = Math.hypot(bp.dx, bp.dz) || 1;
    const along = (Math.sin(yaw) * bp.dx + Math.cos(yaw) * bp.dz) / h;   // 1 = with it, -1 = against it
    k *= smoothstep(0.35, 0.75, along);
  }
  _flow.x = bp.dx * CURRENT_SPEED * k; _flow.y = bp.dy * CURRENT_SPEED * k; _flow.z = bp.dz * CURRENT_SPEED * k;
  _flow.id = bc.id; _flow.k = k;
  return _flow;
}

// ---------------- sparkles ----------------
export const SPARKLE_RADIUS = 2.1;
export const SPARKLE_RESPAWN = 75;    // seconds until a collected sparkle comes back

export class Sparkles {
  constructor() { this.gone = new Map(); this.count = 0; this.streak = 0; this.streakTimer = 0; }
  isGone(id) { return this.gone.has(id); }
  // returns the sparkles collected this frame
  update(dt, p, t) {
    const got = [];
    this.streakTimer -= dt;
    if (this.streakTimer <= 0) this.streak = 0;
    for (const [id, at] of this.gone) if (t - at > SPARKLE_RESPAWN) this.gone.delete(id);
    for (const s of SPARKLES || []) {
      if (Math.abs(s.x - p.x) > 3 || Math.abs(s.z - p.z) > 3 || this.gone.has(s.id)) continue;
      if (Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) > SPARKLE_RADIUS) continue;
      this.gone.set(s.id, t);
      this.count++; this.streak++; this.streakTimer = 1.6;
      got.push({ ...s, streak: this.streak });
    }
    return got;
  }
}

// ---------------- Gnash the shark ----------------
export const SHARK = {
  patrolSpeed: 5, chaseSpeed: 12.5, sight: 34, turnRate: 1.5, bite: 3.2, tiredTime: 4.5, giveUp: 9,
};
export class Shark {
  constructor(home) {
    this.pos = { x: home.x, y: -5, z: home.z };
    this.home = { ...home };
    this.yaw = 0; this.pitch = 0; this.speed = SHARK.patrolSpeed; this.roll = undefined;
    this.state = 'patrol';   // patrol | chase | tired | away | caught | friend
    this.timer = 0; this.t = Math.random() * 10;
    this.hideZones = [];     // { x, z, r }: places where he can't find you (kelp)
  }
  hidden(p) { return this.hideZones.some((h) => Math.hypot(p.x - h.x, p.z - h.z) < h.r); }
  // returns 'bump' when he catches up with you
  update(dt, player) {
    this.t += dt;
    const d = Math.hypot(player.x - this.pos.x, player.y - this.pos.y, player.z - this.pos.z);
    let target, speed = SHARK.patrolSpeed;
    if (this.state === 'patrol') {
      const a = this.t * 0.18;
      target = { x: this.home.x + Math.cos(a) * 16, y: -6, z: this.home.z + Math.sin(a) * 16 };
      if (d < SHARK.sight && !this.hidden(player)) { this.state = 'chase'; this.timer = 0; this.events?.push('spotted'); }
    } else if (this.state === 'chase') {
      target = player; speed = SHARK.chaseSpeed;
      this.timer += dt;
      if (this.hidden(player) || this.timer > SHARK.giveUp || d > SHARK.sight * 1.6) { this.state = 'tired'; this.timer = 0; this.events?.push('lost'); }
      else if (d < SHARK.bite) { this.state = 'tired'; this.timer = 0; return 'bump'; }
    } else if (this.state === 'tired') {
      target = this.home; speed = 4;
      this.timer += dt;
      if (this.timer > SHARK.tiredTime) this.state = 'patrol';
    } else if (this.state === 'away' || this.state === 'caught' || this.state === 'friend') {
      target = this.home; speed = this.state === 'away' ? 9 : 3;
    }
    if (this.state === 'caught') { this.yaw += Math.sin(this.t * 6) * dt * 2; this.speed = 0.5; return null; }   // struggling in the net
    const dx = target.x - this.pos.x, dy = (target.y ?? -5) - this.pos.y, dz = target.z - this.pos.z;
    const want = Math.atan2(dx, dz);
    const turn = clamp(wrapAngle(want - this.yaw), -SHARK.turnRate * dt, SHARK.turnRate * dt);
    this.yaw = wrapAngle(this.yaw + turn);
    this.pitch = damp(this.pitch, clamp(Math.atan2(dy, Math.hypot(dx, dz) + 1), -0.5, 0.5), 3, dt);
    this.speed = damp(this.speed, Math.hypot(dx, dz) < 2 ? 1 : speed, 2.5, dt);
    const cp = Math.cos(this.pitch);
    this.pos.x += Math.sin(this.yaw) * cp * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * cp * this.speed * dt;
    this.pos.y += Math.sin(this.pitch) * this.speed * dt;
    this.pos.y = clamp(this.pos.y, groundH(this.pos.x, this.pos.z) + 1.5, -1.2);
    return null;
  }
}

export { lerp, dampAngle };
