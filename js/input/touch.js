// Touch screen: a floating joystick that appears wherever the left thumb lands, plus Boost and Jump buttons.
import { clamp } from '../core/utils.js';

const STICK_RADIUS = 60; // px of thumb travel for full deflection
const DEADZONE = 0.1;
// pointer capture keeps a drag alive if the thumb slides off; it can throw on some browsers
const capture = (el, id) => { try { el.setPointerCapture(id); } catch { /* not critical */ } };

export class TouchInput {
  constructor(ui) {
    this.ui = ui; // { layer, stickBase, stickKnob, boostBtn, jumpBtn }
    this.enabled = false;
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.boost = false;
    this.jumpQueued = false;
    this.bind();
  }

  bind() {
    const { layer, stickBase, stickKnob, boostBtn, jumpBtn } = this.ui;
    const st = this.stick;
    const place = () => {
      stickBase.style.transform = `translate(${st.ox}px, ${st.oy}px)`;
      stickKnob.style.transform = `translate(${st.ox + st.x * STICK_RADIUS}px, ${st.oy - st.y * STICK_RADIUS}px)`;
    };
    layer.addEventListener('pointerdown', (e) => {
      if (!this.enabled || st.id !== null || e.target !== layer) return;
      if (e.clientX > innerWidth * 0.55) return;
      st.id = e.pointerId; st.ox = e.clientX; st.oy = e.clientY; st.x = st.y = 0;
      capture(layer, e.pointerId);
      stickBase.classList.add('on'); stickKnob.classList.add('on');
      place();
    });
    layer.addEventListener('pointermove', (e) => {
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
    const end = (e) => { if (e.pointerId === st.id) this.release(); };
    layer.addEventListener('pointerup', end);
    layer.addEventListener('pointercancel', end);

    const hold = (btn, on) => {
      btn.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault(); capture(btn, e.pointerId); btn.classList.add('down'); on(true);
      });
      const up = () => { btn.classList.remove('down'); on(false); };
      btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    };
    hold(boostBtn, (v) => { this.boost = v; });
    hold(jumpBtn, (v) => { if (v) this.jumpQueued = true; });
  }

  release() {
    const st = this.stick;
    st.id = null; st.x = st.y = 0;
    this.ui.stickBase.classList.remove('on'); this.ui.stickKnob.classList.remove('on');
  }

  setEnabled(on) {
    this.enabled = on;
    this.release(); this.boost = false; this.jumpQueued = false;
  }

  read(dt, out) {
    const shape = (v) => {
      const a = Math.abs(v);
      if (a < DEADZONE) return 0;
      const n = (a - DEADZONE) / (1 - DEADZONE);
      return Math.sign(v) * (0.35 * n + 0.65 * n * n);
    };
    out.x = clamp(shape(this.stick.x), -1, 1);
    out.y = clamp(shape(this.stick.y), -1, 1);
    // spinning in the air: use the sideways push directly (no curve, extra gain), so a thumb that
    // is also pushed up or down still gives a full-speed spin
    const sx = Math.abs(this.stick.x) < DEADZONE ? 0 : this.stick.x;
    out.spin = clamp(sx * 1.6, -1, 1);
    out.boost = this.boost;
    out.jump = this.jumpQueued;
    this.jumpQueued = false;
  }
}
