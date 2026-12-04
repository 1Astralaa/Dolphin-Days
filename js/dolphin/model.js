// Procedural low-poly dolphin. The body is lofted from cross-section "stations" along its length;
// fins and flukes are extruded shapes. Everything is merged into one mesh (one draw call).
// Swimming motion is done on the GPU: a vertex shader bends the body with a travelling wave that
// grows towards the tail, bends it sideways into turns and arches it during jumps.
// Local frame: nose points to +Z, back to +Y. Length ~2.7 m.
import * as THREE from '../../lib/three.module.min.js';
import { part, merge, mat } from '../core/geometry.js';
import { makeMaterial } from '../world/materials.js';
import { rng, lerp } from '../core/utils.js';

// [z, half width, half height, centre y]
const STATIONS = [
  [1.26, 0.015, 0.015, -0.07],
  [1.19, 0.055, 0.045, -0.07],
  [1.10, 0.080, 0.065, -0.06],
  [1.02, 0.135, 0.140, -0.02],
  [0.90, 0.205, 0.225, 0.04],
  [0.70, 0.265, 0.285, 0.04],
  [0.42, 0.305, 0.315, 0.02],
  [0.12, 0.300, 0.310, 0.01],
  [-0.18, 0.260, 0.285, 0.00],
  [-0.46, 0.195, 0.235, 0.00],
  [-0.72, 0.125, 0.180, 0.00],
  [-0.93, 0.070, 0.135, 0.00],
  [-1.08, 0.042, 0.095, 0.00],
  [-1.17, 0.026, 0.055, 0.00],
]
const RADIAL = 10;
// the lofted body is generated first in the merged geometry: nose fan + ring quads + tail fan
export const BODY_TRIANGLES = RADIAL * 2 + (STATIONS.length - 1) * RADIAL * 2;

function stationAt(z) {
  for (let i = 0; i < STATIONS.length - 1; i++) {
    const a = STATIONS[i], b = STATIONS[i + 1];
    if (z <= a[0] && z >= b[0]) {
      const t = (a[0] - z) / (a[0] - b[0]);
      return [z, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
    }
  }
  return z > STATIONS[0][0] ? STATIONS[0] : STATIONS[STATIONS.length - 1];
}

// colours: the player's dolphin by default; other dolphins (rivals, story characters) pass their own
export const DOLPHIN_COLOURS = { back: '#3a6f9f', side: '#86bde0', belly: '#f3f7f9', fin: '#5f95bf', mouth: '#2e5b82' };
let BACK = new THREE.Color(), SIDE = new THREE.Color(), BELLY = new THREE.Color();
const _c = new THREE.Color();
// countershading by angle around the body (whole quads share a colour, giving clean bands):
// dark back, light flanks, white belly. Faces are generated as: nose fan, ring quads (2 tris), tail fan.
function bodyColor(x, y, z, f) {
  const quads = (STATIONS.length - 1) * RADIAL * 2;
  const j = f < RADIAL ? f : f < RADIAL + quads ? Math.floor((f - RADIAL) / 2) % RADIAL : (f - RADIAL - quads);
  const u = Math.sin((j + 0.5) / RADIAL * Math.PI * 2); // +1 top, -1 bottom
  if (u > 0.55) return _c.copy(BACK);
  if (u > 0.0) return _c.copy(SIDE).lerp(BACK, 0.35);
  if (u > -0.6) return _c.copy(SIDE);
  return _c.copy(BELLY);
}

function bodyGeometry() {
  const rings = STATIONS.map(([z, w, h, yc]) => {
    const ring = [];
    for (let j = 0; j < RADIAL; j++) {
      const a = j / RADIAL * Math.PI * 2;
      const s = Math.sin(a);
      ring.push([Math.cos(a) * w, yc + s * h * (s < 0 ? 0.9 : 1), z]);
    }
    return ring;
  });
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  // nose cap
  const tip = [0, STATIONS[0][3], STATIONS[0][0] + 0.03];
  for (let j = 0; j < RADIAL; j++) tri(tip, rings[0][j], rings[0][(j + 1) % RADIAL]);
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < RADIAL; j++) {
      const a = rings[i][j], b = rings[i][(j + 1) % RADIAL], c = rings[i + 1][j], d = rings[i + 1][(j + 1) % RADIAL];
      tri(a, c, b); tri(b, c, d);
    }
  }
  const last = rings[rings.length - 1], end = [0, 0, STATIONS[STATIONS.length - 1][0] - 0.02];
  for (let j = 0; j < RADIAL; j++) tri(last[j], end, last[(j + 1) % RADIAL]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// Mirror a non-indexed geometry across X, fixing the triangle winding.
function mirrorX(g) {
  g = g.clone();
  const p = g.attributes.position.array, c = g.attributes.color?.array;
  for (let i = 0; i < p.length; i += 9) {
    p[i] = -p[i]; p[i + 3] = -p[i + 3]; p[i + 6] = -p[i + 6];
    for (const arr of [p, c]) {
      if (!arr) continue;
      for (let k = 0; k < 3; k++) { const t = arr[i + 3 + k]; arr[i + 3 + k] = arr[i + 6 + k]; arr[i + 6 + k] = t; }
    }
  }
  return g;
}

function extrude(shape, depth) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function createDolphinGeometry(colours = DOLPHIN_COLOURS) {
  const C = { ...DOLPHIN_COLOURS, ...colours };
  BACK = new THREE.Color(C.back); SIDE = new THREE.Color(C.side); BELLY = new THREE.Color(C.belly);
  const r = rng(3);
  const parts = [part(bodyGeometry(), bodyColor, null, 0.035, r)];

  // dorsal fin (falcate, swept back). Shape X -> backwards, Y -> up.
  const dorsal = new THREE.Shape();
  dorsal.moveTo(0, 0);
  dorsal.quadraticCurveTo(0.16, 0.26, 0.44, 0.36);
  dorsal.quadraticCurveTo(0.33, 0.18, 0.40, 0.0);
  dorsal.lineTo(0, 0);
  parts.push(part(extrude(dorsal, 0.045), BACK.getHex(), mat([0, 0.27, 0.12], [0, Math.PI / 2, 0]), 0.04, r));

  // pectoral fins. Shape X -> outwards, Y -> forwards.
  const pec = new THREE.Shape();
  pec.moveTo(0, 0.07);
  pec.quadraticCurveTo(0.22, 0.05, 0.38, -0.14);
  pec.quadraticCurveTo(0.16, -0.08, 0, -0.07);
  pec.lineTo(0, 0.07);
  const pecGeo = extrude(pec, 0.03).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)); // lay flat
  const pecR = part(pecGeo, (x, y) => (y > -0.16 ? SIDE.getHex() : C.fin), mat([0.2, -0.14, 0.5], [0, 0, -0.55]), 0.04, r);
  parts.push(pecR, mirrorX(pecR));

  // tail flukes: one symmetric shape. Shape X -> span, Y -> forwards (negative = back).
  const fl = new THREE.Shape();
  fl.moveTo(0, 0.03);
  fl.quadraticCurveTo(0.17, 0.0, 0.52, -0.24);
  fl.quadraticCurveTo(0.41, -0.30, 0.26, -0.28);
  fl.quadraticCurveTo(0.11, -0.25, 0, -0.18);
  fl.quadraticCurveTo(-0.11, -0.25, -0.26, -0.28);
  fl.quadraticCurveTo(-0.41, -0.30, -0.52, -0.24);
  fl.quadraticCurveTo(-0.16, 0.0, 0, 0.03);
  parts.push(part(extrude(fl, 0.035), BACK.getHex(), mat([0, 0, -1.12], [Math.PI / 2, 0, 0]), 0.04, r));

  // eyes with a small highlight, and a little smile line
  for (const s of [1, -1]) {
    parts.push(part(new THREE.IcosahedronGeometry(0.036, 0), '#14212b', mat([s * 0.17, 0.02, 0.93])));
    parts.push(part(new THREE.IcosahedronGeometry(0.013, 0), '#ffffff', mat([s * 0.19, 0.04, 0.945])));
    parts.push(part(new THREE.BoxGeometry(0.012, 0.012, 0.2), C.mouth, mat([s * 0.08, -0.085, 1.06], [0.12, s * -0.4, 0])));
  }
  return merge(parts);
}

// Travelling-wave body animation (object space; the mesh is flat shaded, so lighting follows).
const VERTEX_PATCH = /* glsl */`
{
  float z = position.z;
  float bt = clamp((0.55 - z) / 1.95, 0.0, 1.0);    // 0 head .. 1 fluke tips
  float env = bt * bt;
  float wave = sin(uPhase - z * 2.6);
  float head = clamp((z - 0.55) / 0.8, 0.0, 1.0);
  transformed.y += wave * uAmp * (env - 0.12 * head);
  transformed.y += uArch * (env * 0.6 + head * head * 0.2);
  transformed.x += uTurn * (env * 0.55 + head * head * 0.12);
}`;

export function createDolphin(colours) {
  const uniforms = { uPhase: { value: 0 }, uAmp: { value: 0.1 }, uTurn: { value: 0 }, uArch: { value: 0 } };
  const material = makeMaterial({ uniforms, vertexPatch: VERTEX_PATCH, key: 'dolphin' });
  const mesh = new THREE.Mesh(createDolphinGeometry(colours), material);
  mesh.name = 'dolphin';
  mesh.frustumCulled = false;
  mesh.rotation.order = 'YXZ';
  return {
    mesh,
    // Copy the controller's pose and animation values onto the mesh/shader.
    sync(state) {
      const L = state.look;
      mesh.position.set(state.pos.x, state.pos.y + L.heave, state.pos.z);
      mesh.rotation.set(-(state.pitch + L.pitch), state.yaw + L.yaw, state.roll + L.roll);
      uniforms.uPhase.value = state.anim.phase;
      uniforms.uAmp.value = state.anim.amp;
      uniforms.uTurn.value = state.anim.turn;
      uniforms.uArch.value = state.anim.arch;
    },
  };
}
