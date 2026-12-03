// Title screen + pause menu (one panel, two modes). Holds the control-scheme picker and options.
// Works with mouse, touch and controller (D-pad / stick to move, A to choose, B / Start to go back).
import { saveSettings } from '../core/settings.js';

const HELP = {
  kbm: [
    ['Mouse', 'steer'],
    ['W A S D / arrows', 'steer too'],
    ['Left click / Shift', 'boost'],
    ['Right click / Space', 'jump'],
    ['Esc', 'menu'],
  ],
  gamepad: [
    ['Left stick / D-pad', 'steer'],
    ['A', 'jump'],
    ['RT / RB / X', 'boost'],
    ['Start', 'menu'],
  ],
  touch: [
    ['Left thumb', 'drag anywhere on the left to steer'],
    ['Boost', 'hold to speed up'],
    ['Jump', 'tap near the surface'],
    ['☰', 'menu'],
  ],
};

export class Menu {
  constructor(root, { input, settings, onPlay, onResume, onRestart }) {
    this.root = root;
    this.input = input;
    this.settings = settings;
    this.cb = { onPlay, onResume, onRestart };
    this.mode = 'title';
    this.q = (s) => root.querySelector(s);
    this.schemeBtns = [...root.querySelectorAll('[data-scheme]')];
    this.help = this.q('#schemeHelp');
    this.padStatus = this.q('#padStatus');
    this.invertBtn = this.q('#invertBtn');
    this.sensVal = this.q('#sensVal');
    this.lastPadName = null;

    for (const b of this.schemeBtns) b.addEventListener('click', () => this.chooseScheme(b.dataset.scheme));
    this.q('#playBtn').addEventListener('click', () => this.cb.onPlay());
    this.q('#resumeBtn').addEventListener('click', () => this.cb.onResume());
    this.q('#restartBtn').addEventListener('click', () => this.cb.onRestart());
    this.invertBtn.addEventListener('click', () => { settings.invertY = !settings.invertY; this.save(); this.render(); });
    this.q('#sensDown').addEventListener('click', () => this.changeSens(-0.25));
    this.q('#sensUp').addEventListener('click', () => this.changeSens(0.25));
    this.render();
  }

  get visible() { return !this.root.classList.contains('hidden'); }

  show(mode) {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.root.classList.remove('hidden');
    this.render();
    if (this.input.gamepad.connected) this.focus(this.primaryButton());
  }
  hide() { this.root.classList.add('hidden'); this.clearFocus(); }

  primaryButton() { return this.q(this.mode === 'title' ? '#playBtn' : '#resumeBtn'); }

  chooseScheme(s) {
    this.settings.scheme = s;
    this.input.setScheme(s);
    this.save();
    this.render();
  }

  changeSens(d) {
    this.settings.mouseSens = Math.round(Math.min(3, Math.max(0.25, this.settings.mouseSens + d)) * 100) / 100;
    this.save(); this.render();
  }

  save() { saveSettings(this.settings); }

  render() {
    const s = this.settings;
    for (const b of this.schemeBtns) {
      const on = b.dataset.scheme === s.scheme;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on);
    }
    this.help.innerHTML = HELP[s.scheme].map(([k, v]) => `<div><b>${k}</b> ${v}</div>`).join('');
    this.invertBtn.textContent = s.invertY ? 'On' : 'Off';
    this.invertBtn.classList.toggle('on', s.invertY);
    this.sensVal.textContent = `${s.mouseSens.toFixed(2).replace(/0$/, '')}x`;
    this.renderPadStatus();
  }

  renderPadStatus() {
    const name = this.input.gamepad.connected ? this.input.gamepad.name : '';
    if (name === this.lastPadName) return;
    this.lastPadName = name;
    this.padStatus.textContent = name ? `Connected: ${name}` : 'No controller found. Connect one and press any button on it.';
    this.padStatus.classList.toggle('ok', !!name);
  }

  // ---------- controller navigation ----------
  focusables() {
    return [...this.root.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.disabled);
  }
  focus(el) {
    this.clearFocus();
    if (!el) return;
    el.classList.add('pad-focus');
    el.focus({ preventScroll: false });
  }
  clearFocus() { for (const b of this.root.querySelectorAll('.pad-focus')) b.classList.remove('pad-focus'); }

  // Called every frame while visible.
  update() {
    this.renderPadStatus();
    const events = this.input.gamepad.menuEvents();
    if (!events.length) return;
    // using a controller in the menu selects the Controller scheme
    if (this.settings.scheme !== 'gamepad') {
      this.chooseScheme('gamepad');
      this.focus(this.primaryButton());
      return;
    }
    const list = this.focusables();
    let cur = list.indexOf(this.root.querySelector('.pad-focus'));
    for (const ev of events) {
      if (ev === 'start') { this.mode === 'title' ? this.cb.onPlay() : this.cb.onResume(); return; }
      if (ev === 'back' && this.mode === 'pause') { this.cb.onResume(); return; }
      if (ev === 'select') {
        if (cur < 0) { this.focus(this.primaryButton()); continue; }
        list[cur].click();
        // the clicked button may have re-rendered; keep focus on it
        this.focus(list[cur]);
        continue;
      }
      if (cur < 0) { this.focus(this.primaryButton()); cur = list.indexOf(this.primaryButton()); continue; }
      const step = ev === 'up' || ev === 'left' ? -1 : 1;
      cur = (cur + step + list.length) % list.length;
      this.focus(list[cur]);
    }
  }
}
