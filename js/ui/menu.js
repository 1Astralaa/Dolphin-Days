// Title screen + pause menu (one panel, two modes). Holds the control-scheme picker and options.
// Works with mouse, touch and controller (D-pad / stick to move, A to choose, B / Start to go back).
import { saveSettings } from '../core/settings.js';
import { CHANGELOG, GAME_VERSION } from '../changelog.js';
import { MUSIC_CREDITS } from '../audio/sound.js';

const HELP = {
  kbm: [
    ['Mouse', 'steer like a stick (click the game first)'],
    ['W / S', 'swim forward / backward'],
    ['A / D', 'swim sideways · spin in the air'],
    ['Shift / left click', 'boost'],
    ['Space / right click', 'jump'],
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
  constructor(root, { input, settings, sound, onPlay, onResume, onRestart, onMainMenu }) {
    this.sound = sound;
    this.root = root;
    this.input = input;
    this.settings = settings;
    this.cb = { onPlay, onResume, onRestart, onMainMenu };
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
    this.q('#mainMenuBtn').addEventListener('click', () => this.cb.onMainMenu());
    this.invertBtn.addEventListener('click', () => { settings.invertY = !settings.invertY; this.save(); this.render(); });
    this.q('#sensDown').addEventListener('click', () => this.changeSens(-0.25));
    this.q('#sensUp').addEventListener('click', () => this.changeSens(0.25));
    this.q('#newsBtn').addEventListener('click', () => this.openNews());
    this.q('#newsBack').addEventListener('click', () => this.closeNews());
    this.q('#creditsBtn').addEventListener('click', () => this.openView('credits', '#creditsBack'));
    this.q('#creditsBack').addEventListener('click', () => this.closeNews());
    for (const [id, key, d] of [['#musicDown', 'musicVol', -1], ['#musicUp', 'musicVol', 1], ['#sfxDown', 'sfxVol', -1], ['#sfxUp', 'sfxVol', 1]]) {
      this.q(id).addEventListener('click', () => this.changeVol(key, d));
    }
    // button sounds (Play / Back get their own)
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.sound?.ui(b.id === 'playBtn' || b.id === 'resumeBtn' ? 'play' : b.id === 'newsBack' || b.id === 'creditsBack' ? 'back' : 'click');
    });
    this.buildNews();
    this.buildCredits();
    this.render();
  }

  get visible() { return !this.root.classList.contains('hidden'); }

  show(mode) {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.root.dataset.view = 'main';
    this.root.classList.remove('hidden');
    this.render();
    if (this.input.gamepad.connected) this.focus(this.primaryButton());
  }
  hide() { this.root.classList.add('hidden'); this.clearFocus(); }

  primaryButton() {
    if (this.root.dataset.view === 'news') return this.q('#newsBack');
    if (this.root.dataset.view === 'credits') return this.q('#creditsBack');
    return this.q(this.mode === 'title' ? '#playBtn' : '#resumeBtn');
  }

  // ---------- "What's new" (changelog) ----------
  buildNews() {
    const list = this.q('#newsList');
    list.textContent = '';
    for (const e of CHANGELOG) {
      const div = document.createElement('div'); div.className = 'entry';
      const h = document.createElement('h3');
      const v = document.createElement('span'); v.className = 'ver'; v.textContent = `v${e.version}`;
      h.append(v, e.title);
      const d = document.createElement('div'); d.className = 'date';
      d.textContent = new Date(`${e.date}T12:00:00Z`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
      const ul = document.createElement('ul');
      for (const c of e.changes) { const li = document.createElement('li'); li.textContent = c; ul.append(li); }
      div.append(h, d, ul);
      list.append(div);
    }
  }
  buildCredits() {
    const el = this.q('#creditsList');
    el.textContent = '';
    const add = (tag, text) => { const n = document.createElement(tag); n.textContent = text; el.append(n); return n; };
    add('h3', 'Music');
    for (const [title, where] of MUSIC_CREDITS) add('p', `"${title}" (${where})`).className = 'song';
    const p = add('p', 'Kevin MacLeod (');
    const a1 = document.createElement('a'); a1.href = 'https://incompetech.com'; a1.target = '_blank'; a1.rel = 'noopener'; a1.textContent = 'incompetech.com';
    p.append(a1, ')'); p.append(document.createElement('br'), 'Licensed under Creative Commons: By Attribution 4.0');
    p.append(document.createElement('br'));
    const a2 = document.createElement('a'); a2.href = 'https://creativecommons.org/licenses/by/4.0/'; a2.target = '_blank'; a2.rel = 'noopener'; a2.textContent = 'creativecommons.org/licenses/by/4.0';
    p.append(a2);
    add('h3', 'Sound effects');
    add('p', 'Made in code for Dolphin Days (no recordings).');
    add('h3', '3D engine');
    add('p', 'three.js (MIT licence)');
  }
  openView(view, backSel) {
    this.root.dataset.view = view;
    this.render();
    if (this.input.gamepad.connected) this.focus(this.q(backSel));
  }
  changeVol(key, d) {
    this.settings[key] = Math.min(10, Math.max(0, this.settings[key] + d));
    this.save(); this.render();
    this.sound?.applyVolume();
  }
  openNews() {
    this.root.dataset.view = 'news';
    this.q('#newsList').scrollTop = 0;
    if (this.settings.seenVersion !== GAME_VERSION) { this.settings.seenVersion = GAME_VERSION; this.save(); }
    this.render();
    if (this.input.gamepad.connected) this.focus(this.q('#newsBack'));
  }
  closeNews() {
    const from = this.root.dataset.view;
    this.root.dataset.view = 'main';
    this.render();
    if (this.input.gamepad.connected) this.focus(this.q(from === 'credits' ? '#creditsBtn' : '#newsBtn'));
  }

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
    this.q('#newsBadge').classList.toggle('hidden', s.seenVersion === GAME_VERSION);
    this.q('#musicVal').textContent = s.musicVol;
    this.q('#sfxVal').textContent = s.sfxVol;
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
      if (this.root.dataset.view !== 'main' && (ev === 'back' || ev === 'start')) { this.sound?.ui('back'); this.closeNews(); return; }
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
      if (this.root.dataset.view !== 'main' && (ev === 'up' || ev === 'down')) {
        this.q(this.root.dataset.view === 'news' ? '#newsList' : '#creditsList').scrollBy({ top: ev === 'up' ? -120 : 120, behavior: 'smooth' });
        continue;
      }
      const step = ev === 'up' || ev === 'left' ? -1 : 1;
      cur = (cur + step + list.length) % list.length;
      this.focus(list[cur]);
      this.sound?.ui('move');
    }
  }
}
