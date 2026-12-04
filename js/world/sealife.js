// Sea life: turtles, manta rays, stingrays, jellyfish, beach crabs and seagulls.
// Each kind is ONE instanced mesh (one draw call) built procedurally. The CPU only moves each
// animal along its path; flapping, paddling and pulsing happen in the vertex shader, with a
// per-animal phase (iPhase) so they don't move in sync.
import * as THREE from '../../lib/three.module.min.js';
import { part, merge, mat, addFloatAttr } from '../core/geometry.js';
import { makeMaterial } from './materials.js';
import { groundH, islandT, waveH } from './heights.js';
import { rng, range, TAU, clamp, damp } from '../core/utils.js';

// ---------- shared helpers ----------
function instanced(geometry, material, count, r) {
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) phase[i] = r() * TAU;
  geometry.setAttribute('iPhase', new THREE.InstancedBufferAttribute(phase, 1));
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}
// a creature's material: the shared look + its own animation patch
const animMat = (key, vertexPatch, opts = {}) => makeMaterial({ key, vertexPatch, attributes: ['iPhase'], ...opts });

// Find a loop path (centre + radii) that stays over water at least `minDepth` deep.
function findLoop(r, { dMin, dMax, radMin, radMax, minDepth }) {
  for (let k = 0; k < 200; k++) {
    const a = r() * TAU, d = range(r, dMin, dMax);
    const loop = { x: Math.cos(a) * d, z: Math.sin(a) * d, rx: range(r, radMin, radMax), rz: range(r, radMin, radMax), rot: r() * TAU };
    let ok = true;
    for (let i = 0; i < 16 && ok; i++) {
      const p = loopPoint(loop, i / 16 * TAU);
      if (groundH(p.x, p.z) > -minDepth) ok = false;
    }
    if (ok) return loop;
  }
  return null;
}
function loopPoint(l, a) {
  const lx = Math.cos(a) * l.rx, lz = Math.sin(a) * l.rz;
  const c = Math.cos(l.rot), s = Math.sin(l.rot);
  return { x: l.x + lx * c - lz * s, z: l.z + lx * s + lz * c };
}

// Swimmers follow their loop; height stays within a band above the floor and below the waves.
// Heading, pitch and a bank into the curve come from the path itself.
function makeSwimmers(mesh, list, { above, below, bank = 0.5, yResponse = 0.8 }) {
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  return (dt, t) => {
    list.forEach((s, i) => {
      const a = s.a0 + t * s.w, p = loopPoint(s.loop, a), q = loopPoint(s.loop, a + 0.02 * Math.sign(s.w));
      const g = groundH(p.x, p.z);
      const wantY = clamp(g + s.height + Math.sin(t * 0.21 + s.a0) * s.bob, g + above, -below);
      if (s.y === undefined) s.y = wantY;
      const prevY = s.y;
      s.y = clamp(damp(s.y, wantY, yResponse, dt), g + above * 0.6, -below * 0.6); // smooth, but never in the sand or out of the water
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      const turn = s.yaw === undefined ? 0 : (yaw - s.yaw + Math.PI * 3) % TAU - Math.PI;
      s.yaw = yaw;
      s.roll = damp(s.roll || 0, clamp(-turn / Math.max(dt, 1e-3) * bank, -0.6, 0.6), 2, dt);
      const vy = (s.y - prevY) / Math.max(dt, 1e-3);
      o.position.set(p.x, s.y, p.z);
      o.rotation.set(-clamp(Math.atan2(vy, s.speed), -0.5, 0.5), yaw, s.roll);
      o.scale.setScalar(s.scale);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}
function swimmerList(r, n, loopOpts, speed, extra) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const loop = findLoop(r, loopOpts);
    if (!loop) continue;
    const rad = (loop.rx + loop.rz) / 2;
    list.push({ loop, a0: r() * TAU, w: speed / rad * (r() < 0.5 ? -1 : 1), speed, ...extra(r) });
  }
  return list;
}

// ---------- sea turtles ----------
export function turtleGeometry() {
  // nose +z. aFlap: how much a vertex paddles (front flippers 1, back flippers 0.4)
  const shellCols = ['#6f7b3c', '#7f8a44', '#5d6a34', '#8a8148'];
  const shell = part(new THREE.SphereGeometry(1, 8, 5), (x, y, z, f) => (y < -0.02 ? '#e9dca4' : shellCols[f % 4]), mat([0, 0, 0], [0, 0, 0], [0.5, 0.2, 0.66]));
  const head = part(new THREE.SphereGeometry(1, 6, 4), '#9fbf6e', mat([0, 0.02, 0.78], [0, 0, 0], [0.15, 0.12, 0.2]));
  const flipper = (x, z, len, back) => {
    const g = new THREE.BoxGeometry(len, 0.04, back ? 0.16 : 0.22);
    g.translate(Math.sign(x) * len / 2, 0, 0);
    return part(g, '#8fb262', mat([x, -0.02, z], [0, Math.sign(x) * (back ? 0.7 : 0.45), 0]));
  };
  const g = merge([shell, head, flipper(0.38, 0.32, 0.7, false), flipper(-0.38, 0.32, 0.7, false), flipper(0.3, -0.5, 0.32, true), flipper(-0.3, -0.5, 0.32, true)]);
  addFloatAttr(g, 'aFlap', (x, y, z) => clamp((Math.abs(x) - 0.38) / 0.6, 0, 1) * (z > -0.2 ? 1 : 0.6));
  return g;
}
const TURTLE_PATCH = /* glsl */`
{
  float s = sin(uTime * 1.5 + iPhase);
  transformed.y += s * aFlap * 0.32;                       // slow, strong strokes of the front flippers
  transformed.z += cos(uTime * 1.5 + iPhase) * aFlap * 0.12;
}`;

// ---------- rays (manta and stingray) ----------
function rayGeometry(span, len, top, bottom, tailLen, manta = false) {
  // flat body, slightly domed; nose +z. Mantas: swept-back pointed wings and two head fins;
  // stingrays: a rounded diamond.
  const H = span / 2, L = len;
  const T = [[0, 0.12, 0.1]];                                            // dome
  const half = manta
    ? [[0.08, L * 0.36], [0.17, L * 0.56], [0.24, L * 0.4], [H * 0.45, L * 0.22], [H, -L * 0.12], [H * 0.62, -L * 0.2], [H * 0.3, -L * 0.34], [0.12, -L * 0.44]]
    : [[H * 0.35, L * 0.45], [H, -L * 0.05], [H * 0.45, -L * 0.38]];
  const rim = [[0, 0, manta ? L * 0.34 : L * 0.55], ...half.map(([x, z]) => [x, 0, z]), [0, 0, -L * 0.45], ...half.slice().reverse().map(([x, z]) => [-x, 0, z])];
  const pos = [];
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length];
    pos.push(...T[0], ...b, ...a);                                          // top
    pos.push(0, -0.05, 0.1, ...a, ...b);                                   // bottom
  }
  // tail
  pos.push(0.03, 0.02, -len * 0.42, -0.03, 0.02, -len * 0.42, 0, 0, -len * 0.45 - tailLen);
  pos.push(-0.03, 0.02, -len * 0.42, 0.03, 0.02, -len * 0.42, 0, 0, -len * 0.45 - tailLen);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return part(g, (x, y) => (y < -0.005 ? bottom : top));
}
// wings ripple from the body out to the tips
const rayPatch = (speed, amp) => /* glsl */`
{
  float ax = abs(position.x);
  transformed.y += sin(uTime * ${speed.toFixed(2)} + iPhase - ax * 1.1 + position.z * 0.6) * pow(ax, 1.4) * ${amp.toFixed(3)};
}`;

// ---------- jellyfish ----------
function jellyGeometry() {
  const parts = [part(new THREE.SphereGeometry(0.38, 9, 4, 0, TAU, 0, Math.PI / 2), (x, y) => (y > 0.3 ? '#ffd1ec' : '#ff9ad5'))];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU, L = 0.7 + (i % 3) * 0.3, x = Math.cos(a) * 0.22, z = Math.sin(a) * 0.22;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x - 0.03, 0, z, x + 0.03, 0, z, x, -L, z], 3));
    parts.push(part(g, '#ffc2e6'));
  }
  return merge(parts);
}
const JELLY_PATCH = /* glsl */`
{
  float ph = uTime * 1.9 + iPhase;
  float bell = step(-0.01, position.y);
  transformed.xz *= 1.0 + 0.16 * sin(ph) * bell;           // pulse
  transformed.y *= 1.0 - 0.1 * sin(ph) * bell;
  float d = max(-position.y, 0.0);                          // tentacles trail and curl
  transformed.x += sin(ph * 0.6 + d * 3.0) * d * 0.18;
  transformed.z += cos(ph * 0.5 + d * 2.5) * d * 0.12;
}`;

// ---------- beach crabs ----------
function crabGeometry() {
  // faces +z (towards the sea), walks sideways along x
  const red = '#e8553b', dark = '#b8382a';
  const parts = [part(new THREE.SphereGeometry(1, 7, 4), (x, y) => (y > 0.02 ? red : dark), mat([0, 0.11, 0], [0, 0, 0], [0.17, 0.08, 0.13]))];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const g = new THREE.BoxGeometry(0.2, 0.025, 0.025);
      g.translate(side * 0.1, 0, 0);
      parts.push(part(g, dark, mat([side * 0.12, 0.08, -0.06 + k * 0.06], [0, 0, side * -0.6])));
    }
    parts.push(part(new THREE.SphereGeometry(1, 5, 3), red, mat([side * 0.13, 0.12, 0.16], [0, 0, 0], [0.06, 0.045, 0.05]))); // claw
    parts.push(part(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 4), '#2b1a14', mat([side * 0.05, 0.2, 0.09])));            // eye stalk
  }
  const g = merge(parts);
  addFloatAttr(g, 'aLeg', (x, y) => (Math.abs(x) > 0.16 && y < 0.1 ? 1 : 0));
  return g;
}
const CRAB_PATCH = /* glsl */`
{
  transformed.y += sin(uTime * 18.0 + iPhase + position.z * 30.0) * aLeg * 0.03;
}`;

// ---------- seagulls ----------
function gullGeometry() {
  const parts = [part(new THREE.SphereGeometry(1, 6, 4), '#ffffff', mat([0, 0, 0], [0, 0, 0], [0.12, 0.11, 0.38]))];
  parts.push(part(new THREE.ConeGeometry(0.03, 0.12, 4), '#ffb020', mat([0, 0, 0.42], [Math.PI / 2, 0, 0])));
  for (const side of [-1, 1]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(side > 0
      ? [0, 0.02, 0.12, 0.95, 0.05, -0.05, 0, 0.02, -0.12]
      : [0, 0.02, 0.12, 0, 0.02, -0.12, -0.95, 0.05, -0.05], 3));
    parts.push(part(g, (x) => (Math.abs(x) > 0.6 ? '#3d4650' : '#c9d1d8')));
  }
  return merge(parts);
}
const GULL_PATCH = /* glsl */`
{
  float ax = abs(position.x);
  float flapping = step(0.0, sin(uTime * 0.35 + iPhase));   // flap for a while, then glide
  transformed.y += sin(uTime * 7.0 + iPhase) * ax * 0.35 * flapping + ax * 0.08;
}`;

export function createSeaLife() {
  const r = rng(4242);
  const group = new THREE.Group();
  group.name = 'sealife';
  const updates = [];

  // turtles: cruise over the reef shelf
  {
    const list = swimmerList(r, 6, { dMin: 60, dMax: 120, radMin: 10, radMax: 22, minDepth: 4 }, 1.1, (r) => ({ height: range(r, 1.5, 3), bob: 0.6, scale: range(r, 0.9, 1.3) }));
    const mesh = instanced(turtleGeometry(), animMat('turtle', TURTLE_PATCH, { attributes: ['iPhase', 'aFlap'] }), list.length, r);
    group.add(mesh);
    updates.push(makeSwimmers(mesh, list, { above: 1, below: 1.4, bank: 0.4 }));
  }
  // manta rays: big slow loops in the deeper water beyond the reef
  {
    const list = swimmerList(r, 3, { dMin: 120, dMax: 190, radMin: 22, radMax: 40, minDepth: 11 }, 2.2, (r) => ({ height: range(r, 4, 7), bob: 1.5, scale: range(r, 1.1, 1.5) }));
    const mesh = instanced(merge([rayGeometry(3.6, 2.2, '#263a4d', '#f1f3f4', 1.4, true)]), animMat('manta', rayPatch(1.3, 0.3), { side: THREE.DoubleSide }), list.length, r);
    group.add(mesh);
    updates.push(makeSwimmers(mesh, list, { above: 2, below: 2.5, bank: 0.8, yResponse: 0.5 }));
  }
  // stingrays: glide just above the sandy floor
  {
    const list = swimmerList(r, 7, { dMin: 50, dMax: 150, radMin: 6, radMax: 14, minDepth: 3 }, 0.9, (r) => ({ height: 0.35, bob: 0.1, scale: range(r, 0.8, 1.2) }));
    const mesh = instanced(merge([rayGeometry(1.2, 1.2, '#b89c6e', '#efe6d2', 0.9)]), animMat('stingray', rayPatch(3.2, 0.12), { side: THREE.DoubleSide }), list.length, r);
    group.add(mesh);
    updates.push(makeSwimmers(mesh, list, { above: 0.3, below: 1.5, bank: 0.2, yResponse: 2 }));
  }
  // jellyfish: little drifting groups in open water
  {
    const jellies = [];
    for (let c = 0; c < 6; c++) {
      const loop = findLoop(r, { dMin: 110, dMax: 210, radMin: 3, radMax: 6, minDepth: 9 });
      if (!loop) continue;
      for (let i = 0; i < 5; i++) {
        jellies.push({ x: loop.x + range(r, -6, 6), z: loop.z + range(r, -6, 6), y: range(r, -7, -2.5), ph: r() * TAU, s: range(r, 0.7, 1.3), drift: range(r, 0.2, 0.5) });
      }
    }
    const material = animMat('jelly', JELLY_PATCH, { side: THREE.DoubleSide, emissive: '#5a1d4a' });
    material.transparent = true; material.opacity = 0.72; material.depthWrite = false;
    const mesh = instanced(jellyGeometry(), material, jellies.length, r);
    mesh.renderOrder = 2;
    group.add(mesh);
    const o = new THREE.Object3D();
    updates.push((dt, t) => {
      jellies.forEach((j, i) => {
        // each pulse pushes the jelly up a little, then it sinks gently
        const y = j.y + Math.sin(t * 0.25 + j.ph) * 1.2;
        o.position.set(j.x + Math.sin(t * 0.05 * j.drift + j.ph) * 3, Math.max(y, groundH(j.x, j.z) + 2), j.z + Math.cos(t * 0.04 * j.drift + j.ph) * 3);
        o.rotation.set(Math.sin(t * 0.3 + j.ph) * 0.15, j.ph, Math.cos(t * 0.27 + j.ph) * 0.15);
        o.scale.setScalar(j.s);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  // crabs: scuttle sideways along the dry sand, pause, scuttle back
  {
    const crabs = [];
    for (let k = 0; k < 400 && crabs.length < 10; k++) {
      const a = r() * TAU, d = range(r, 25, 60), x = Math.cos(a) * d, z = Math.sin(a) * d;
      const h = groundH(x, z), t = islandT(x, z);
      if (h < 0.25 || h > 1.2 || t < 0.82) continue;
      const out = Math.atan2(x, z), run = range(r, 1.5, 3.5), tx = Math.cos(out) * run, tz = -Math.sin(out) * run;
      if (groundH(x + tx, z + tz) < 0.15 || groundH(x - tx, z - tz) < 0.15) continue;   // both ends of its walk on dry sand
      crabs.push({ x, z, out, ph: r() * TAU, run, speed: range(r, 0.5, 0.9) });
    }
    const mesh = instanced(crabGeometry(), animMat('crab', CRAB_PATCH, { attributes: ['iPhase', 'aLeg'] }), crabs.length, r);
    group.add(mesh);
    const o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    updates.push((dt, t) => {
      crabs.forEach((c, i) => {
        // sideways along the shore (tangent), with pauses
        const s = clamp(Math.sin(t * c.speed + c.ph) * 1.6, -1, 1) * c.run;
        const tx = Math.cos(c.out), tz = -Math.sin(c.out);
        const x = c.x + tx * s, z = c.z + tz * s;
        o.position.set(x, Math.max(groundH(x, z), waveH(x, z, t) - 0.05), z);
        o.rotation.set(0, c.out, 0);
        o.scale.setScalar(1.2);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  // seagulls: wheel around above the island
  {
    const gulls = [];
    for (let i = 0; i < 7; i++) gulls.push({ rad: range(r, 14, 38), h: range(r, 13, 24), w: range(r, 0.12, 0.22) * (r() < 0.5 ? -1 : 1), a0: r() * TAU, cx: range(r, -10, 10), cz: range(r, -10, 10) });
    const mesh = instanced(gullGeometry(), animMat('gull', GULL_PATCH, { side: THREE.DoubleSide, underwater: false }), gulls.length, r);
    group.add(mesh);
    const o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    updates.push((dt, t) => {
      gulls.forEach((g, i) => {
        const a = g.a0 + t * g.w;
        const x = g.cx + Math.cos(a) * g.rad, z = g.cz + Math.sin(a) * g.rad;
        const vx = -Math.sin(a) * g.w, vz = Math.cos(a) * g.w;
        o.position.set(x, g.h + Math.sin(t * 0.4 + g.a0) * 1.5, z);
        o.rotation.set(0, Math.atan2(vx, vz), Math.sign(g.w) * 0.35);   // bank into the circle
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  return {
    group,
    update(dt, t) { for (const u of updates) u(dt, t); },
  };
}
