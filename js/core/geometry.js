// Procedural modelling helpers: build parts from three.js primitives, colour each face,
// then merge many parts into ONE geometry so a whole palm grove or reef costs one draw call.
import * as THREE from '../../lib/three.module.min.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

// Build a transform matrix from position [x,y,z], rotation [x,y,z] (radians) and scale (number or [x,y,z]).
export function mat(pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
  _e.set(rot[0], rot[1], rot[2], 'YXZ');
  _q.setFromEuler(_e);
  if (typeof scale === 'number') _s.set(scale, scale, scale); else _s.set(scale[0], scale[1], scale[2]);
  return new THREE.Matrix4().compose(_v.set(pos[0], pos[1], pos[2]), _q, _s);
}

// Prepare a primitive for merging: non-indexed (so faces don't share colours), transformed,
// only position + color attributes, flat face colours with optional brightness jitter.
// `color` is a hex/string, or a function (cx, cy, cz, faceIndex) => colour for per-face control.
export function part(geometry, color, matrix, jitter = 0, rand = Math.random) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g === geometry) g = geometry.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  if (matrix) g.applyMatrix4(matrix);
  const pos = g.attributes.position.array;
  const col = new Float32Array(pos.length);
  const fn = typeof color === 'function' ? color : null;
  if (!fn) _c.set(color);
  for (let i = 0, f = 0; i < pos.length; i += 9, f++) {
    if (fn) {
      const cx = (pos[i] + pos[i + 3] + pos[i + 6]) / 3;
      const cy = (pos[i + 1] + pos[i + 4] + pos[i + 7]) / 3;
      const cz = (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3;
      _c.set(fn(cx, cy, cz, f));
    }
    const k = jitter ? 1 + (rand() * 2 - 1) * jitter : 1;
    for (let j = 0; j < 9; j += 3) {
      col[i + j] = _c.r * k; col[i + j + 1] = _c.g * k; col[i + j + 2] = _c.b * k;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Add a per-vertex float attribute computed from the vertex position (e.g. sway weight).
export function addFloatAttr(g, name, fn) {
  const pos = g.attributes.position.array;
  const out = new Float32Array(pos.length / 3);
  for (let i = 0; i < out.length; i++) out[i] = fn(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], i);
  g.setAttribute(name, new THREE.BufferAttribute(out, 1));
  return g;
}

// Concatenate non-indexed geometries that share the same attribute names.
export function merge(list) {
  list = list.filter(Boolean);
  if (!list.length) return new THREE.BufferGeometry();
  const names = Object.keys(list[0].attributes);
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = list[0].attributes[n].itemSize;
    let len = 0;
    for (const g of list) {
      if (!g.attributes[n]) throw new Error(`merge: missing attribute ${n}`);
      len += g.attributes[n].array.length;
    }
    const arr = new Float32Array(len);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

// Randomly displace vertices (keeps shared corners together because it hashes positions).
export function jitterVerts(g, amount, seed = 1) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
    const h2 = Math.sin(x * 93.989 + y * 67.345 + z * 12.345 + seed) * 24634.6345;
    const h3 = Math.sin(x * 43.332 + y * 12.123 + z * 91.112 + seed) * 56445.2345;
    p.setXYZ(i, x + (h - Math.floor(h) - 0.5) * amount, y + (h2 - Math.floor(h2) - 0.5) * amount, z + (h3 - Math.floor(h3) - 0.5) * amount);
  }
  return g;
}
