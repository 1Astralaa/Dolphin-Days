// Sea floor + island as a single flat-shaded mesh. The grid is dense near the island
// (where you play) and stretches out towards the horizon, so it stays cheap.
import * as THREE from '../../lib/three.module.min.js';
import { groundH } from './heights.js';
import { makeMaterial } from './materials.js';
import { clamp, noise2 } from '../core/utils.js';

const SEGS = 140;
const DENSE = 210;     // metres of fine grid either side of the island
const FAR = 900;       // how far the floor extends

function remap(u) { // u in -1..1 -> world coordinate
  const a = Math.abs(u), s = Math.sign(u);
  return s * (a < 0.85 ? (a / 0.85) * DENSE : DENSE + ((a - 0.85) / 0.15) ** 2 * (FAR - DENSE));
}

const C = (hex) => new THREE.Color(hex);
const PAL = {
  deepSand: C('#ead3a0'), sand: C('#f6e4b4'), sandDark: C('#dcc08a'),
  wetSand: C('#e4c48c'), beach: C('#fbeac0'),
  grass: C('#71c44c'), grass2: C('#5aac3f'), grassDry: C('#a9c95a'),
  rock: C('#9c9284'), rockDark: C('#7d7469'),
};

function faceColor(out, cx, cy, cz, ny) {
  const n = noise2(cx * 0.15, cz * 0.15) * 0.5 + 0.5;
  if (cy < -9) out.copy(PAL.deepSand).lerp(PAL.sandDark, n * 0.5);
  else if (cy < -0.6) out.copy(PAL.sand).lerp(PAL.sandDark, clamp(n - 0.35, 0, 1));
  else if (cy < 0.35) out.copy(PAL.wetSand);
  else if (cy < 1.9) out.copy(PAL.beach).lerp(PAL.sand, n * 0.5);
  else if (cy < 2.4) out.copy(PAL.grassDry);
  else out.copy(PAL.grass).lerp(PAL.grass2, n);
  if (ny < 0.72 && cy > -2) out.lerp(cy > 4 ? PAL.rockDark : PAL.rock, 0.85); // steep -> rock
  return out;
}

export function createTerrain() {
  const N = SEGS + 1;
  const xs = new Float32Array(N);
  for (let i = 0; i < N; i++) xs[i] = remap(i / SEGS * 2 - 1);
  const hs = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = groundH(xs[i], xs[j]);

  const pos = new Float32Array(SEGS * SEGS * 18);
  const col = new Float32Array(SEGS * SEGS * 18);
  const c = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  let o = 0;
  const tri = (i0, j0, i1, j1, i2, j2) => {
    const p = [[xs[i0], hs[j0 * N + i0], xs[j0]], [xs[i1], hs[j1 * N + i1], xs[j1]], [xs[i2], hs[j2 * N + i2], xs[j2]]];
    a.set(...p[0]); b.set(...p[1]).sub(a); d.set(...p[2]).sub(a);
    const nrm = b.cross(d).normalize();
    const ny = Math.abs(nrm.y);
    faceColor(c, (p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3, (p[0][2] + p[1][2] + p[2][2]) / 3, ny);
    const k = 0.95 + Math.random() * 0.1;
    for (const q of p) {
      pos[o] = q[0]; pos[o + 1] = q[1]; pos[o + 2] = q[2];
      col[o] = c.r * k; col[o + 1] = c.g * k; col[o + 2] = c.b * k; o += 3;
    }
  };
  for (let j = 0; j < SEGS; j++) for (let i = 0; i < SEGS; i++) {
    // alternate the diagonal for a more organic low-poly look; winding gives upward normals
    if ((i + j) & 1) { tri(i, j, i, j + 1, i + 1, j); tri(i + 1, j, i, j + 1, i + 1, j + 1); }
    else { tri(i, j, i, j + 1, i + 1, j + 1); tri(i, j, i + 1, j + 1, i + 1, j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, makeMaterial());
  mesh.name = 'terrain';
  mesh.matrixAutoUpdate = false;
  return mesh;
}
