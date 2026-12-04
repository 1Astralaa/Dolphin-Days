// Story mode: every place is open water on Coral Atoll, the currents carry you, sparkles can be
// collected, Gnash gives chase, and an autopilot can play every chapter from start to end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, StoryRun, STORY_SPOTS, cleanName, DEFAULT_NAME, CAST } from '../js/modes/story.js';
import { setupAtoll, flowAt, CURRENTS, SPARKLES, Sparkles, Shark, CURRENT_SPEED } from '../js/modes/storyFeatures.js';
import { DolphinController } from '../js/dolphin/controller.js';
import { groundH, useMap, mapLimit } from '../js/world/heights.js';
import { ATOLL_LIMIT } from '../js/world/storyMap.js';

setupAtoll();

test('story places are in open water on the atoll', () => {
  const { AT, HOOPS, CAVE_RINGS, CLAMS, HATCHLINGS, KNOTS } = STORY_SPOTS;
  const pts = { ...AT };
  CAVE_RINGS.forEach((p, i) => { pts[`cave${i}`] = p; });
  HATCHLINGS.forEach((p, i) => { pts[`baby${i}`] = p; });
  KNOTS.forEach((p, i) => { pts[`knot${i}`] = p; });
  for (const c of CHAPTERS) {
    for (const [id, p] of Object.entries(c.cast)) pts[`${c.id}-${id}`] = p;
    c.steps.forEach((s, i) => {
      for (const [id, p] of Object.entries({ ...s.moveCast, ...s.place })) pts[`${c.id}-${i}-${id}`] = p;
    });
  }
  for (const [k, p] of Object.entries(pts)) {
    const g = groundH(p.x, p.z);
    assert.ok(g < -4, `${k} is in water deep enough to swim (${g.toFixed(1)} m)`);
    assert.ok(p.y < -0.5 && p.y > g + 1, `${k} sits between the sea floor and the surface (${p.y} / ${g.toFixed(1)})`);
    assert.ok(Math.hypot(p.x, p.z) < ATOLL_LIMIT - 10, `${k} is inside the map`);
  }
  // hoops hang over deep enough water to jump from
  for (const h of HOOPS) assert.ok(groundH(h.x, h.z) < -8, 'hoop over deep water');
  // clams sit on the sea floor
  for (const c of CLAMS) assert.ok(Math.abs(c.y - groundH(c.x, c.z) - 0.9) < 1e-6);
  assert.equal(CLAMS.filter((c) => c.pearl).length, 3);
});

test('the story map is smaller and has its own limit', () => {
  assert.equal(mapLimit(), ATOLL_LIMIT);
  useMap('main');
  assert.ok(mapLimit() > ATOLL_LIMIT * 2);
  useMap('story');
});

test('currents run through open water and carry you along', () => {
  assert.equal(CURRENTS.length, 3);
  for (const c of CURRENTS) {
    for (const p of c.pts) {
      assert.ok(groundH(p.x, p.z) < -4, `${c.id} current over water at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
      assert.ok(p.y > groundH(p.x, p.z) + 1 && p.y < -1, `${c.id} current between floor and surface`);
    }
  }
  // in the middle of a stream: full speed along it; a little way off: nothing
  const loop = CURRENTS[0], q = loop.pts[20];
  const f = flowAt(q);
  assert.equal(f.id, 'loop');
  assert.ok(Math.abs(Math.hypot(f.x, f.y, f.z) - CURRENT_SPEED) < 0.5);
  assert.equal(flowAt({ x: q.x * 1.18, y: q.y, z: q.z * 1.18 }).id, null);
  // it only carries you when you swim along with it: crossing it or swimming against it, nothing
  const along = Math.atan2(q.dx, q.dz);
  assert.ok(Math.hypot(flowAt(q, along).x, flowAt(q, along).z) > CURRENT_SPEED * 0.8, 'swimming with it: carried');
  assert.equal(Math.hypot(flowAt(q, along + Math.PI / 2).x, flowAt(q, along + Math.PI / 2).z), 0, 'crossing it: left alone');
  assert.equal(Math.hypot(flowAt(q, along + Math.PI).x, flowAt(q, along + Math.PI).z), 0, 'against it: left alone');

  // riding the loop is much quicker than swimming
  const time = (withFlow) => {
    const c = new DolphinController();
    const a = loop.pts[0], b = loop.pts[60];
    Object.assign(c.pos, { x: a.x, y: a.y, z: a.z });
    let t = 0;
    for (; t < 60 && Math.hypot(c.pos.x - b.x, c.pos.z - b.z) > 5; t += 1 / 30) {
      // follow the stream: aim at the point a little way ahead
      let k = 0, bd = Infinity;
      loop.pts.forEach((p, i) => { const d = Math.hypot(p.x - c.pos.x, p.z - c.pos.z); if (d < bd) { bd = d; k = i; } });
      const g = loop.pts[(k + 4) % loop.pts.length];
      c.update(1 / 30, { x: 0, y: 0, boost: false, jump: false, aimYaw: Math.atan2(g.x - c.pos.x, g.z - c.pos.z), aimPitch: Math.atan2(g.y - c.pos.y, 8), flow: withFlow ? flowAt(c.pos, c.yaw) : null }, t);
    }
    return t;
  };
  const slow = time(false), fast = time(true);
  assert.ok(fast < slow * 0.6, `the current is quicker (${fast.toFixed(1)} s vs ${slow.toFixed(1)} s)`);
});

test('sparkles are collected and come back later', () => {
  assert.ok(SPARKLES.length > 80, `${SPARKLES.length} sparkles`);
  for (const s of SPARKLES) assert.ok(groundH(s.x, s.z) < s.y - 0.5 && s.y < -0.5, 'sparkle in the water');
  const sp = new Sparkles();
  const a = SPARKLES[0], b = SPARKLES[1];
  const got = sp.update(0.1, a, 0);
  assert.ok(got.length >= 1 && got[0].streak === 1);
  assert.equal(sp.update(0.1, a, 1).length, 0, 'only once');
  assert.equal(sp.update(0.1, b, 1.2).filter((s) => s.id === b.id)[0]?.streak ?? 2, 2, 'a quick second one adds to the streak');
  assert.ok(sp.update(0.1, a, 200).length >= 1, 'it comes back');
});

test('Gnash chases you, and loses you in the kelp', () => {
  const s = new Shark({ x: 0, z: 0 });
  s.events = [];
  s.hideZones = [{ x: 100, z: 100, r: 20 }];
  s.pos = { x: 0, y: -5, z: 0 };
  const you = { x: 20, y: -5, z: 0 };
  s.update(0.1, you);
  assert.equal(s.state, 'chase');
  let bumped = false;
  for (let i = 0; i < 200 && !bumped; i++) bumped = s.update(0.05, you) === 'bump';
  assert.ok(bumped, 'he catches you if you stay still');
  const s2 = new Shark({ x: 0, z: 0 }); s2.events = []; s2.hideZones = [{ x: 100, z: 100, r: 20 }]; s2.pos = { x: 70, y: -5, z: 66 };
  s2.update(0.1, { x: 80, y: -5, z: 78 });
  assert.equal(s2.state, 'chase');
  s2.update(0.1, { x: 100, y: -5, z: 100 });
  assert.equal(s2.state, 'tired', 'hidden in the kelp');
});

test('names are cleaned up and default to Kai', () => {
  assert.equal(cleanName('  Bubbles  '), 'Bubbles');
  assert.equal(cleanName('<b>x</b>'), 'bx/b');
  assert.equal(cleanName('A'.repeat(40)).length, 12);
  const save = { name: '', chapter: 0, done: false, met: [] };
  const run = new StoryRun(0, save);
  while (run.dialog) run.advance();
  run.update(0.016, { pos: { ...CHAPTERS[0].steps[1].to }, mode: 'swim' });
  while (run.dialog) run.advance();
  assert.equal(run.prompt, 'name');
  run.setName('   ');
  assert.equal(save.name, DEFAULT_NAME);
  assert.match(run.dialog.lines[0], /Kai!/);
});

// ---- the autopilot ----
const aimAt = (c, t, dy = 2) => ({ aimYaw: Math.atan2(t.x - c.pos.x, t.z - c.pos.z), aimPitch: Math.max(-1, Math.min(1, Math.atan2(t.y - c.pos.y, Math.hypot(t.x - c.pos.x, t.z - c.pos.z) + dy))) });
const base = (c) => ({ x: 0, y: 0, boost: false, jump: false, throttle: 1, strafe: 0, aimYaw: c.yaw, aimPitch: 0 });

// jump on the spot: dive, then boost straight up and jump
function jumpInput(c, mem, deep = 7) {
  if (c.depth < 3 && !mem.rising) mem.diving = true;
  if (mem.diving && c.depth > deep) { mem.diving = false; mem.rising = true; }
  if (c.depth > deep) mem.rising = true;
  return { ...base(c), boost: !!mem.rising, jump: mem.rising && c.depth < 1.2, aimPitch: mem.rising ? 1.1 : -0.9 };
}

function botInput(run, c, mem) {
  const s = run.step;
  if (c.mode === 'air') {
    mem.rising = mem.diving = false;
    const spin = s.type === 'copy' || s.spinHint;
    return { ...base(c), strafe: spin ? 1 : 0 };
  }
  if (s.type === 'copy') {
    if (run.phase === 'show') return { ...base(c), throttle: 0 };
    return jumpInput(c, mem, s.rounds[run.round].spins >= 2 ? 8 : 6);
  }
  if (s.type === 'hoops') {
    // line up behind the hoop, then charge through it and leap
    const h = s.hoops[run.ring];
    const dx = Math.sin(h.dir), dz = Math.cos(h.dir);
    const runUp = { x: h.x - dx * 34, y: -7, z: h.z - dz * 34 };
    if (mem.hoop !== run.ring) { mem.hoop = run.ring; mem.lined = false; }
    if (!mem.lined) {
      if (Math.hypot(c.pos.x - runUp.x, c.pos.z - runUp.z) < 5) mem.lined = true;
      return { ...base(c), ...aimAt(c, runUp) };
    }
    const along = (h.x - c.pos.x) * dx + (h.z - c.pos.z) * dz;
    if (along < -8) { mem.lined = false; return base(c); }   // missed: go round again
    return { ...base(c), boost: true, jump: along < 17 && c.depth < 1.5, aimYaw: Math.atan2(h.x - c.pos.x, h.z - c.pos.z), aimPitch: along < 22 ? 0.9 : -0.05 };
  }
  mem.rising = mem.diving = false;
  const t = run.target;
  if (!t) return { ...base(c), throttle: 0 };
  const far = Math.hypot(t.x - c.pos.x, t.z - c.pos.z) > 25;
  return { ...base(c), ...aimAt(c, t), boost: far || ['tag', 'escort', 'rings'].includes(s.type) };
}

function playChapter(index, save, log) {
  const run = new StoryRun(index, save);
  const c = new DolphinController();
  const st = run.start;
  c.pos.x = st.x; c.pos.y = st.y; c.pos.z = st.z; c.yaw = st.yaw;
  const mem = {};
  const dt = 1 / 30;
  let t = 0, lastStep = -1, stepTime = 0;
  const stuck = [], seen = new Set();
  for (let i = 0; i < 30 * 600 && run.state !== 'done'; i++) {
    t += dt;
    if (run.dialog) { run.advance(); continue; }
    if (run.prompt === 'name') { run.setName('Bubbles'); continue; }
    if (run.stepIndex !== lastStep) {
      if (lastStep >= 0 && log) log.push(`${run.def.id} ${run.def.steps[lastStep].type}: ${stepTime.toFixed(0)} s`);
      lastStep = run.stepIndex; stepTime = 0; Object.keys(mem).forEach((k) => delete mem[k]);
    }
    stepTime += dt;
    if (stepTime > 150) { stuck.push(`${run.def.id} step ${run.stepIndex} (${run.step.type}) at ${c.pos.x.toFixed(0)}, ${c.pos.z.toFixed(0)}`); break; }
    const inp = { ...botInput(run, c, mem), flow: c.mode === 'swim' ? run.flow(c.pos, c.yaw) : null };
    const ev = c.update(dt, inp, t);
    for (const e of run.update(dt, c, ev)) seen.add(e.type);
  }
  return { run, t, stuck, seen };
}

test('an autopilot can play the whole story', () => {
  const save = { name: '', chapter: 0, done: false, met: [] };
  const seen = new Set();
  for (let i = 0; i < CHAPTERS.length; i++) {
    const log = [];
    const r = playChapter(i, save, log);
    r.seen.forEach((e) => seen.add(e));
    assert.deepEqual(r.stuck, [], `chapter ${i + 1} doesn't get stuck (${log.join(', ')})`);
    assert.equal(r.run.state, 'done', `chapter ${i + 1} (${r.run.def.title}) can be finished`);
    assert.ok(r.t < 300, `chapter ${i + 1} takes a few minutes at most (${r.t.toFixed(0)} s)`);
    console.log(`  chapter ${i + 1} "${r.run.def.title}": ${r.t.toFixed(0)} s (${log.join(', ')})`);
  }
  assert.equal(save.name, 'Bubbles');
  for (const id of ['shelly', 'rio', 'zip', 'gnash']) assert.ok(save.met.includes(id), `met ${CAST[id].name}`);
  for (const e of ['sparkle', 'ride', 'ring', 'copied', 'tag', 'clam', 'found', 'gnashSpotted', 'knot', 'freed']) assert.ok(seen.has(e), `saw a "${e}" event`);
});
