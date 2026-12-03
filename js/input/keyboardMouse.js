// Mouse & keyboard, third-person "mouse-look" style:
//  - the mouse (captured with pointer lock) aims: left/right turns, up/down tilts the nose
//  - W / S swim forward / backward, A / D swim sideways (and spin in the air)
//  - Shift or left click = boost, Space or right click = jump
// Output adds { aim: { yaw, pitch }, throttle } to the shared input format; the dolphin turns
// towards the aimed direction and the camera follows the aim, so the view answers the mouse instantly.
import { clamp, wrapAngle, damp } from '../core/utils.js';
import { DOLPHIN } from '../config.js';

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  boost: ['ShiftLeft', 'ShiftRight'], jump: ['Space'],
};
const RAMP = 8;             // keys ease in/out (per second)
const LOOK_SCALE = 0.0026;  // radians of aim per pixel of mouse movement (x sensitivity)

export class KeyboardMouse {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.enabled = false;
    this.keys = new Set();
    this.kx = 0; this.kt = 0;
    this.aim = { yaw: 0, pitch: 0 };
    this.aimReady = false;      // aim is synced to the dolphin on first use
    this.mouseBoost = false;
    this.jumpQueued = false;
    this.locked = false;
    this.onLockChange = null;   // (locked) => void, set by the Input manager

    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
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
      const k = LOOK_SCALE * this.settings.mouseSens;
      const inv = this.settings.invertY ? -1 : 1;
      this.aim.yaw = wrapAngle(this.aim.yaw - e.movementX * k);
      this.aim.pitch = clamp(this.aim.pitch - e.movementY * k * inv, -DOLPHIN.pitchMax, DOLPHIN.pitchMax);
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

  // Point the aim where the dolphin is facing (start, restart, scheme change).
  syncAim(dolphin) { this.aim.yaw = dolphin.yaw; this.aim.pitch = dolphin.mode === 'swim' ? dolphin.pitch : 0; this.aimReady = true; }

  setEnabled(on) {
    this.enabled = on;
    this.keys.clear(); this.kx = this.kt = 0; this.mouseBoost = false; this.jumpQueued = false;
    this.aimReady = false;
    if (!on) this.unlock();
  }

  read(dt, out, dolphin) {
    if (dolphin && !this.aimReady) this.syncAim(dolphin);
    // when the shore or world edge turns the dolphin, let the aim follow so they don't fight
    if (dolphin && dolphin.forced) this.aim.yaw = dolphin.yaw;
    // after a jump, ease a steep aim back towards level so re-entry doesn't dive into the floor
    if (dolphin && dolphin.mode === 'air') this.aim.pitch = damp(this.aim.pitch, 0, 1.5, dt);

    const tx = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const tt = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    const k = Math.min(1, RAMP * dt);
    this.kx += (tx - this.kx) * k; this.kt += (tt - this.kt) * k;

    out.x = clamp(this.kx, -1, 1);
    out.y = 0;
    out.throttle = clamp(this.kt, -1, 1);
    out.aim = this.aim;
    out.boost = this.down('boost') || this.mouseBoost;
    out.jump = this.jumpQueued;
    this.jumpQueued = false;
  }
}
