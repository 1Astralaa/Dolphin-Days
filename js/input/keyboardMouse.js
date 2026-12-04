// Mouse & keyboard, third-person "mouse aim" (like most third-person games):
//  - moving the mouse (captured with pointer lock) turns the camera directly, 1:1, so the view
//    never jitters or drifts. The dolphin smoothly swims towards wherever the camera looks:
//    left/right turns, up/down climbs or dives.
//  - W / S swim forward / backward, A / D swim sideways (and spin in the air)
//  - Shift or left click = boost, Space or right click = jump
// Output: the shared { x, y, boost, jump } plus { throttle, strafe } and the aim { aimYaw, aimPitch }.
// x / y are left at 0: the controller steers from the aim instead.
import { clamp, wrapAngle, dampAngle } from '../core/utils.js';
import { DOLPHIN } from '../config.js';

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  boost: ['ShiftLeft', 'ShiftRight'], jump: ['Space'],
};
const RAMP = 8;             // keys ease in/out (per second)
// how far the view turns per pixel of mouse movement (radians, at sensitivity 1x)
const AIM_PER_PIXEL = 0.0024;
const AIM_PITCH_MAX = DOLPHIN.pitchMax;   // look (and swim) at most this far up / down

export class KeyboardMouse {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.enabled = false;
    this.keys = new Set();
    this.kx = 0; this.kt = 0;
    this.aim = { yaw: 0, pitch: 0 };
    this.needSync = true;      // line the aim up with the dolphin on the next frame
    this.lastYaw = null;
    this.mouseBoost = false;
    this.jumpQueued = false;
    this.locked = false;
    this.onLockChange = null;   // (locked) => void, set by the Input manager

    addEventListener('keydown', (e) => {
      if (!this.enabled || e.target?.tagName === 'INPUT') return;   // typing a name
      if (Object.values(KEYS).some((k) => k.includes(e.code))) e.preventDefault();
      if (!this.keys.has(e.code) && KEYS.jump.includes(e.code)) this.jumpQueued = true;
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseBoost = false; });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.locked) return;
      // browsers also send zero-movement mousemoves when the page changes under the cursor: ignore them
      if (!e.movementX && !e.movementY) return;
      // some browsers report a huge jump on the first move after locking: ignore those
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      const k = AIM_PER_PIXEL * this.settings.mouseSens;
      this.aim.yaw = wrapAngle(this.aim.yaw - e.movementX * k);                 // mouse right = turn right
      const up = this.settings.invertY ? e.movementY : -e.movementY;            // mouse up = look up
      this.aim.pitch = clamp(this.aim.pitch + up * k, -AIM_PITCH_MAX, AIM_PITCH_MAX);
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked) { this.lock(); return; } // first click only captures the mouse
      if (e.button === 0) this.mouseBoost = true;
      if (e.button === 2) this.jumpQueued = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseBoost = false; });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.mouseBoost = false;
      if (was !== this.locked) this.onLockChange?.(this.locked);
    });
  }

  lock() {
    if (this.locked || !this.canvas.requestPointerLock) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { /* browser refused (e.g. just exited with Esc); click again */ });
    } catch { /* not supported */ }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock?.(); }

  down(name) { return KEYS[name].some((k) => this.keys.has(k)); }

  // Look the way the dolphin faces (after a restart / respawn / switching to this scheme).
  resetAim() { this.needSync = true; }

  // Called every frame before read(): keeps the aim sensible when the world turns the dolphin
  // (shore, map edge) or it steers in the air, so it never fights to turn back.
  follow(ctrl, dt) {
    if (this.needSync || this.lastYaw === null) {
      this.aim.yaw = ctrl.yaw; this.aim.pitch = 0; this.needSync = false;
    } else if (ctrl.mode === 'air') {
      this.aim.yaw = wrapAngle(this.aim.yaw + wrapAngle(ctrl.yaw - this.lastYaw));
    } else if (ctrl.forced) {
      this.aim.yaw = dampAngle(this.aim.yaw, ctrl.yaw, 6, dt);
    }
    this.lastYaw = ctrl.yaw;
  }

  setEnabled(on) {
    this.enabled = on;
    this.keys.clear(); this.kx = this.kt = 0; this.mouseBoost = false; this.jumpQueued = false;
    this.resetAim();
    if (!on) this.unlock();
  }

  read(dt, out) {
    const tx = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const tt = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    const k = Math.min(1, RAMP * dt);
    this.kx += (tx - this.kx) * k; this.kt += (tt - this.kt) * k;

    out.x = 0; out.y = 0;
    out.aimYaw = this.aim.yaw;
    out.aimPitch = this.aim.pitch;
    out.throttle = clamp(this.kt, -1, 1);
    out.strafe = clamp(this.kx, -1, 1);
    out.boost = this.down('boost') || this.mouseBoost;
    out.jump = this.jumpQueued;
    this.jumpQueued = false;
  }
}
