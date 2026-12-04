// Open World: every new world is different, everything in it is reachable in open water, and its
// places, shells and quests can all be done.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateOpenWorld, clearLine, OPEN_LIMIT } from '../js/world/openMap.js';
import { OpenRun } from '../js/modes/openRun.js';
import { flowAt, CURRENTS } from '../js/modes/storyFeatures.js';
import { groundH, mapInfo } from '../js/world/heights.js';

const SEEDS = [1, 2, 3, 7, 42, 1234, 99999, 2026, 31337, 8675309];

test('each seed makes a different world, and the same seed the same one', () => {
  const names = SEEDS.map((s) => generateOpenWorld(s).places.map((p) => p.name).join());
  assert.equal(new Set(names).size, SEEDS.length);
  assert.equal(generateOpenWorld(42).places.map((p) => p.name).join(), names[SEEDS.indexOf(42)]);
});

test('worlds have the places, shells, currents and friends they need, all in open water', () => {
  for (const seed of SEEDS) {
    const W = generateOpenWorld(seed);
    assert.equal(mapInfo().id, 'open');
    assert.ok(W.places.length >= 9, `seed ${seed}: ${W.places.length} places`);
    for (const t of ['island', 'hole', 'wreck', 'ruins', 'kelp', 'arch', 'lighthouse']) assert.ok(W.places.some((p) => p.type === t), `seed ${seed} has a ${t}`);
    assert.equal(new Set(W.places.map((p) => p.name)).size, W.places.length, 'names are unique');
    for (const p of W.places) assert.ok(Math.hypot(p.x, p.z) < OPEN_LIMIT - 60, `${p.name} is well inside the map`);
    // islands stand out of the water
    for (const p of W.places.filter((q) => q.isle)) assert.ok(groundH(p.x, p.z) > 1, `seed ${seed}: ${p.name} is an island (${groundH(p.x, p.z).toFixed(1)})`);
    const hole = W.places.find((p) => p.type === 'hole');
    assert.ok(groundH(hole.x, hole.z) < -40, 'the blue hole is deep');
    // the dolphin starts in the sea, by the start island
    const s = W.spawn;
    assert.ok(groundH(s.x, s.z) < -5, `seed ${seed}: spawn in open water`);
    assert.ok(Math.hypot(s.x - W.start.x, s.z - W.start.z) < W.start.isle.r + 30, 'spawn is by the start island');
    assert.equal(W.shells.length, 30);
    for (const sh of W.shells) assert.ok(sh.air || (sh.y < -0.5 && sh.y > groundH(sh.x, sh.z)), `seed ${seed}: shell at ${sh.x.toFixed(0)},${sh.z.toFixed(0)} is underwater above the floor`);
    assert.ok(W.currents.length >= 2, `seed ${seed}: ${W.currents.length} currents`);
    assert.ok(W.sparkles.length > 100);
    assert.ok(W.friends.length >= 4, `seed ${seed}: ${W.friends.length} friends`);
    for (const f of W.friends) {
      assert.ok(groundH(f.at.x, f.at.z) < -5, `${f.name} lives in open water`);
      if (f.quest.kind === 'race') assert.ok(clearLine(W, f.at, f.quest.to), `${f.name}'s race is over open water`);
      if (f.quest.kind === 'find') assert.ok(f.quest.at.y < -0.5 && f.quest.at.y > groundH(f.quest.at.x, f.quest.at.z), 'the lost thing is underwater');
    }
  }
});

test('currents carry you along in an Open World', () => {
  const W = generateOpenWorld(5);
  const run = new OpenRun(W);
  assert.equal(CURRENTS, run.currents);
  const c = run.currents[0], p = c.pts[Math.floor(c.pts.length / 2)];
  const f = flowAt(p, Math.atan2(p.dx, p.dz));
  assert.equal(f.id, c.id);
  assert.ok(f.k > 0.9);
});

// play a whole world by teleporting about: every place, shell and quest
function playAll(seed) {
  const W = generateOpenWorld(seed);
  const run = new OpenRun(W, { name: 'Pip' });
  const ctrl = { pos: { ...W.spawn }, mode: 'swim' };
  const all = [...run.take()];
  const tick = (n = 1) => { for (let i = 0; i < n; i++) all.push(...run.update(1 / 30, ctrl)); };
  const talk = () => { for (let k = 0; run.dialog && k < 20; k++) { run.advance(); all.push(...run.take()); } };
  const goTo = (p) => { ctrl.pos = { x: p.x, y: Math.min(p.y ?? -3, -1), z: p.z }; tick(2); };
  talk();
  tick(60);
  for (let round = 0; round < 3; round++) {
    for (const f of W.friends) {
      if (f.quest.done) continue;
      goTo(run.npcs[f.id].pos);
      assert.ok(run.dialog, `seed ${seed}: ${f.name} talks to you`);
      const said = run.dialog.lines.join(' ');
      talk();
      assert.ok(run.quest && run.quest.f === f, `${f.name}'s quest started: ${said} / ${run.quest?.f.name}`);
      assert.ok(run.target, 'there is somewhere to go');
      if (f.quest.kind === 'race') goTo(f.quest.to);       // straight there: faster than any racer
      else goTo(run.target);
      if (run.target) goTo(run.target);                    // the lost thing back to its owner
      assert.ok(f.quest.done, `${f.name}'s ${f.quest.kind} quest is done`);
      talk(); ctrl.pos = { x: 2000, y: -3, z: 2000 }; tick(60);   // away from everyone
    }
  }
  for (const s of W.shells) { ctrl.pos = { ...s }; tick(2); }
  for (const p of W.places) goTo({ x: p.x, z: p.z });
  return { W, run, all };
}

test('every place, shell and quest can be done', () => {
  for (const seed of SEEDS.slice(0, 5)) {
    const { W, run, all } = playAll(seed);
    assert.equal(run.found.size, W.places.length);
    assert.equal(run.got.size, 30);
    assert.equal(run.questsDone, W.friends.length);
    assert.ok(run.allDone, `seed ${seed}: all done`);
    assert.equal(all.filter((e) => e.type === 'allDone').length, 1);
    assert.equal(all.filter((e) => e.type === 'questDone').length, W.friends.length);
    assert.ok(run.objective.includes(`${W.friends.length} / ${W.friends.length} friends`));
  }
});

test('a race can be lost, and tried again', () => {
  let W, f;
  for (const seed of SEEDS) { W = generateOpenWorld(seed); f = W.friends.find((x) => x.quest.kind === 'race'); if (f) break; }
  const run = new OpenRun(W);
  const ctrl = { pos: { ...W.spawn }, mode: 'swim' };
  while (run.dialog) run.advance();
  for (let i = 0; i < 60; i++) run.update(1 / 30, ctrl);
  ctrl.pos = { ...run.npcs[f.id].pos };
  run.update(1 / 30, ctrl);
  while (run.dialog) run.advance();
  assert.equal(run.quest.phase, 'race');
  // stay put: the racer gets there first
  const evs = [];
  for (let i = 0; i < 30 * 60 && run.quest; i++) evs.push(...run.update(1 / 30, ctrl));
  assert.ok(evs.some((e) => e.type === 'raceLost'));
  assert.ok(!f.quest.done);
  while (run.dialog) run.advance();
  assert.ok(Math.hypot(run.npcs[f.id].pos.x - f.at.x, run.npcs[f.id].pos.z - f.at.z) < 1, 'the racer is back home');
});
