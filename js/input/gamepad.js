// Controllers via the Gamepad API (Xbox, PlayStation, Switch Pro and most Bluetooth/USB pads use
// the "standard" button layout). Left stick / D-pad steer, A = jump, RT / RB / X = boost,
// Start = menu. Also provides edge-triggered menu navigation and rumble.
import { clamp } from '../core/utils.js';

const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const DEADZONE = 0.15;

export class GamepadInput {
  constructor() {
    this.enabled = false;
    this.index = null;
    this.prev = [];          // buttons pressed last poll (for edge detection)
    this.prevAxisDir = 0;    // stick used as menu up/down
    this.pad = null;
    this.edges = new Set();  // buttons newly pressed this poll
    addEventListener('gamepadconnected', (e) => { if (this.index === null) this.index = e.gamepad.index; });
    addEventListener('gamepaddisconnected', (e) => { if (this.index === e.gamepad.index) this.index = null; });
  }

  get connected() { return !!this.pad; }
  get name() {
    if (!this.pad) return '';
    return this.pad.id.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Controller';
  }

  // Call once per frame (always, also in menus).
  poll() {
    const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
    // follow whichever pad was used last
    for (const p of pads) {
      if (p && p.index !== this.index && p.buttons.some((b) => b.pressed)) this.index = p.index;
    }
    let pad = this.index !== null ? pads[this.index] : null;
    if (!pad) { pad = [...pads].find(Boolean) || null; this.index = pad ? pad.index : null; }
    this.pad = pad;
    this.edges.clear();
    if (!pad) { this.prev = []; return; }
    pad.buttons.forEach((b, i) => {
      const down = b.pressed || b.value > 0.5;
      if (down && !this.prev[i]) this.edges.add(i);
      this.prev[i] = down;
    });
    // left stick as menu up/down (edge when it crosses 0.6)
    const ay = pad.axes[1] || 0, ax = pad.axes[0] || 0;
    const dir = ay < -0.6 ? 'up' : ay > 0.6 ? 'down' : ax < -0.6 ? 'left' : ax > 0.6 ? 'right' : 0;
    this.stickEdge = dir && dir !== this.prevAxisDir ? dir : null;
    this.prevAxisDir = dir;
  }

  pressed(name) { return this.edges.has(B[name]); }

  // Menu navigation events for this frame: 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'start'
  menuEvents() {
    const ev = [];
    if (!this.pad) return ev;
    if (this.pressed('UP') || this.stickEdge === 'up') ev.push('up');
    if (this.pressed('DOWN') || this.stickEdge === 'down') ev.push('down');
    if (this.pressed('LEFT') || this.stickEdge === 'left') ev.push('left');
    if (this.pressed('RIGHT') || this.stickEdge === 'right') ev.push('right');
    if (this.pressed('A')) ev.push('select');
    if (this.pressed('B')) ev.push('back');
    if (this.pressed('START')) ev.push('start');
    return ev;
  }

  read(dt, out) {
    const p = this.pad;
    if (!p) { out.x = out.y = 0; out.boost = out.jump = false; return; }
    const btn = (i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.25);
    // radial deadzone + gentle curve for fine steering
    let x = p.axes[0] || 0, y = -(p.axes[1] || 0);
    const len = Math.hypot(x, y);
    if (len < DEADZONE) { x = y = 0; } else {
      const n = Math.min(1, (len - DEADZONE) / (1 - DEADZONE));
      const c = 0.35 * n + 0.65 * n * n;
      x = x / len * c; y = y / len * c;
    }
    x += (btn(B.RIGHT) ? 1 : 0) - (btn(B.LEFT) ? 1 : 0);
    y += (btn(B.UP) ? 1 : 0) - (btn(B.DOWN) ? 1 : 0);
    out.x = clamp(x, -1, 1); out.y = clamp(y, -1, 1);
    out.boost = btn(B.RT) || btn(B.RB) || btn(B.X);
    out.jump = this.pressed('A');
  }

  rumble(strength, ms = 180) {
    const a = this.pad && this.pad.vibrationActuator;
    if (!a || !a.playEffect) return;
    a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
  }

  setEnabled(on) { this.enabled = on; }
}
