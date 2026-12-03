// Mouse & keyboard. The mouse (captured with pointer lock) moves a virtual stick that eases back to
// centre when you stop moving it; an on-screen reticle shows where it is. WASD / arrows also steer.
// Left click / Shift = boost, right click / Space = jump.
import { clamp } from '../core/utils.js';

export const KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  boost: ['ShiftLeft', 'ShiftRight', 'KeyK'], jump: ['Space', 'KeyJ'],
};
const RAMP = 7;            // keyboard axes ease in/out (per second)
const MOUSE_SCALE = 0.0045; // stick travel per pixel of mouse movement (x sensitivity)
const RECENTRE_DELAY = 0.18, RECENTRE_RATE = 2.2;

export class KeyboardMouse {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.enabled = false;
    this.keys = new Set();
    this.kx = 0; this.ky = 0;
    this.mx = 0; this.my = 0; this.idle = 0;
    this.mouseBoost = false;
    this.jumpQueued = false;
    this.locked = false;
    this.onLockChange = null; // (locked) => void, set by the Input manager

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
      const k = MOUSE_SCALE * this.settings.mouseSens;
      this.mx = clamp(this.mx + e.movementX * k, -1, 1);
      this.my = clamp(this.my - e.movementY * k, -1, 1);
      this.idle = 0;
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
      if (!this.locked) { this.mouseBoost = false; this.mx = this.my = 0; }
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

  setEnabled(on) {
    this.enabled = on;
    this.keys.clear(); this.kx = this.ky = this.mx = this.my = 0; this.mouseBoost = false; this.jumpQueued = false;
    if (!on) this.unlock();
  }

  read(dt, out) {
    const tx = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const ty = (this.down('up') ? 1 : 0) - (this.down('down') ? 1 : 0);
    const k = Math.min(1, RAMP * dt);
    this.kx += (tx - this.kx) * k; this.ky += (ty - this.ky) * k;
    // mouse stick eases back to centre once the mouse stops moving
    this.idle += dt;
    if (this.idle > RECENTRE_DELAY) {
      const f = Math.exp(-RECENTRE_RATE * dt);
      this.mx *= f; this.my *= f;
    }
    out.x = clamp(this.kx + this.mx, -1, 1);
    out.y = clamp(this.ky + this.my, -1, 1);
    out.boost = this.down('boost') || this.mouseBoost;
    out.jump = this.jumpQueued;
    this.jumpQueued = false;
  }
}
