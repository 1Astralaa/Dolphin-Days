// Solid things the dolphin can't swim through: rocks, the cave, wrecks, huts, ruins, the lighthouse,
// Arch Rock... (coral, kelp and weed stay soft). Each map keeps the triangles of its solid parts in
// a grid; the dolphin is a sphere that gets pushed back out of any triangle it touches, so it slides
// along walls. Pure JS, so the controller can use it in Node too (where no map registers any).
import { mapInfo } from './heights.js';

const CELL = 4;
const MAPS = {};
const key = (i, j) => (i + 4096) * 8192 + (j + 4096);

// tris: a flat array of triangles in world space (9 numbers each)
export function setColliders(mapId, tris) {
  const cells = new Map();
  const n = tris.length / 9;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const x0 = Math.min(tris[o], tris[o + 3], tris[o + 6]), x1 = Math.max(tris[o], tris[o + 3], tris[o + 6]);
    const z0 = Math.min(tris[o + 2], tris[o + 5], tris[o + 8]), z1 = Math.max(tris[o + 2], tris[o + 5], tris[o + 8]);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = key(i, j);
        let c = cells.get(k);
        if (!c) cells.set(k, c = []);
        c.push(o);
      }
    }
  }
  MAPS[mapId] = { tris: Float32Array.from(tris), cells };
}
export function hasColliders(mapId) { return !!MAPS[mapId || mapInfo().id]; }

// closest point on triangle (a, b, c) to p (Ericson, Real-Time Collision Detection 5.1.5)
const cp = { x: 0, y: 0, z: 0 };
function closest(T, o, px, py, pz) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { cp.x = ax; cp.y = ay; cp.z = az; return; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { cp.x = bx; cp.y = by; cp.z = bz; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); cp.x = ax + abx * v; cp.y = ay + aby * v; cp.z = az + abz * v; return; }
  const qx = px - cx, qy = py - cy, qz = pz - cz;
  const d5 = abx * qx + aby * qy + abz * qz, d6 = acx * qx + acy * qy + acz * qz;
  if (d6 >= 0 && d5 <= d6) { cp.x = cx; cp.y = cy; cp.z = cz; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); cp.x = ax + acx * w; cp.y = ay + acy * w; cp.z = az + acz * w; return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    cp.x = bx + (cx - bx) * w; cp.y = by + (cy - by) * w; cp.z = bz + (cz - bz) * w; return;
  }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  cp.x = ax + abx * v + acx * w; cp.y = ay + aby * v + acy * w; cp.z = az + abz * v + acz * w;
}

// Push the sphere (p, r) out of anything solid. Moves p; returns the push normal { x, y, z } or null.
const push = { x: 0, y: 0, z: 0 };
const seen = new Set();
export function collideSphere(p, r) {
  const M = MAPS[mapInfo().id];
  if (!M) return null;
  const T = M.tris;
  let hit = false;
  push.x = push.y = push.z = 0;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    seen.clear();
    for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++) {
      for (let j = Math.floor((p.z - r) / CELL); j <= Math.floor((p.z + r) / CELL); j++) {
        const c = M.cells.get(key(i, j));
        if (!c) continue;
        for (const o of c) {
          if (seen.has(o)) continue;
          seen.add(o);
          closest(T, o, p.x, p.y, p.z);
          const dx = p.x - cp.x, dy = p.y - cp.y, dz = p.z - cp.z, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= r * r) continue;
          let d = Math.sqrt(d2), nx, ny, nz;
          if (d > 1e-5) { nx = dx / d; ny = dy / d; nz = dz / d; } else {
            // right on the surface: use the triangle's normal
            const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
            nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
            const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; d = 0;
          }
          const k = r - d;
          p.x += nx * k; p.y += ny * k; p.z += nz * k;
          push.x += nx * k; push.y += ny * k; push.z += nz * k;
          hit = moved = true;
        }
      }
    }
    if (!moved) break;
  }
  if (!hit) return null;
  const l = Math.hypot(push.x, push.y, push.z) || 1;
  push.x /= l; push.y /= l; push.z /= l;
  return push;
}

// Gather the triangles of geometries (already in world space) that are marked solid.
export function trianglesOf(geometries, out = []) {
  for (const g of geometries) {
    const pos = g.attributes.position.array, idx = g.index ? g.index.array : null;
    const n = idx ? idx.length : pos.length / 3;
    for (let i = 0; i < n; i++) {
      const v = idx ? idx[i] : i;
      out.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    }
  }
  return out;
}
