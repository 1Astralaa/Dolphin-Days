// Mouse & keyboard. The mouse works like a controller's stick, so steering feels the same as on
// a controller:
//  - moving the mouse (captured with pointer lock) pushes a virtual stick: left/right turns,
//    up/down tilts the nose. The faster you move it, the harder you turn; when you stop, the
//    stick springs back to centre and the dolphin straightens out.
//  - W / S swim forward / backward, A / D swim sideways (and spin in the air)
//  - Shift or left click = boost, Space or right click = jump
// Output: the shared { x, y, boost, jump } (x / y = the virtual stick) plus { throttle, strafe }.
import { clamp } from '../core/utils.js';

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  boost: ['ShiftLeft', 'ShiftRight'], jump: ['Space'],
};
const RAMP = 8;             // keys ease in/out (per second)
// virtual stick: each pixel of mouse movement pushes it this far (x sensitivity), and it springs
// back to centre at this rate (per second). Moving the mouse at ~500 px/s holds a full turn.
const STICK_PUSH = 0.011;
const STICK_RETURN = { x: 5.5, y: 3 };  // up/down springs back slower, so dives are easy to hold

export class KeyboardMouse {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.enabled = false;
    this.keys = new Set();
    this.kx = 0; this.kt = 0;
    this.stick = { x: 0, y: 0 };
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
      const k = STICK_PUSH * this.settings.mouseSens;
      this.stick.x = clamp(this.stick.x + e.movementX * k, -1, 1);
      this.stick.y = clamp(this.stick.y - e.movementY * k, -1, 1); // mouse up = nose up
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

  resetStick() { this.stick.x = this.stick.y = 0; }

  setEnabled(on) {
    this.enabled = on;
    this.keys.clear(); this.kx = this.kt = 0; this.mouseBoost = false; this.jumpQueued = false;
    this.resetStick();
    if (!on) this.unlock();
  }

  read(dt, out) {
    const tx = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const tt = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    const k = Math.min(1, RAMP * dt);
    this.kx += (tx - this.kx) * k; this.kt += (tt - this.kt) * k;

    out.x = this.stick.x;
    out.y = this.stick.y;
    out.throttle = clamp(this.kt, -1, 1);
    out.strafe = clamp(this.kx, -1, 1);
    out.boost = this.down('boost') || this.mouseBoost;
    out.jump = this.jumpQueued;
    this.jumpQueued = false;
    // the stick springs back to centre
    this.stick.x *= Math.exp(-STICK_RETURN.x * dt);
    this.stick.y *= Math.exp(-STICK_RETURN.y * dt);
  }
}
