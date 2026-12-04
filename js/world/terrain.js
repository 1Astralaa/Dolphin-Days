// Sea floor + islands as flat-shaded tiles. Each 100 m tile picks its own detail: fine around the
// islands and other places, coarse over open sand, very coarse past the edge of the map. Tiles of
// different detail would leave hairline gaps where they meet, so every tile has a short "skirt"
// hanging down from its edges that hides them. Tiles are merged into a few blocks (so off-screen
// blocks are skipped).
import * as THREE from '../../lib/three.module.min.js';
import { groundH } from './heights.js';
import { makeMaterial } from './materials.js';
import { clamp, noise2 } from '../core/utils.js';

// Free Swim's archipelago; Story mode's atoll passes its own sizes (see createTerrain)
const MAIN = { TILE: 100, INNER: 600, FAR: 1700, BLOCK: 300, BIG: 275 };
let TILE, INNER, FAR, BLOCK;

const C = (hex) => new THREE.Color(hex);
const PAL = {
  deepSand: C('#ead3a0'), sand: C('#f6e4b4'), sandDark: C('#dcc08a'),
  wetSand: C('#e4c48c'), beach: C('#fbeac0'),
  grass: C('#71c44c'), grass2: C('#5aac3f'), grassDry: C('#a9c95a'),
  rock: C('#9c9284'), rockDark: C('#7d7469'), abyss: C('#5f6f7a'),
};

function faceColor(out, cx, cy, cz, ny) {
  const n = noise2(cx * 0.15, cz * 0.15) * 0.5 + 0.5;
  if (cy < -30) out.copy(PAL.abyss).lerp(PAL.rockDark, n * 0.5);
  else if (cy < -9) out.copy(PAL.deepSand).lerp(PAL.sandDark, n * 0.5);
  else if (cy < -0.6) out.copy(PAL.sand).lerp(PAL.sandDark, clamp(n - 0.35, 0, 1));
  else if (cy < 0.35) out.copy(PAL.wetSand);
  else if (cy < 1.9) out.copy(PAL.beach).lerp(PAL.sand, n * 0.5);
  else if (cy < 2.4) out.copy(PAL.grassDry);
  else out.copy(PAL.grass).lerp(PAL.grass2, n);
  if (ny < 0.72 && cy > -2) out.lerp(cy > 4 ? PAL.rockDark : PAL.rock, 0.85); // steep -> rock
  else if (ny < 0.55) out.lerp(PAL.rockDark, 0.7);                          // underwater cliffs
  return out;
}

// How finely to build the tile with corner (x0, z0) and size S (the archipelago).
function detailFor(x0, z0, S) {
  if (Math.abs(x0 + S / 2) > INNER || Math.abs(z0 + S / 2) > INNER) return 4;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
    const h = groundH(x0 + i / 8 * S, z0 + j / 8 * S);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  const d = Math.hypot(clamp(0, x0, x0 + S), clamp(0, z0, z0 + S)); // nearest point to the home island
  if (hi > -1) return 32;                  // islands and beaches: ~3 m
  if (d < 160) return 24;                  // the home reef: ~4 m
  if (hi > -6) return 20;                  // other shallow reefs: 5 m
  if (hi - lo > 10 || d < 230) return 14;  // the Blue Hole, slopes: ~7 m
  return 8;                                // open sand: 12.5 m
}

// The atoll: half-size tiles, so the same number of segments gives twice the detail.
export function atollDetail(x0, z0, S) {
  if (Math.abs(x0 + S / 2) > INNER || Math.abs(z0 + S / 2) > INNER) return 4;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= 6; j++) for (let i = 0; i <= 6; i++) {
    const h = groundH(x0 + i / 6 * S, z0 + j / 6 * S);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  if (hi > -1) return 20;                  // islands and beaches: 2.5 m
  if (hi > -8) return 14;                  // reef rim, Home Reef, Coral Garden: ~3.5 m
  if (hi - lo > 8) return 10;              // slopes down to the open sea: 5 m
  return 6;                                // lagoon and ocean floor: ~8 m
}

export function createTerrain(opts = {}) {
  const O = { ...MAIN, detail: detailFor, ...opts };
  ({ TILE, INNER, FAR, BLOCK } = O);
  const detailOf = O.detail;
  const blocks = new Map();
  const c = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  // detail of every tile first, so skirts are only added where neighbours differ
  const detail = new Map();
  const keyOf = (x0, z0, S) => `${Math.round(x0)},${Math.round(z0)},${S}`;
  const detailAt = (x0, z0, S) => {
    const k = keyOf(x0, z0, S);
    if (!detail.has(k)) detail.set(k, detailOf(x0, z0, S));
    return detail.get(k);
  };
  const addTile = (x0, z0, S) => {
    const n = detailAt(x0, z0, S), N = n + 1, step = S / n;
    // a neighbour inside the detailed area with the same detail shares every edge vertex: no gap
    const same = (dx, dz) => {
      const nx = x0 + dx * S, nz = z0 + dz * S;
      return S === TILE && nx >= -INNER && nx < INNER && nz >= -INNER && nz < INNER && detailAt(nx, nz, S) === n;
    };
    const hs = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = groundH(x0 + i * step, z0 + j * step);
    const outer = S !== TILE;
    const key = outer ? `o${Math.sign(x0 + S / 2)},${Math.sign(z0 + S / 2)}` : `${Math.floor((x0 + S / 2) / BLOCK)},${Math.floor((z0 + S / 2) / BLOCK)}`;
    if (!blocks.has(key)) blocks.set(key, { pos: [], col: [] });
    const { pos, col } = blocks.get(key);
    const P = (i, j) => [x0 + i * step, hs[j * N + i], z0 + j * step];
    const tri = (p0, p1, p2, shade) => {
      a.set(...p0); b.set(...p1).sub(a); d.set(...p2).sub(a);
      const ny = Math.abs(b.cross(d).normalize().y);
      faceColor(c, (p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3, (p0[2] + p1[2] + p2[2]) / 3, shade ? 1 : ny);
      const k = 0.95 + Math.random() * 0.1;
      for (const q of [p0, p1, p2]) { pos.push(q[0], q[1], q[2]); col.push(c.r * k, c.g * k, c.b * k); }
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      // alternate the diagonal for a more organic low-poly look; winding gives upward normals
      if ((i + j) & 1) { tri(P(i, j), P(i, j + 1), P(i + 1, j)); tri(P(i + 1, j), P(i, j + 1), P(i + 1, j + 1)); }
      else { tri(P(i, j), P(i, j + 1), P(i + 1, j + 1)); tri(P(i, j), P(i + 1, j + 1), P(i + 1, j)); }
    }
    // skirts: a strip hanging 5 m down from each edge (the material draws both sides)
    const drop = (p) => [p[0], p[1] - 5, p[2]];
    const edge = (list) => {
      for (let k = 0; k < list.length - 1; k++) {
        const p = list[k], q = list[k + 1];
        tri(p, drop(p), q, true); tri(q, drop(p), drop(q), true);
      }
    };
    const idx = [...Array(N).keys()];
    if (outer) return;   // the detailed area's own edge skirts cover the seam with the outer tiles
    if (!same(0, -1)) edge(idx.map((i) => P(i, 0)));
    if (!same(0, 1)) edge(idx.map((i) => P(i, n)));
    if (!same(-1, 0)) edge(idx.map((j) => P(0, j)));
    if (!same(1, 0)) edge(idx.map((j) => P(n, j)));
  };
  for (let z = -INNER; z < INNER; z += TILE) for (let x = -INNER; x < INNER; x += TILE) addTile(x, z, TILE);
  // beyond the map: big, coarse tiles out to the horizon
  const BIG = O.BIG;
  for (let z = -FAR + 50; z < FAR - 50; z += BIG) for (let x = -FAR + 50; x < FAR - 50; x += BIG) {
    if (x + BIG > -INNER && x < INNER && z + BIG > -INNER && z < INNER) {
      // overlaps the detailed area: fill only the parts outside it with smaller tiles
      for (let zz = z; zz < z + BIG; zz += BIG / 5) for (let xx = x; xx < x + BIG; xx += BIG / 5) {
        if (xx + BIG / 5 <= -INNER || xx >= INNER || zz + BIG / 5 <= -INNER || zz >= INNER) addTile(xx, zz, BIG / 5);
      }
      continue;
    }
    addTile(x, z, BIG);
  }

  const group = new THREE.Group();
  group.name = 'terrain';
  const material = makeMaterial({ side: THREE.DoubleSide });
  for (const { pos, col } of blocks.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}
