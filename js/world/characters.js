// The game's animal characters as single animated meshes (rivals in Challenges, and later the Story
// cast): other dolphins, a sea turtle and a sailfish. Each is one mesh / one draw call; swimming
// motion is a small vertex-shader patch driven by a per-character phase.
import * as THREE from '../../lib/three.module.min.js';
import { part, merge, mat, addFloatAttr } from '../core/geometry.js';
import { makeMaterial } from './materials.js';
import { createDolphin } from '../dolphin/model.js';
import { turtleGeometry } from './sealife.js';
import { clamp, damp, wrapAngle, rng } from '../core/utils.js';

// ---------- sailfish ----------
function sailfishGeometry() {
  const r = rng(11);
  const back = '#1f4f9a', side = '#8fb7e0', belly = '#eef4f8';
  const body = part(new THREE.SphereGeometry(1, 10, 6), (x, y) => (y > 0.12 ? back : y > -0.1 ? side : belly), mat([0, 0, 0], [0, 0, 0], [0.2, 0.27, 1.15]), 0.05, r);
  const bill = part(new THREE.ConeGeometry(0.035, 0.85, 5), '#1b3355', mat([0, 0.02, 1.48], [Math.PI / 2, 0, 0]));
  // the big sail: X -> backwards, Y -> up
  const sail = new THREE.Shape();
  sail.moveTo(0, 0); sail.quadraticCurveTo(0.1, 0.85, 0.45, 0.95); sail.lineTo(1.2, 0.55); sail.quadraticCurveTo(1.45, 0.2, 1.55, 0); sail.lineTo(0, 0);
  const sailG = new THREE.ExtrudeGeometry(sail, { depth: 0.025, bevelEnabled: false, curveSegments: 4 });
  sailG.translate(0, 0, -0.0125);
  const sailP = part(sailG, (x, y, z, f) => (f % 7 === 0 ? '#7fc6ff' : '#2c6fd0'), mat([0, 0.2, 0.75], [0, Math.PI / 2, 0]), 0.06, r);
  // forked tail: X -> span, Y -> forwards
  const tail = new THREE.Shape();
  tail.moveTo(0, 0.05); tail.lineTo(0.5, -0.35); tail.lineTo(0.38, -0.38); tail.lineTo(0, -0.12); tail.lineTo(-0.38, -0.38); tail.lineTo(-0.5, -0.35); tail.lineTo(0, 0.05);
  const tailG = new THREE.ExtrudeGeometry(tail, { depth: 0.03, bevelEnabled: false });
  tailG.translate(0, 0, -0.015);
  tailG.rotateX(Math.PI / 2); tailG.rotateZ(Math.PI / 2);          // stand it upright, pointing back
  const tailP = part(tailG, back, mat([0, 0, -1.1]));
  const fins = [1, -1].map((s) => part(new THREE.BoxGeometry(0.3, 0.02, 0.12), side, mat([s * 0.22, -0.1, 0.45], [0, s * 0.5, s * -0.4])));
  const eyes = [1, -1].map((s) => part(new THREE.IcosahedronGeometry(0.045, 0), '#10161c', mat([s * 0.15, 0.06, 0.92])));
  const g = merge([body, bill, sailP, tailP, ...fins, ...eyes]);
  return g;
}
const FISH_PATCH = /* glsl */`
{
  float bt = clamp((0.3 - position.z) / 1.6, 0.0, 1.0);
  transformed.x += sin(uPhase - position.z * 3.0) * bt * bt * 0.24;
}`;
const TURTLE_PATCH = /* glsl */`
{
  transformed.y += sin(uPhase) * aFlap * 0.34;
  transformed.z += cos(uPhase) * aFlap * 0.12;
}`;

// Create a character. `colours` only applies to dolphins.
export function createCharacter(kind, { colours, scale = 1 } = {}) {
  const uniforms = { uPhase: { value: 0 } };
  let mesh, dolphin;
  if (kind === 'dolphin') {
    dolphin = createDolphin(colours);
    mesh = dolphin.mesh;
  } else if (kind === 'turtle') {
    const g = turtleGeometry();
    mesh = new THREE.Mesh(g, makeMaterial({ uniforms, vertexPatch: TURTLE_PATCH, attributes: ['aFlap'], key: 'char-turtle' }));
  } else {
    mesh = new THREE.Mesh(sailfishGeometry(), makeMaterial({ uniforms, vertexPatch: FISH_PATCH, key: 'char-fish' }));
  }
  mesh.rotation.order = 'YXZ';
  mesh.scale.setScalar(scale);
  mesh.frustumCulled = false;
  // a fake controller state for the dolphin model's sync()
  const st = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, look: { yaw: 0, pitch: 0, roll: 0, heave: 0 }, anim: { phase: 0, amp: 0.12, turn: 0, arch: 0 } };
  let lastYaw = null, roll = 0;
  return {
    kind, mesh,
    // Pose the character: position, heading, nose up/down and how fast it's swimming.
    update(dt, p, speed) {
      const yawRate = lastYaw === null ? 0 : wrapAngle(p.yaw - lastYaw) / Math.max(dt, 1e-3);
      lastYaw = p.yaw;
      roll = damp(roll, clamp(-yawRate * 0.35, -0.6, 0.6), 4, dt);
      if (dolphin) {
        st.pos.x = p.x; st.pos.y = p.y; st.pos.z = p.z; st.yaw = p.yaw; st.pitch = p.pitch; st.roll = roll;
        st.anim.phase += dt * (2.4 + speed * 0.5);
        st.anim.amp = 0.03 + clamp(speed / 17, 0, 1) * 0.13;
        st.anim.turn = damp(st.anim.turn, clamp(yawRate * 0.17, -0.45, 0.45), 6, dt);
        dolphin.sync(st);
        return;
      }
      uniforms.uPhase.value += dt * (kind === 'turtle' ? 1.2 + speed * 0.25 : 3 + speed * 0.6);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(-p.pitch, p.yaw, roll);
    },
  };
}
