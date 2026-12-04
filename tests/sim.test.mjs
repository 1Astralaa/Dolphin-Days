// Headless gameplay tests: run with `node --test tests/`
// They drive the real DolphinController with scripted input and check the movement rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DolphinController } from '../js/dolphin/controller.js';
import { groundH, waveH } from '../js/world/heights.js';
import { DOLPHIN } from '../js/config.js';
import { rng } from '../js/core/utils.js';

const DT = 1 / 60;
function run(ctrl, seconds, inputFn, t0 = 0, onStep) {
  const events = [];
  let t = t0;
  for (let i = 0; i < seconds / DT; i++) {
    t += DT;
    const ev = ctrl.update(DT, inputFn(t), t);
    events.push(...ev.map((e) => ({ ...e, t })));
    assertSane(ctrl, t);
    onStep?.(ctrl, t);
  }
  return { events, t };
}
function assertSane(c, t) {
  for (const v of [c.pos.x, c.pos.y, c.pos.z, c.yaw, c.pitch, c.roll, c.speed]) assert.ok(Number.isFinite(v), `non-finite state at t=${t}`);
  if (c.mode === 'swim') {
    assert.ok(c.pos.y >= groundH(c.pos.x, c.pos.z) + DOLPHIN.floorClearance - 0.05, `below sea floor at t=${t}`);
    assert.ok(c.pos.y <= waveH(c.pos.x, c.pos.z, t) + 0.05, `swimming above the surface at t=${t}`);
  }
}
const idle = () => ({ x: 0, y: 0, boost: false, jump: false });

test('cruises steadily with no input', () => {
  const c = new DolphinController();
  run(c, 10, idle);
  assert.ok(Math.abs(c.speed - DOLPHIN.cruiseSpeed) < 0.5, `speed ${c.speed}`);
  assert.equal(c.mode, 'swim');
});

test('turning right reduces yaw (camera-relative right)', () => {
  const c = new DolphinController();
  const y0 = c.yaw;
  run(c, 0.5, () => ({ x: 1, y: 0, boost: false, jump: false }));
  assert.ok(c.yaw < y0, `yaw ${y0} -> ${c.yaw}`);
  assert.ok(c.roll > 0.1, 'banks into the turn');
});

test('boost accelerates and releasing slows down', () => {
  const c = new DolphinController();
  run(c, 3, () => ({ x: 0, y: 0, boost: true, jump: false }));
  assert.ok(c.speed > DOLPHIN.boostSpeed * 0.9, `boost speed ${c.speed}`);
  run(c, 4, idle);
  assert.ok(c.speed < DOLPHIN.cruiseSpeed + 1.5, `slowed to ${c.speed}`);
});

test('diving goes deep but never through the sea floor', () => {
  const c = new DolphinController();
  let maxDepth = 0;
  run(c, 6, () => ({ x: 0.3, y: -1, boost: true, jump: false }), 0, (cc) => { maxDepth = Math.max(maxDepth, cc.depth); });
  assert.ok(maxDepth > 8, `max depth ${maxDepth}`);
});

test('jump button breaches, flies an arc and splashes back in', () => {
  const c = new DolphinController();
  let pressed = false;
  const { events } = run(c, 5, (t) => {
    const j = t > 0.3 && !pressed; if (j) pressed = true;
    return { x: 0, y: 0, boost: false, jump: j };
  });
  const breach = events.find((e) => e.type === 'breach');
  const splash = events.find((e) => e.type === 'splash');
  assert.ok(breach, 'breached');
  assert.ok(splash && splash.t > breach.t, 'splashed back in');
  assert.ok(splash.height > 2.5 && splash.height < 9, `jump height ${splash.height}`);
  assert.ok(splash.airTime > 0.8, `air time ${splash.airTime}`);
});

test('steering in the air spins the dolphin', () => {
  const c = new DolphinController();
  let pressed = false;
  const { events } = run(c, 5, (t) => {
    const j = t > 0.3 && !pressed; if (j) pressed = true;
    return { x: c.mode === 'air' ? 1 : 0, y: 0, boost: false, jump: j };
  });
  const splash = events.find((e) => e.type === 'splash');
  assert.ok(splash && splash.spins >= 1, `spins ${splash?.spins}`);
});

test('swimming up at cruise from depth gives a small hop; at the surface without boost it just rides', () => {
  const c = new DolphinController();
  run(c, 4, idle); // settle at -1.5 m
  const { events } = run(c, 3, () => ({ x: 0, y: 0.6, boost: false, jump: false }));
  // riding the surface must not repeatedly bounce out
  const breaches = events.filter((e) => e.type === 'breach').length;
  assert.ok(breaches <= 1, `breaches ${breaches}`);
});

test('touching the shore sends you back to open water (no invisible wall)', () => {
  const c = new DolphinController();
  let beached = 0;
  run(c, 20, () => {
    const want = Math.atan2(-c.pos.x, -c.pos.z);
    let d = want - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    return { x: -Math.max(-1, Math.min(1, d * 2)), y: 0.3, boost: true, jump: false };
  }, 0, (cc) => {
    for (const e of cc.events) if (e.type === 'beached') {
      beached++;
      assert.ok(groundH(cc.pos.x, cc.pos.z) < -3, 'back in proper open water');
      assert.equal(cc.mode, 'swim');
      // facing away from the island
      const ahead = groundH(cc.pos.x + Math.sin(cc.yaw) * 6, cc.pos.z + Math.cos(cc.yaw) * 6);
      assert.ok(ahead < groundH(cc.pos.x, cc.pos.z) + 1, 'facing deeper water');
    }
  });
  assert.ok(beached >= 1, 'it touched the shore at least once');
});

test('cannot swim onto the island', () => {
  const c = new DolphinController();
  // head straight for the island centre for a long time, steering towards it
  run(c, 40, () => {
    const want = Math.atan2(-c.pos.x, -c.pos.z);
    let d = want - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    return { x: -Math.max(-1, Math.min(1, d * 2)), y: 0.3, boost: true, jump: false };
  }, 0, (cc) => {
    if (cc.mode === 'swim') assert.ok(groundH(cc.pos.x, cc.pos.z) < -0.7, `in shallow water at ${cc.pos.x.toFixed(1)},${cc.pos.z.toFixed(1)}`);
  });
});

test('random input fuzz: stays sane and inside the world', () => {
  const c = new DolphinController();
  const r = rng(99);
  let inp = idle();
  run(c, 240, (t) => {
    if (r() < 0.03) inp = { x: r() * 2 - 1, y: r() * 2 - 1, boost: r() < 0.4, jump: false };
    return { ...inp, jump: r() < 0.01 };
  }, 0, (cc) => assert.ok(Math.hypot(cc.pos.x, cc.pos.z) < DOLPHIN.worldRadius + 60, 'escaped the world'));
});

test('dolphin model: finite, low-poly budget, faces point outwards', async () => {
  const { createDolphinGeometry, BODY_TRIANGLES } = await import('../js/dolphin/model.js');
  const g = createDolphinGeometry();
  const p = g.attributes.position.array;
  assert.ok(p.every(Number.isFinite), 'finite positions');
  const tris = p.length / 9;
  assert.ok(tris < 2500, `triangle budget: ${tris}`);
  // every lofted body triangle (they come first) should point away from the body's long axis
  let out = 0, total = 0;
  for (let i = 0; i < BODY_TRIANGLES * 9; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
    const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz;
    const cx = (p[i] + p[i + 3] + p[i + 6]) / 3, cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3, cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
    if (cz > 1.15 || cz < -1.1) continue; // nose/tail caps point along the axis
    total++;
    const axisY = cz > 0.95 ? -0.06 : 0; // the beak sits below the body's centre line
    if (nx * cx + ny * (cy - axisY) > 0) out++;
  }
  assert.equal(out, total, `outward faces ${out}/${total}`);
});

// ---------- mouse & keyboard: the mouse is a virtual stick (x / y), W/S = throttle, A/D = strafe ----------
const aimInput = (over = {}) => ({ x: 0, y: 0, boost: false, jump: false, throttle: 0, strafe: 0, ...over });

test('mouse & keyboard steers exactly like a controller stick', () => {
  const a = new DolphinController(), b = new DolphinController();
  const stick = (t) => ({ x: Math.sin(t * 1.3), y: Math.sin(t * 0.7) * 0.5, boost: false, jump: false });
  run(a, 4, stick);
  run(b, 4, (t) => ({ ...stick(t), throttle: 1, strafe: 0 }));
  assert.ok(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z) < 0.01, 'same path');
  assert.ok(Math.abs(a.yaw - b.yaw) < 1e-6 && Math.abs(a.roll - b.roll) < 1e-6, 'same turning and lean');
});

test('W/S: forward at cruise speed, drift with no key, backwards with S', () => {
  const c = new DolphinController();
  run(c, 3, () => aimInput({ throttle: 1 }));
  assert.ok(Math.abs(c.speed - DOLPHIN.cruiseSpeed) < 0.6, `forward ${c.speed}`);
  run(c, 5, () => aimInput({ throttle: 0 }));
  assert.ok(c.speed < DOLPHIN.idleSpeed + 0.6, `drift ${c.speed}`);
  const z0 = c.pos.z;
  run(c, 3, () => aimInput({ throttle: -1 }));
  assert.ok(c.speed < 0 && c.pos.z > z0, `backwards: speed ${c.speed}, z ${z0} -> ${c.pos.z}`); // facing -z, so backwards is +z
});

test('A/D: swims sideways without turning', () => {
  const c = new DolphinController();
  const yaw0 = c.yaw, x0 = c.pos.x;
  run(c, 2, () => aimInput({ strafe: 1, throttle: 0 }));   // D = right; facing -z, right is +x
  assert.ok(c.pos.x > x0 + 4, `x ${x0} -> ${c.pos.x}`);
  assert.ok(Math.abs(Math.atan2(Math.sin(c.yaw - yaw0), Math.cos(c.yaw - yaw0))) < 0.05, `heading unchanged (${yaw0} -> ${c.yaw})`);
});

test('mouse mode: shift boosts even without W, and jump still breaches', () => {
  const c = new DolphinController();
  run(c, 2, () => aimInput({ boost: true }));
  assert.ok(c.speed > DOLPHIN.boostSpeed * 0.8, `boost ${c.speed}`);
  let pressed = false;
  const { events } = run(c, 4, () => { const j = !pressed; pressed = true; return aimInput({ jump: j, throttle: 1 }); });
  assert.ok(events.some((e) => e.type === 'breach'), 'breached');
});

test('mouse mode fuzz: stays sane', () => {
  const c = new DolphinController();
  const r = rng(7);
  let inp = aimInput();
  run(c, 180, () => {
    if (r() < 0.03) inp = aimInput({ x: r() * 2 - 1, y: r() * 2 - 1, strafe: Math.round(r() * 2 - 1), throttle: Math.round(r() * 2 - 1), boost: r() < 0.3 });
    return { ...inp, jump: r() < 0.01 };
  });
});

// ---------------- living body motion (visual only) ----------------
const aimAt = (c, throttle, extra = {}) => ({ x: 0, y: 0, boost: false, jump: false, throttle, ...extra });

test('body motion: stays small, never steers, and the lean settles', () => {
  const c = new DolphinController();
  const r = rng(7);
  let maxLook = 0;
  run(c, 20, () => ({ x: r() * 2 - 1, y: r() * 2 - 1, boost: r() < 0.3, jump: r() < 0.02 }), 0, (cc) => {
    for (const v of [cc.look.yaw, cc.look.pitch, cc.look.roll, cc.look.heave]) {
      assert.ok(Number.isFinite(v)); maxLook = Math.max(maxLook, Math.abs(v));
    }
  });
  assert.ok(maxLook < 0.5, `visual offsets too big (${maxLook.toFixed(2)})`);
  // a hard turn then let go: the lean overshoots at most a little and settles to level
  const d = new DolphinController();
  run(d, 2, () => ({ x: 1, y: 0, boost: false, jump: false }));
  let minRoll = 0;
  run(d, 3, idle, 2, (cc) => { minRoll = Math.min(minRoll, cc.roll); });
  assert.ok(Math.abs(d.roll) < 0.03, `lean did not settle (${d.roll.toFixed(3)})`);
  assert.ok(minRoll > -0.2, `lean overshoots too much (${minRoll.toFixed(2)})`);
});

test('kick and glide: works hard to speed up, glides when slowing', () => {
  const c = new DolphinController();
  c.speed = 0;
  run(c, 0.6, () => aimAt(c, 1));
  const pushing = c.anim.demand;
  run(c, 4, () => aimAt(c, 1), 0.6);
  const cruising = c.anim.demand;
  run(c, 0.6, () => aimAt(c, 0), 4.6);
  const slowing = c.anim.demand;
  assert.ok(pushing > cruising && cruising > slowing, `demand push ${pushing.toFixed(2)} cruise ${cruising.toFixed(2)} glide ${slowing.toFixed(2)}`);
  assert.ok(slowing < 0.3, 'tail eases off while slowing down');
});

test('breathes: a spout after coming up from a dive', () => {
  const c = new DolphinController();
  // dive for a few seconds, then swim back up and ride the surface
  const { t } = run(c, 3, () => ({ x: 0, y: -0.8, boost: false, jump: false }));
  assert.ok(c.depth > 3, `should have dived (depth ${c.depth.toFixed(1)})`);
  const { events } = run(c, 8, () => ({ x: 0, y: c.depth > 1 ? 0.35 : 0, boost: false, jump: false }), t);
  assert.ok(events.some((e) => e.type === 'blow'), 'no breath after surfacing');
});

test('jumping onto the island puts the dolphin straight back in the sea (never stuck)', () => {
  let respawns = 0;
  for (let a = 0; a < 24; a++) for (const dist of [50, 54, 58, 63, 68]) {
    const c = new DolphinController();
    const ang = a / 24 * Math.PI * 2;
    c.pos.x = Math.sin(ang) * dist; c.pos.z = Math.cos(ang) * dist; c.pos.y = -1.2;
    if (groundH(c.pos.x, c.pos.z) > -3) continue;            // start in water deep enough to swim
    c.yaw = Math.atan2(-c.pos.x, -c.pos.z); c.speed = 14;   // racing straight at the island
    let air = 0, bumps = 0;
    run(c, 6, (t) => ({ x: 0, y: 0, boost: true, jump: t < 0.02 }), 0, (cc) => {
      air = cc.mode === 'air' ? air + DT : 0;
      assert.ok(air < 3.5, `stuck in the air on the island (angle ${a}, distance ${dist})`);
    }).events.forEach((e) => { if (e.type === 'respawn') respawns++; if (e.type === 'bump') bumps++; });
    assert.ok(bumps <= 3 * 2, `too many bumps (${bumps})`);
    assert.equal(c.mode, 'swim');
  }
  assert.ok(respawns > 10, `expected some landings on the island (${respawns})`);
});

test('touch: a diagonal thumb spins as well as a controller stick pushed sideways', () => {
  const spins = (inputFn) => {
    const c = new DolphinController();
    c.speed = DOLPHIN.cruiseSpeed; c.pos.y = -1;
    let pressed = false, total = 0;
    run(c, 4, () => {
      const j = !pressed; pressed = true;
      return { y: 0, boost: true, jump: j, ...(c.mode === 'air' ? inputFn() : { x: 0 }) };
    }, 0, (cc) => { if (cc.mode === 'air') total = Math.abs(cc.air.spin); });
    return total;
  };
  // the touch stick at 45°: raw x 0.71, after the steering curve 0.54
  const pad = spins(() => ({ x: 1 }));
  const touchOld = spins(() => ({ x: 0.54 }));
  const touch = spins(() => ({ x: 0.54, spin: Math.min(1, 0.71 * 1.6) }));
  assert.ok(touch >= pad * 0.98, `touch spin ${touch.toFixed(1)} vs controller ${pad.toFixed(1)} rad`);
  assert.ok(touch > touchOld * 1.4, `better than before (${touchOld.toFixed(1)} -> ${touch.toFixed(1)} rad)`);
  console.log(`  spin in one jump: controller ${(pad / 6.283).toFixed(2)} turns, touch before ${(touchOld / 6.283).toFixed(2)}, touch now ${(touch / 6.283).toFixed(2)}`);
});

test('mouse aim: the dolphin turns smoothly to where the camera looks, without overshooting', () => {
  const c = new DolphinController();
  c.pos.x = 0; c.pos.z = -250; c.pos.y = -6; c.yaw = 0;
  const aimYaw = -Math.PI / 2; // 90 degrees to the right
  const inp = { x: 0, y: 0, boost: false, jump: false, throttle: 1, strafe: 0, aimYaw, aimPitch: 0 };
  let maxOver = 0, flips = 0, prevRate = 0;
  for (let i = 0; i < 180; i++) {
    c.update(1 / 60, inp, i / 60);
    const err = Math.atan2(Math.sin(aimYaw - c.yaw), Math.cos(aimYaw - c.yaw));
    maxOver = Math.max(maxOver, err);  // positive = turned past the aim
    if (Math.abs(c.yawRate) > 0.02 && Math.sign(c.yawRate) !== Math.sign(prevRate) && Math.abs(prevRate) > 0.02) flips++;
    if (Math.abs(c.yawRate) > 0.02) prevRate = c.yawRate;
  }
  const err = Math.abs(Math.atan2(Math.sin(aimYaw - c.yaw), Math.cos(aimYaw - c.yaw)));
  assert.ok(err < 0.02, `lined up with the aim (off by ${err.toFixed(3)} rad)`);
  assert.ok(maxOver < 0.03, `no overshoot (${maxOver.toFixed(3)} rad)`);
  assert.equal(flips, 0, 'no wobbling back and forth');
});

test('mouse aim: looking down dives and looking up climbs', () => {
  const c = new DolphinController();
  c.pos.x = 0; c.pos.z = -250; c.pos.y = -8;
  const run = (pitch) => { for (let i = 0; i < 60; i++) c.update(1 / 60, { x: 0, y: 0, throttle: 1, strafe: 0, aimYaw: c.yaw, aimPitch: pitch }, i / 60); };
  const y0 = c.pos.y; run(-0.8); assert.ok(c.pos.y < y0 - 2, 'dives');
  const y1 = c.pos.y; run(0.8); assert.ok(c.pos.y > y1 + 1, 'climbs');
});
