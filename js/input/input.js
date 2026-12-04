// Input manager: one active control scheme at a time (chosen on the title screen, changeable in
// the pause menu). Every scheme produces the same output, so gameplay code never cares which is used:
//   { x: -1..1 (right +), y: -1..1 (up +), boost: bool, jump: bool (this frame) }
// Mouse & keyboard additionally sets { throttle: -1..1 (W/S), strafe: -1..1 (A/D) } (see keyboardMouse.js).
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
    this.out = { x: 0, y: 0, boost: false, jump: false, throttle: undefined, strafe: 0, spin: undefined, aimYaw: undefined, aimPitch: undefined };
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

  update(dt) {
    const o = this.out;
    o.throttle = undefined; o.strafe = 0; o.spin = undefined; o.aimYaw = o.aimPitch = undefined;
    this.active.read(dt, o);
    if (this.settings.invertY) o.y = -o.y;   // (the mouse aim handles invert itself)
    return o;
  }

  // Mouse aim: look the way the dolphin faces (after a restart / respawn).
  resetMouse() { this.kbm.resetAim(); }
  // Mouse aim: call every frame with the dolphin, before update().
  follow(ctrl, dt) { if (this.scheme === 'kbm') this.kbm.follow(ctrl, dt); }
  // The camera follows the mouse aim directly (Mouse & Keyboard only).
  get aim() { return this.scheme === 'kbm' ? this.kbm.aim : null; }

  rumble(strength) { if (this.scheme === 'gamepad') this.gamepad.rumble(Math.min(1, strength)); }
}
