// Input: keyboard (testing on desktop) and touch (floating joystick + Boost / Jump buttons).
// Output each frame: { x: -1..1 (right +), y: -1..1 (up +), boost: bool, jump: bool (edge) }.
import { clamp } from './utils.js';

const KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  boost: ['ShiftLeft', 'ShiftRight', 'KeyK'], jump: ['Space', 'KeyJ'],
};
const RAMP = 7;          // keyboard axes ease in/out (per second) so steering isn't twitchy
const STICK_RADIUS = 60; // px of thumb travel for full deflection
const DEADZONE = 0.1;
// pointer capture keeps a drag alive if the thumb slides off; it can throw on some browsers
const capture = (el, id) => { try { el.setPointerCapture(id); } catch { /* not critical */ } };

export class Input {
  constructor(ui) {
    this.ui = ui;   // { stickBase, stickKnob, boostBtn, jumpBtn, touchLayer }
    this.keys = new Set();
    this.kx = 0; this.ky = 0;
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.touchBoost = false;
    this.jumpQueued = false;
    this.out = { x: 0, y: 0, boost: false, jump: false };
    this.usingTouch = false;
    this.invertY = false;
    this.bindKeyboard();
    this.bindTouch();
  }

  bindKeyboard() {
    addEventListener('keydown', (e) => {
      if (Object.values(KEYS).some((k) => k.includes(e.code))) e.preventDefault();
      if (!this.keys.has(e.code) && KEYS.jump.includes(e.code)) this.jumpQueued = true;
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  bindTouch() {
    const { touchLayer, stickBase, stickKnob, boostBtn, jumpBtn } = this.ui;
    const st = this.stick;
    const place = () => {
      stickBase.style.transform = `translate(${st.ox}px, ${st.oy}px)`;
      stickKnob.style.transform = `translate(${st.ox + st.x * STICK_RADIUS}px, ${st.oy - st.y * STICK_RADIUS}px)`;
    };
    // floating stick: appears wherever the thumb lands on the left part of the screen
    touchLayer.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || st.id !== null) return;
      if (e.clientX > innerWidth * 0.55) return;
      this.usingTouch = true;
      st.id = e.pointerId; st.ox = e.clientX; st.oy = e.clientY; st.x = st.y = 0;
      capture(touchLayer, e.pointerId);
      stickBase.classList.add('on'); stickKnob.classList.add('on');
      place();
    });
    touchLayer.addEventListener('pointermove', (e) => {
      if (e.pointerId !== st.id) return;
      let dx = (e.clientX - st.ox) / STICK_RADIUS, dy = -(e.clientY - st.oy) / STICK_RADIUS;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        // drag the stick origin along so the thumb never "runs off" the stick
        st.ox += (dx / len) * (len - 1) * STICK_RADIUS; st.oy -= (dy / len) * (len - 1) * STICK_RADIUS;
        dx /= len; dy /= len;
      }
      st.x = dx; st.y = dy;
      place();
    });
    const end = (e) => {
      if (e.pointerId !== st.id) return;
      st.id = null; st.x = st.y = 0;
      stickBase.classList.remove('on'); stickKnob.classList.remove('on');
    };
    touchLayer.addEventListener('pointerup', end);
    touchLayer.addEventListener('pointercancel', end);

    const hold = (btn, on) => {
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.usingTouch = true; capture(btn, e.pointerId); btn.classList.add('down'); on(true); });
      const up = () => { btn.classList.remove('down'); on(false); };
      btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    };
    hold(boostBtn, (v) => { this.touchBoost = v; });
    hold(jumpBtn, (v) => { if (v) this.jumpQueued = true; });
    // stop long-press menus / scrolling on mobile
    addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(name) { return KEYS[name].some((k) => this.keys.has(k)); }

  update(dt) {
    const tx = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const ty = (this.down('up') ? 1 : 0) - (this.down('down') ? 1 : 0);
    const k = Math.min(1, RAMP * dt);
    this.kx += (tx - this.kx) * k; this.ky += (ty - this.ky) * k;

    // touch stick with deadzone and a gentle response curve for fine control
    const shape = (v) => {
      const a = Math.abs(v);
      if (a < DEADZONE) return 0;
      const n = (a - DEADZONE) / (1 - DEADZONE);
      return Math.sign(v) * (0.35 * n + 0.65 * n * n);
    };
    const sx = shape(this.stick.x), sy = shape(this.stick.y);

    const o = this.out;
    o.x = clamp(this.kx + sx, -1, 1);
    o.y = clamp(this.ky + sy, -1, 1) * (this.invertY ? -1 : 1);
    o.boost = this.down('boost') || this.touchBoost;
    o.jump = this.jumpQueued;
    this.jumpQueued = false;
    return o;
  }
}
