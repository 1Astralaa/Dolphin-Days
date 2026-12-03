// Input manager: one active control scheme at a time (chosen on the title screen, changeable in
// the pause menu). Every scheme produces the same output, so gameplay code never cares which is used:
//   { x: -1..1 (right +), y: -1..1 (up +), boost: bool, jump: bool (this frame) }
// Mouse & keyboard additionally sets { aim: { yaw, pitch }, throttle } (see keyboardMouse.js).
import { KeyboardMouse } from './keyboardMouse.js';
import { GamepadInput } from './gamepad.js';
import { TouchInput } from './touch.js';

export class Input {
  constructor({ canvas, touchUi, settings }) {
    this.settings = settings;
    this.kbm = new KeyboardMouse(canvas, settings);
    this.gamepad = new GamepadInput();
    this.touch = new TouchInput(touchUi);
    this.devices = { kbm: this.kbm, gamepad: this.gamepad, touch: this.touch };
    this.out = { x: 0, y: 0, boost: false, jump: false, aim: null, throttle: undefined };
    this.scheme = null;
    this.setScheme(settings.scheme);
    // stop long-press menus on mobile and the right-click menu (right click = jump)
    addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get active() { return this.devices[this.scheme]; }

  setScheme(scheme) {
    if (!this.devices[scheme]) return;
    this.scheme = scheme;
    for (const [name, d] of Object.entries(this.devices)) d.setEnabled(name === scheme);
    document.body.dataset.scheme = scheme;
  }

  // Call every frame, also while a menu is open (controller menu navigation needs it).
  poll() { this.gamepad.poll(); }

  // dolphin: the controller (read-only), used by mouse aiming
  update(dt, dolphin) {
    const o = this.out;
    o.aim = null; o.throttle = undefined;
    this.active.read(dt, o, dolphin);
    if (this.settings.invertY && !o.aim) o.y = -o.y; // mouse aim applies invert itself
    return o;
  }

  // Re-point the mouse aim at the dolphin's heading (after a restart).
  resetAim() { this.kbm.aimReady = false; }

  rumble(strength) { if (this.scheme === 'gamepad') this.gamepad.rumble(Math.min(1, strength)); }
}
