// Island dressing: leaning palm trees, bushes, boulders, a beach hut and a little jetty.
// Everything is merged into two meshes (swaying vegetation + static props).
import * as THREE from '../../lib/three.module.min.js';
import { part, merge, mat, jitterVerts, addFloatAttr } from '../core/geometry.js';
import { makeMaterial } from './materials.js';
import { groundH, islandT } from './heights.js';
import { rng, range, pick, TAU } from '../core/utils.js';

const LEAF = ['#3fae3a', '#4cbf42', '#2f9a35', '#5acb4a'];

// A palm: curved trunk of tapered rings + drooping fronds + coconuts. Built at the origin.
function palm(r, height) {
  const parts = [];
  const lean = range(r, 0.15, 0.5), dir = range(r, 0, TAU);
  const segs = 6;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs, len = height / segs;
    const ang = lean * (0.3 + t * 1.2);
    const rad = 0.32 * (1 - t * 0.45);
    const g = new THREE.CylinderGeometry(rad * 0.88, rad, len * 1.08, 6, 1);
    g.translate(0, len / 2, 0);
    parts.push(part(g, i % 2 ? '#9b7650' : '#8a6744', mat([x, y, z], [Math.sin(dir) * ang, 0, -Math.cos(dir) * ang])));
    // advance along the leaning direction
    x += Math.sin(ang) * Math.cos(dir) * len; z += Math.sin(ang) * Math.sin(dir) * len; y += Math.cos(ang) * len;
  }
  // fronds: each is a strip of 4 quads drooping downwards
  const fronds = 7 + Math.floor(r() * 3);
  for (let f = 0; f < fronds; f++) {
    const a = f / fronds * TAU + r() * 0.4, L = range(r, 2.6, 3.4), droop = range(r, 0.5, 0.9);
    const pts = [];
    for (let s = 0; s <= 4; s++) {
      const t = s / 4, w = Math.sin(t * Math.PI) * 0.55 + 0.05;
      const d = t * L, h = 0.4 * t - droop * t * t * 2.2;
      pts.push([d, h, w]);
    }
    const pos = [];
    for (let s = 0; s < 4; s++) {
      const [d0, h0, w0] = pts[s], [d1, h1, w1] = pts[s + 1];
      // folded leaf: centre rib slightly higher than edges
      const quad = (side) => {
        const e0 = [d0, h0 - 0.12, w0 * side], e1 = [d1, h1 - 0.12, w1 * side], c0 = [d0, h0, 0], c1 = [d1, h1, 0];
        pos.push(...c0, ...e0, ...c1, ...c1, ...e0, ...e1);
      };
      quad(1); quad(-1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    parts.push(part(g, pick(r, LEAF), mat([x, y, z], [0, a, 0]), 0.08, r));
  }
  for (let c = 0; c < 3; c++) {
    const a = c / 3 * TAU + r();
    parts.push(part(new THREE.IcosahedronGeometry(0.17, 0), '#6b4a2b', mat([x + Math.cos(a) * 0.25, y - 0.2, z + Math.sin(a) * 0.25])));
  }
  return { parts, top: y };
}

function bush(r) {
  const parts = [];
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const s = range(r, 0.5, 1.1);
    parts.push(part(jitterVerts(new THREE.IcosahedronGeometry(1, 0), 0.3, r() * 100), pick(r, LEAF), mat([range(r, -0.8, 0.8), s * 0.6, range(r, -0.8, 0.8)], [0, r() * 3, 0], [s, s * 0.8, s]), 0.1, r));
  }
  return parts;
}

// a flowering shrub: leafy clumps dotted with bright tropical blossoms
function flowerBush(r) {
  const parts = bush(r), col = pick(r, ['#ff4d6d', '#ff8fab', '#ffd166', '#f15bb5', '#ff7b00', '#ffffff']);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = range(r, 0.2, 1.1), y = range(r, 0.6, 1.3);
    parts.push(part(new THREE.IcosahedronGeometry(range(r, 0.1, 0.16), 0), col, mat([Math.cos(a) * d, y, Math.sin(a) * d], [r(), r(), r()], [1, 0.6, 1])));
  }
  return parts;
}
// a tuft of grass blades
function grass(r) {
  const pos = [], n = 6 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const x = range(r, -0.4, 0.4), z = range(r, -0.4, 0.4), h = range(r, 0.3, 0.8), a = r() * TAU, lean = range(r, -0.2, 0.2);
    const dx = Math.cos(a) * 0.05, dz = Math.sin(a) * 0.05;
    pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lean, h, z + lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return [part(g, (cx, cy, cz, f) => ['#5cbf3f', '#7ad14f', '#4aa83a', '#93d95b'][f % 4])];
}

function hut() {
  const p = [];
  for (const [x, z] of [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.1], [1.4, 1.1]]) {
    p.push(part(new THREE.CylinderGeometry(0.12, 0.14, 2.6, 5), '#8a6744', mat([x, 1.3, z])));
  }
  p.push(part(new THREE.BoxGeometry(3.2, 0.15, 2.6), '#b88b5a', mat([0, 0.7, 0])));       // floor
  p.push(part(new THREE.BoxGeometry(3.0, 1.2, 0.1), '#c99a63', mat([0, 1.35, -1.15])));    // back wall
  const roof = new THREE.ConeGeometry(2.6, 1.5, 4, 1);
  p.push(part(roof, '#e0c070', mat([0, 3.2, 0], [0, Math.PI / 4, 0], [1.25, 1, 1.05]), 0.08));
  return p;
}

function jetty(len) {
  const p = [];
  for (let i = 0; i < len; i += 1.2) {
    p.push(part(new THREE.BoxGeometry(1.8, 0.12, 1.05), i % 2.4 < 1.2 ? '#b98d5c' : '#a97f50', mat([0, 1.0, i])));
  }
  for (let i = 0; i < len; i += 3) {
    for (const x of [-0.85, 0.85]) p.push(part(new THREE.CylinderGeometry(0.12, 0.12, 5, 5), '#7a5a3a', mat([x, -1.5, i])));
  }
  return p;
}

export function createIsland() {
  const r = rng(7);
  const veg = [], props = [];
  const place = (list, parts, x, z, rotY = 0, s = 1, dy = 0) => {
    const m = mat([x, groundH(x, z) + dy, z], [0, rotY, 0], s);
    for (const g of parts) {
      // sway weight from the plant's own height (before it is moved into place)
      if (list === veg) addFloatAttr(g, 'aSway', (px, py) => Math.min(1, Math.max(0, py / 9)));
      list.push(g.applyMatrix4(m));
    }
  };

  // palms around the beach ring and a few inland
  let palms = 0, tries = 0;
  while (palms < 26 && tries++ < 600) {
    const a = r() * TAU, d = range(r, 6, 46);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, t = islandT(x, z), h = groundH(x, z);
    if (t > 0.93 || h < 1.2) continue;
    const { parts } = palm(r, range(r, 5.5, 9));
    place(veg, parts, x, z, 0, range(r, 0.85, 1.15), -0.2);
    palms++;
  }
  // bushes and boulders inland
  for (let i = 0; i < 40; i++) {
    const a = r() * TAU, d = range(r, 0, 40), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (islandT(x, z) > 0.86 || groundH(x, z) < 1.6) continue;
    place(veg, bush(r), x, z, r() * TAU, range(r, 0.7, 1.3), -0.2);
  }
  // flowering shrubs and grass tufts
  for (let i = 0; i < 70; i++) {
    const a = r() * TAU, d = range(r, 0, 42), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (islandT(x, z) > 0.84 || groundH(x, z) < 1.7) continue;
    place(veg, flowerBush(r), x, z, r() * TAU, range(r, 0.6, 1), -0.15);
  }
  for (let i = 0; i < 420; i++) {
    const a = r() * TAU, d = range(r, 0, 44), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (islandT(x, z) > 0.88 || groundH(x, z) < 1.5) continue;
    place(veg, grass(r), x, z, r() * TAU, range(r, 0.8, 1.4), -0.05);
  }
  for (let i = 0; i < 30; i++) {
    const a = r() * TAU, d = range(r, 10, 60), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (islandT(x, z) > 1.15) continue;
    const s = range(r, 0.6, 2.2);
    place(props, [part(jitterVerts(new THREE.DodecahedronGeometry(1, 0), 0.35, i), pick(r, ['#a19785', '#8e8576', '#b3a996']), mat([0, s * 0.3, 0], [r(), r(), r()], [s, s * 0.7, s]), 0.06, r)], x, z, 0, 1, -0.3);
  }
  // beach hut on the south (spawn) side and a jetty reaching into the lagoon
  place(props, hut(), 4, 30, 0.15);
  {
    const x = -12, z = 36, m = mat([x, 0, z], [0, -0.25, 0]);
    for (const g of jetty(20)) props.push(g.applyMatrix4(m));
  }

  const group = new THREE.Group();
  group.name = 'island';
  const vegMesh = new THREE.Mesh(merge(veg), makeMaterial({ sway: 0.18, swaySpeed: 1.1, side: THREE.DoubleSide }));
  const propMesh = new THREE.Mesh(merge(props), makeMaterial());
  vegMesh.matrixAutoUpdate = propMesh.matrixAutoUpdate = false;
  group.add(vegMesh, propMesh);
  return group;
}

// the builders, for dressing the other islands (places.js)
export const ISLAND_PARTS = { palm, bush, flowerBush, grass, hut };
