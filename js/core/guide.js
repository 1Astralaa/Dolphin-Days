// "This way!": a short camera fly-to in Story mode. When a new goal appears somewhere far off, the
// camera glides over to it, holds for a moment so you can see where it is, then swoops back
// behind the dolphin, which is now facing that way. Tap / Space / Enter / A skips it.
import * as THREE from '../../lib/three.module.min.js';
import { clamp, smoothstep } from './utils.js';
import { groundH } from '../world/heights.js';
import { collideSphere } from '../world/collision.js';

const OUT = 1.3, HOLD = 1.9, BACK = 0.9;   // seconds
const ease = (u) => smoothstep(0, 1, u);

export class Guide {
  constructor(els) {
    this.els = els;            // { root }
    this.active = false;
    this.fromPos = new THREE.Vector3(); this.fromQ = new THREE.Quaternion();
    this.shotPos = new THREE.Vector3(); this.shotQ = new THREE.Quaternion();
    this.endPos = new THREE.Vector3(); this.endQ = new THREE.Quaternion();
    this._m = new THREE.Matrix4(); this._up = new THREE.Vector3(0, 1, 0);
    this.onTurn = null;        // called as it heads back: turn the dolphin to face the goal
  }

  // camera: where it is now; from: the dolphin's position; target: the goal
  start(camera, from, target) {
    this.target = { x: target.x, y: target.y, z: target.z };
    let dx = target.x - from.x, dz = target.z - from.z;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    // a little short of the goal, off to one side, looking at it; if rocks or an island are in the
    // way, try other spots round the goal until one has a clear view
    const back = Math.min(16, d * 0.5);
    const spot = (ang, dist) => {
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const bx = dx * ca - dz * sa, bz = dz * ca + dx * sa;     // the way back from the goal, turned by ang
      const x = target.x - bx * dist, z = target.z - bz * dist;
      const y = target.y < -0.5 ? clamp(target.y + 4, groundH(x, z) + 2, -1.5) : target.y + 6;   // underwater: stay under
      return { x, y, z };
    };
    const clear = (p) => {
      if (p.y < groundH(p.x, p.z) + 1.2) return false;
      for (let k = 1; k < 12; k++) {
        const u = k / 12, x = p.x + (target.x - p.x) * u, y = p.y + (target.y - p.y) * u, z = p.z + (target.z - p.z) * u;
        if (y < groundH(x, z) + 0.6) return false;
        if (u < 0.85 && collideSphere({ x, y, z }, 1.5)) return false;   // rocks, wrecks, ruins
      }
      if (collideSphere({ ...p }, 1.5)) return false;
      return true;
    };
    let shot = null;
    outer: for (const dist of [Math.hypot(back, 6), back * 0.6 + 4, 22]) {
      for (const ang of [0.36, -0.36, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, Math.PI]) {
        const p = spot(ang, dist);
        if (clear(p)) { shot = p; break outer; }
      }
    }
    shot ||= { x: target.x, y: Math.max(target.y + 8, groundH(target.x, target.z) + 10), z: target.z + 0.01 };   // straight above
    this.shotPos.set(shot.x, shot.y, shot.z);
    this._m.lookAt(this.shotPos, new THREE.Vector3(target.x, target.y, target.z), this._up);
    this.shotQ.setFromRotationMatrix(this._m);
    this.fromPos.copy(camera.position); this.fromQ.copy(camera.quaternion);
    this.t = 0; this.phase = 'out'; this.active = true; this.startedAt = performance.now();
    this.els.root.classList.remove('hidden');
    document.body.classList.add('guiding');
    void this.els.root.offsetWidth;
    this.els.root.classList.add('on');
  }

  // skip to the end (a tap / key press); ignored for a moment after it starts, so the press that
  // closed the conversation doesn't skip it straight away
  skip() {
    if (!this.active || performance.now() - this.startedAt < 450) return;
    if (this.phase !== 'back') this.goBack();
  }
  // stop at once (no swoop back)
  stop() {
    if (!this.active) return;
    if (this.phase !== 'back') this.onTurn?.(this.target);
    this.finish();
  }
  goBack(camera) {
    this.phase = 'back'; this.t = 0;
    this.fromPos.copy(this.curPos || this.shotPos); this.fromQ.copy(this.curQ || this.shotQ);
    this.onTurn?.(this.target);
    this.els.root.classList.remove('on');
  }
  finish() {
    this.active = false; this.phase = null; this.curPos = this.curQ = null;
    this.els.root.classList.remove('on');
    this.els.root.classList.add('hidden');
    document.body.classList.remove('guiding');
  }

  // after the follow camera has placed the camera: override it while the fly-to runs
  apply(dt, camera) {
    if (!this.active) return;
    this.t += dt;
    let u;
    const pos = (this.curPos ||= new THREE.Vector3()), q = (this.curQ ||= new THREE.Quaternion());
    if (this.phase === 'out') {
      u = ease(Math.min(1, this.t / OUT));
      pos.lerpVectors(this.fromPos, this.shotPos, u); q.slerpQuaternions(this.fromQ, this.shotQ, u);
      if (this.t >= OUT) { this.phase = 'hold'; this.t = 0; }
    } else if (this.phase === 'hold') {
      // drift in a touch while holding
      const k = this.t / HOLD;
      pos.copy(this.shotPos).lerp(new THREE.Vector3(this.target.x, this.target.y, this.target.z), k * 0.12); q.copy(this.shotQ);
      if (this.t >= HOLD) this.goBack();
    } else {
      // back to wherever the follow camera is now (behind the dolphin, facing the goal)
      u = ease(Math.min(1, this.t / BACK));
      pos.lerpVectors(this.fromPos, camera.position, u); q.slerpQuaternions(this.fromQ, camera.quaternion, u);
      if (this.t >= BACK) { this.finish(); return; }
    }
    camera.position.copy(pos); camera.quaternion.copy(q);
  }
}
