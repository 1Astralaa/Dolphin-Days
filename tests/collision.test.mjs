// Rocks and structures are solid: the dolphin slides along them, swimming or jumping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setColliders, collideSphere } from '../js/world/collision.js';
import { DolphinController } from '../js/dolphin/controller.js';
import { groundH, mapInfo } from '../js/world/heights.js';

// an axis-aligned box as triangles
function box(x0, y0, z0, x1, y1, z1) {
  const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const quads = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  const out = [];
  for (const [a, b, c, d] of quads) out.push(...v(a), ...v(b), ...v(c), ...v(a), ...v(c), ...v(d));
  return out;
}

test('a sphere is pushed out of a box', () => {
  setColliders(mapInfo().id, box(0, -10, 0, 4, 0, 4));
  const p = { x: 4.3, y: -5, z: 2 };
  const n = collideSphere(p, 0.7);
  assert.ok(n && n.x > 0.9, 'pushed out of the +x face');
  assert.ok(Math.abs(p.x - 4.7) < 1e-4);
  assert.equal(collideSphere({ x: 8, y: -5, z: 2 }, 0.7), null, 'nothing far away');
  setColliders(mapInfo().id, []);
});

test('the dolphin can\'t swim through a rock, it slides along', () => {
  const c = new DolphinController();
  const x = 40, z = 150;   // open water near the start
  assert.ok(groundH(x, z) < -6);
  setColliders(mapInfo().id, box(x - 3, -30, z + 8, x + 3, 2, z + 14));
  Object.assign(c.pos, { x, y: -4, z });
  c.yaw = 0.5;             // (+z), at an angle, at the rock
  let maxIn = -Infinity;
  for (let i = 0; i < 30 * 4; i++) {
    c.update(1 / 30, { x: 0, y: 0, boost: true, jump: false, aimYaw: 0.5, aimPitch: 0 }, i / 30);
    if (c.pos.x > x - 3 && c.pos.x < x + 3) maxIn = Math.max(maxIn, c.pos.z);
  }
  assert.ok(maxIn < z + 8 - 0.6, `stopped at the rock face (got to ${(maxIn - z).toFixed(2)} m, face at 8 m)`);
  assert.ok(c.pos.x > x + 3 || c.pos.z > z + 14, 'slid along it and round');
  setColliders(mapInfo().id, []);
});

test('a jump into a rock bounces off it', () => {
  const c = new DolphinController();
  const x = 40, z = 150;
  setColliders(mapInfo().id, box(x - 5, -30, z + 6, x + 5, 12, z + 7));
  Object.assign(c.pos, { x, y: 0.5, z });
  c.mode = 'air'; c.vel = { x: 0, y: 6, z: 14 };
  for (let i = 0; i < 30 && c.mode === 'air'; i++) c.update(1 / 30, { x: 0, y: 0, boost: false, jump: false }, i / 30);
  assert.ok(c.pos.z < z + 6, 'stayed on this side of the wall');
  setColliders(mapInfo().id, []);
});
