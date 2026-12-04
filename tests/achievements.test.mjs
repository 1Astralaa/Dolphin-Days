import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Achievements, ACHIEVEMENTS, SETS } from '../js/modes/achievements.js';
import { DolphinController } from '../js/dolphin/controller.js';

const ctx = (progress = {}, found = [], got = []) => ({ progress, explore: { found: new Set(found), got: new Set(got), placeCount: found.length, shellCount: got.length } });

test('achievements come in separate sets, each with unique ids', () => {
  const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
  assert.equal(ids.size, ACHIEVEMENTS.length);
  for (const s of SETS) assert.ok(ACHIEVEMENTS.some((a) => a.set === s.id), `set ${s.id} has achievements`);
  for (const a of ACHIEVEMENTS) assert.ok(SETS.some((s) => s.id === a.set), `${a.id} belongs to a set`);
  assert.deepEqual(SETS.map((s) => s.id).sort(), ['challenges', 'roam', 'story', 'tricks']);
});

test('a fresh save unlocks nothing', () => {
  const ach = new Achievements();
  assert.deepEqual(ach.check(ctx()), []);
  assert.equal(ach.count().got, 0);
});

test('jumps and spins unlock trick achievements, once', () => {
  const ach = new Achievements();
  ach.onSplash({ airTime: 0.2, height: 0.3, spins: 0 }); // a tiny hop does not count
  assert.equal(ach.stats.jumps || 0, 0);
  ach.onSplash({ airTime: 1.2, height: 4.5, spins: 2 });
  const got = ach.check(ctx()).map((a) => a.id);
  for (const id of ['leap', 'spin1', 'spin2', 'air4']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('spin3'));
  assert.deepEqual(ach.check(ctx()), [], 'already unlocked ones are not repeated');
  assert.equal(ach.progress(ACHIEVEMENTS.find((a) => a.id === 'jumps100'), ctx()), 1);
});

test('free roam and challenge achievements read saved progress', () => {
  const ach = new Achievements();
  const got = ach.check(ctx({ 'rio-race': { best: 20, medal: 0, place: 1 } }, ['palm', 'cove', 'hole', 'wreck'], ['s1'])).map((a) => a.id);
  for (const id of ['explorer', 'shell1', 'gold1', 'rio']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('cartographer'));
});

test('the hardest trick goals can be reached by the real dolphin', () => {
  // in the Blue Hole: dive deep, then boost straight up and spin: about the best jump there is
  const goal = (id) => ACHIEVEMENTS.find((a) => a.id === id).goal;
  let best = { height: 0, spins: 0, airTime: 0 };
  for (const depth of [15, 22, 30]) {
    const c = new DolphinController();
    c.pos.x = 240; c.pos.z = 250; c.pos.y = -1;
    let t = 0, rising = false;
    for (let i = 0; i < 60 * 20; i++) {
      const dt = 1 / 60; t += dt;
      if (c.pos.y < -depth) rising = true;
      const inp = c.mode === 'air' ? { x: 1, y: 0, boost: false, jump: false, spin: 1 }
        : { x: 0, y: rising ? 1 : -1, boost: rising, jump: rising && c.pos.y > -1 };
      for (const e of c.update(dt, inp, t)) {
        if (e.type === 'splash') {
          best = { height: Math.max(best.height, e.height), spins: Math.max(best.spins, e.spins), airTime: Math.max(best.airTime, e.airTime) };
          rising = false;
        }
      }
    }
  }
  assert.ok(best.height >= goal('air65'), `height ${best.height.toFixed(1)}`);
  assert.ok(best.airTime >= goal('hang'), `air time ${best.airTime.toFixed(2)}`);
  assert.ok(best.spins >= goal('spin3'), `spins ${best.spins}`);
});
