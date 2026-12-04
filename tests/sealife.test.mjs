// Sea life stays where it belongs: swimmers underwater and above the floor, crabs on the beach,
// seagulls in the sky. Runs the real creature code for a few minutes of game time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../lib/three.module.min.js';
import { createSeaLife } from '../js/world/sealife.js';
import { groundH, waveH } from '../js/world/heights.js';

test('sea life: every animal stays in its place', () => {
  const life = createSeaLife();
  const [turtles, mantas, stingrays, jellies, crabs, gulls] = life.group.children;
  for (const [name, m, min] of [['turtles', turtles, 4], ['mantas', mantas, 2], ['stingrays', stingrays, 4], ['jellyfish', jellies, 15], ['crabs', crabs, 5], ['gulls', gulls, 5]]) {
    assert.ok(m.count >= min, `${name}: only ${m.count}`);
  }
  const M = new THREE.Matrix4(), p = new THREE.Vector3();
  for (let t = 0; t < 180; t += 0.1) {
    life.update(0.1, t);
    for (const [name, m, check] of [
      ['turtle', turtles, (y, s, g) => y < s - 0.8 && y > g + 0.5],
      ['manta', mantas, (y, s, g) => y < s - 1.5 && y > g + 1],
      ['stingray', stingrays, (y, s, g) => y < s - 0.8 && y > g + 0.1],
      ['jellyfish', jellies, (y, s, g) => y < s - 0.5 && y > g + 1],
      ['crab', crabs, (y, s, g) => Math.abs(y - Math.max(g, s - 0.05)) < 0.01 && g > 0],
      ['gull', gulls, (y, s) => y > s + 8],
    ]) {
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M); p.setFromMatrixPosition(M);
        const ok = check(p.y, waveH(p.x, p.z, t), groundH(p.x, p.z));
        assert.ok(ok, `${name} ${i} out of place at t=${t.toFixed(1)}: (${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}) ground ${groundH(p.x, p.z).toFixed(2)}`);
      }
    }
  }
});
