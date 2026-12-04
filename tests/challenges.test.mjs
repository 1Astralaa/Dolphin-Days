// Challenge mode tests: every course can be finished by a simple autopilot, rings sit in open water,
// medal times and rival speeds are fair, and Trick Show / Ring Rush score sensibly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DolphinController } from '../js/dolphin/controller.js';
import { groundH } from '../js/world/heights.js';
import { DOLPHIN } from '../js/config.js';
import { CHALLENGES, ChallengeRun, challengeById, medalFor, saveResult, buildPath } from '../js/modes/challenges.js';
import { clamp, wrapAngle } from '../js/core/utils.js';

const DT = 1 / 60;
const VERBOSE = process.env.DD_VERBOSE;

// A simple autopilot: steer at the next ring, boost on the straights, jump for rings in the air.
export function botInput(c, g, skill = 1) {
  const dx = g.x - c.pos.x, dy = g.y - c.pos.y, dz = g.z - c.pos.z;
  const h = Math.hypot(dx, dz);
  // touching the shore sends you back, so steer round islands: the heading nearest the goal whose
  // next few metres are open water
  let head = Math.atan2(dx, dz);
  if (c.mode === 'swim' && !g.jump) {
    const reach = Math.min(45, h);
    const clearFor = (a) => { for (let k = 3; k <= reach; k += 3) if (groundH(c.pos.x + Math.sin(a) * k, c.pos.z + Math.cos(a) * k) > -2.2) return k - 3; return reach; };
    let best = -Infinity, pick = head;
    for (let o = -Math.PI; o <= Math.PI; o += 0.15) {
      const score = clearFor(head + o) - Math.abs(o) * 6 + (c.botHead !== undefined && Math.abs(wrapAngle(head + o - c.botHead)) < 0.3 ? 4 : 0);
      if (score > best) { best = score; pick = head + o; }
    }
    c.botHead = head = pick;
  }
  const yawErr = wrapAngle(head - c.yaw);
  const x = clamp(-yawErr * 3, -1, 1);
  const want = Math.atan2(dy, Math.max(h, 1));
  let y = clamp(want / DOLPHIN.pitchMax * 1.6, -1, 1);
  let jump = false;
  if (g.jump) {
    y = h < 22 ? 1 : 0.3;
    jump = h < 13 && h > 6 && c.mode === 'swim' && Math.abs(yawErr) < 0.3;
  }
  // a less skilled swimmer only boosts some of the time
  const boostOk = skill >= 1 || (c.t % 4) < 4 * skill;
  return { x, y, boost: Math.abs(yawErr) < 0.9 && boostOk, jump };
}

function play(def, { skill = 1, max = 240, seed = 1 } = {}) {
  const run = new ChallengeRun(def, seed);
  const c = new DolphinController();
  c.pos.x = run.start.x; c.pos.y = run.start.y; c.pos.z = run.start.z; c.yaw = run.start.yaw;
  let t = 0, stuck = 0, lastNext = 0;
  const idle = { x: 0, y: 0, boost: false, jump: false, throttle: 0 }; // held at the start during the countdown
  while (t < max && run.state !== 'done') {
    t += DT;
    const g = run.ring;
    const inp = run.inputLocked ? idle : g ? botInput(c, g, skill) : idle;
    const ev = c.update(DT, inp, t);
    run.update(DT, c, ev);
    if (run.next !== lastNext) { lastNext = run.next; stuck = 0; } else stuck += DT;
    if (stuck > 25 && def.type !== 'tricks') break;
  }
  return { run, c, t };
}

test('every ring sits in open water and every course starts in the sea', () => {
  for (const def of CHALLENGES) {
    const run = new ChallengeRun(def);
    const s = run.start;
    assert.ok(groundH(s.x, s.z) < -3, `${def.id}: start is too shallow`);
    for (const [i, g] of run.rings.entries()) {
      const floor = groundH(g.x, g.z);
      assert.ok(floor < g.y - g.r - 0.8, `${def.id} ring ${i}: too close to the floor (${floor.toFixed(1)} vs ${g.y})`);
      if (g.jump) assert.ok(floor < -5, `${def.id} ring ${i}: jump ring over shallow water`);
    }
    // the way between rings is swimmable
    const pts = [s, ...run.rings];
    for (let i = 1; i < pts.length; i++) {
      for (let k = 0; k <= 10; k++) {
        const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k / 10, z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k / 10;
        assert.ok(groundH(x, z) < -2.5, `${def.id}: shallow water between rings ${i - 1} and ${i}`);
      }
    }
  }
});

test('ring courses can be finished, and the medal times are fair', () => {
  for (const def of CHALLENGES.filter((d) => d.type === 'rings')) {
    const { run, t } = play(def);
    assert.equal(run.state, 'done', `${def.id}: autopilot got stuck at ring ${run.next} after ${t.toFixed(0)} s`);
    const time = run.result.time;
    if (VERBOSE) console.log(def.id, 'autopilot', time.toFixed(1), 's; medals', def.medals);
    // a good (autopilot) run earns gold, a sloppy one still gets bronze
    assert.ok(time <= def.medals[0], `${def.id}: autopilot ${time.toFixed(1)} s misses gold ${def.medals[0]}`);
    assert.ok(time > def.medals[0] * 0.7, `${def.id}: gold ${def.medals[0]} is far too easy (${time.toFixed(1)} s)`);
    const slow = play(def, { skill: 0.6 });
    if (VERBOSE) console.log(def.id, 'sloppy', slow.run.result?.time.toFixed(1));
    assert.equal(slow.run.state, 'done');
    assert.ok(slow.run.result.time <= def.medals[2], `${def.id}: sloppy run ${slow.run.result.time.toFixed(1)} misses bronze`);
  }
});

test('races: rivals follow the course, the autopilot can win, a slow swimmer loses', () => {
  for (const def of CHALLENGES.filter((d) => d.type === 'race')) {
    const { run } = play(def);
    assert.equal(run.state, 'done', `${def.id}: autopilot didn't finish`);
    if (VERBOSE) console.log(def.id, 'path', run.path.total.toFixed(0), 'm', run.rivals.map((r) => `${r.id}~${(run.path.total / r.base).toFixed(1)}s`).join(' '));
    if (VERBOSE) console.log(def.id, 'autopilot', run.result.time.toFixed(1), 'place', run.result.place, run.rivals.map((r) => `${r.id}:${r.finished ? r.time.toFixed(1) : 'dnf'}`).join(' '));
    assert.equal(run.result.place, 1, `${def.id}: autopilot should win`);
    // rivals never swim through the sea floor or out of the water
    for (const p of run.path.pts) assert.ok(p.y > groundH(p.x, p.z) + 1 && p.y <= -0.7, `${def.id}: rival path out of the water`);
    const slow = play(def, { skill: 0.55 });
    if (VERBOSE) console.log(def.id, 'sloppy place', slow.run.result?.place, slow.run.result?.time.toFixed(1));
    assert.ok(slow.run.result.place > 1, `${def.id}: a slow swimmer shouldn't win`);
  }
});

test('race positions update as rivals are overtaken', () => {
  const run = new ChallengeRun(challengeById('reef-cup'));
  run.state = 'running'; run.pS = 0;
  run.rivals.forEach((r, i) => { r.s = 10 * (i + 1); });
  assert.equal(run.place, 4);
  run.pS = 25;
  assert.equal(run.place, 2);
});

test('trick show scores jumps, spins and combos', () => {
  const def = challengeById('trick-show');
  const run = new ChallengeRun(def);
  const c = new DolphinController();
  c.pos.x = run.start.x; c.pos.z = run.start.z; c.pos.y = -1; c.yaw = run.start.yaw;
  let t = 0;
  // an autopilot that keeps leaping and spinning while turning in a big circle
  while (run.state !== 'done' && t < 90) {
    t += DT;
    const inp = run.inputLocked ? { x: 0, y: 0, boost: false, jump: false, throttle: 0 }
      : c.mode === 'air' ? { x: 1, y: 0, boost: true, jump: false }
      : { x: 0.25, y: c.depth > 2 ? 0.6 : 0, boost: true, jump: c.depth < 3 };
    run.update(DT, c, c.update(DT, inp, t));
  }
  if (VERBOSE) console.log('trick show autopilot score', run.score, 'medals', def.medals);
  assert.equal(run.state, 'done');
  assert.ok(run.score >= def.medals[1], `spammy autopilot ${run.score} should reach silver`);
  assert.ok(run.score < def.medals[0] * 2.5, `gold ${def.medals[0]} too easy (${run.score})`);
});

test('ring rush keeps making reachable rings and the clock runs out without them', () => {
  const def = challengeById('ring-rush');
  const { run } = play(def, { max: 400, seed: 3 });
  if (VERBOSE) console.log('ring rush autopilot rings', run.score, 'medals', def.medals);
  assert.equal(run.state, 'done', 'the clock eventually wins');
  assert.ok(run.score >= def.medals[1], `autopilot only got ${run.score} rings`);
  for (const g of run.rings) assert.ok(groundH(g.x, g.z) < g.y - g.r - 0.5 && Math.hypot(g.x, g.z) < 310, 'rush ring in a bad spot');
});

test('medals and personal bests', () => {
  const rings = challengeById('reef-rings');
  assert.equal(medalFor(rings, rings.medals[0] - 1), 0);
  assert.equal(medalFor(rings, rings.medals[2] + 1), -1);
  assert.equal(medalFor(challengeById('reef-cup'), 0, 3), 2);
  assert.equal(medalFor(challengeById('rio-race'), 0, 2), -1);
  const prog = {};
  assert.ok(saveResult(prog, { id: 'reef-rings', type: 'rings', time: 40, medal: 2 }));
  assert.ok(!saveResult(prog, { id: 'reef-rings', type: 'rings', time: 45, medal: -1 }));
  assert.ok(saveResult(prog, { id: 'reef-rings', type: 'rings', time: 30, medal: 1 }));
  assert.deepEqual(prog['reef-rings'], { best: 30, medal: 1 });
});

test('rival paths are smooth', () => {
  const p = buildPath([{ x: 0, y: -2, z: 120 }, { x: 30, y: -2, z: 110 }, { x: 50, y: -3, z: 90 }]);
  for (let i = 1; i < p.pts.length; i++) assert.ok(p.L[i] - p.L[i - 1] < 4, 'path step too long');
});

// ---------- the Free Swim map ----------
import { SHELLS, Explore } from '../js/modes/explore.js';
import { PLACES } from '../js/world/heights.js';

test('every golden shell can be reached by the dolphin', () => {
  assert.equal(SHELLS.length, 40);
  for (const [i, s] of SHELLS.entries()) {
    const g = groundH(s.x, s.z);
    assert.ok(Math.hypot(s.x, s.z) < DOLPHIN.worldRadius - 20, `shell ${i} is outside the world`);
    if (s.air) {
      assert.ok(g < -4 && s.y > 1 && s.y < 4.2, `shell ${i}: air shells need deep water below and must be low enough to jump to`);
    } else {
      assert.ok(s.y < -0.8, `shell ${i} is out of the water (y ${s.y.toFixed(1)})`);
      // the dolphin rides floorClearance above the floor and needs room to swim there
      assert.ok(s.y - g > 0.6 && g < -1.8, `shell ${i}: too close to the floor or in water too shallow to swim (floor ${g.toFixed(1)}, y ${s.y.toFixed(1)})`);
    }
  }
});

test('places get discovered and shells collected once', () => {
  const ex = new Explore({ found: [], shells: [] });
  assert.equal(ex.placeCount, 1, 'Palm Island is known from the start');
  const hole = PLACES.find((p) => p.id === 'hole');
  let ev = ex.update({ x: hole.x, y: -10, z: hole.z });
  assert.ok(ev.some((e) => e.type === 'discover' && e.place.id === 'hole'));
  assert.ok(!ex.update({ x: hole.x, y: -10, z: hole.z }).length, 'only discovered once');
  const s = SHELLS[3];
  ev = ex.update({ x: s.x + 1, y: s.y, z: s.z });
  assert.ok(ev.some((e) => e.type === 'shell' && e.i === 3));
  assert.equal(ex.shellCount, 1);
});

test('the dolphin can swim to every place without getting stuck', () => {
  // a straight-line autopilot from the start to each place, steering round islands it bumps into
  for (const p of PLACES.filter((q) => q.id !== 'palm')) {
    const c = new DolphinController();
    let t = 0, reached = false;
    while (t < 120 && !reached) {
      t += DT;
      const ev = c.update(DT, botInput(c, { x: p.x, y: -2, z: p.z }), t);
      void ev;
      reached = Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < p.r;
    }
    assert.ok(reached, `couldn't reach ${p.name} (got to ${c.pos.x.toFixed(0)}, ${c.pos.z.toFixed(0)})`);
  }
});
