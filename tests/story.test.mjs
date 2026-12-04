// Story mode: every place is open water, and an autopilot can play every chapter from start to end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, StoryRun, STORY_SPOTS, cleanName, DEFAULT_NAME, CAST } from '../js/modes/story.js';
import { DolphinController } from '../js/dolphin/controller.js';
import { groundH, ARCH } from '../js/world/heights.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

test('story places are in open water', () => {
  const { AT, RIO_RINGS, PEARLS, HATCHLINGS } = STORY_SPOTS;
  const pts = { ...AT };
  RIO_RINGS.forEach((p, i) => { pts[`ring${i}`] = p; });
  PEARLS.forEach((p, i) => { pts[`pearl${i}`] = p; });
  HATCHLINGS.forEach((p, i) => { pts[`baby${i}`] = p; });
  for (const c of CHAPTERS) for (const [id, p] of Object.entries(c.cast)) pts[`${c.id}-${id}`] = p;
  for (const [k, p] of Object.entries(pts)) {
    const g = groundH(p.x, p.z);
    assert.ok(g < -4, `${k} is in water deep enough to swim (${g.toFixed(1)} m)`);
    assert.ok(p.y < -0.5 && p.y > g + 1, `${k} sits between the sea floor and the surface`);
  }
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
function steer(c, t, { boost = false, throttle = 1 } = {}) {
  const dx = t.x - c.pos.x, dz = t.z - c.pos.z, dy = t.y - c.pos.y;
  return { x: 0, y: 0, boost, jump: false, throttle, strafe: 0, aimYaw: Math.atan2(dx, dz), aimPitch: Math.max(-1, Math.min(1, Math.atan2(dy, Math.hypot(dx, dz) + 2))) };
}
function botInput(run, c, mem) {
  const s = run.step;
  if (c.mode === 'air') return { x: 0, y: 0, boost: false, jump: false, throttle: 1, strafe: s && s.spins ? 1 : 0, aimYaw: c.yaw, aimPitch: 0 };
  if (s.type === 'jump') {
    // dive a little, then boost straight up and jump
    if (c.depth < 3 && !mem.rising) mem.diving = true;
    if (mem.diving && c.depth > 7) { mem.diving = false; mem.rising = true; }
    if (c.depth > 7) mem.rising = true;
    const inp = { x: 0, y: 0, boost: !!mem.rising, jump: mem.rising && c.depth < 1.2, throttle: 1, strafe: 0, aimYaw: c.yaw, aimPitch: mem.rising ? 1.1 : -0.9 };
    return inp;
  }
  if (s.type === 'arch') {
    // line up south of the arch, then charge north along its axis and leap through
    const runUp = { x: ARCH.x, y: -6, z: ARCH.z - 40 };
    if (!mem.lined) {
      if (Math.hypot(c.pos.x - runUp.x, c.pos.z - runUp.z) < 5) mem.lined = true;
      return steer(c, runUp, { boost: false });
    }
    const dz = ARCH.z - c.pos.z;
    return { x: 0, y: 0, boost: true, jump: dz < 22 && c.depth < 1.5, throttle: 1, strafe: 0, aimYaw: Math.atan2(ARCH.x - c.pos.x, 30), aimPitch: dz < 26 ? 0.9 : -0.05 };
  }
  mem.rising = mem.diving = false; mem.lined = false;
  const t = run.target;
  if (!t) return { x: 0, y: 0, boost: false, jump: false, throttle: 0, strafe: 0, aimYaw: c.yaw, aimPitch: 0 };
  const far = Math.hypot(t.x - c.pos.x, t.z - c.pos.z) > 30;
  return steer(c, t, { boost: far });
}

function playChapter(index, save) {
  const run = new StoryRun(index, save);
  const c = new DolphinController();
  const st = run.start;
  c.pos.x = st.x; c.pos.y = st.y; c.pos.z = st.z; c.yaw = st.yaw;
  const mem = {};
  const dt = 1 / 30;
  let t = 0, lastStep = -1, stepTime = 0;
  const stuck = [];
  for (let i = 0; i < 30 * 400 && run.state !== 'done'; i++) {
    t += dt;
    if (run.dialog) { run.advance(); continue; }
    if (run.prompt === 'name') { run.setName('Bubbles'); continue; }
    if (run.stepIndex !== lastStep) { lastStep = run.stepIndex; stepTime = 0; Object.keys(mem).forEach((k) => delete mem[k]); }
    stepTime += dt;
    if (stepTime > 150) { stuck.push(`${run.def.id} step ${run.stepIndex} (${run.step.type})`); break; }
    const inp = botInput(run, c, mem);
    if (run.step.type === 'arch' && mem.lined && c.mode === 'swim' && ARCH.z - c.pos.z < -10) mem.lined = false; // overshot: go round again
    const ev = c.update(dt, inp, t);
    run.update(dt, c, ev);
  }
  return { run, t, stuck };
}

test('an autopilot can play the whole story', () => {
  const save = { name: '', chapter: 0, done: false, met: [] };
  for (let i = 0; i < CHAPTERS.length; i++) {
    const { run, t, stuck } = playChapter(i, save);
    assert.deepEqual(stuck, [], `chapter ${i + 1} doesn't get stuck`);
    assert.equal(run.state, 'done', `chapter ${i + 1} (${run.def.title}) can be finished`);
    assert.ok(t < 300, `chapter ${i + 1} takes a few minutes at most (${t.toFixed(0)} s)`);
    console.log(`  chapter ${i + 1} "${run.def.title}": ${t.toFixed(0)} s`);
  }
  assert.equal(save.name, 'Bubbles');
  for (const id of ['shelly', 'rio', 'zip']) assert.ok(save.met.includes(id), `met ${CAST[id].name}`);
});
