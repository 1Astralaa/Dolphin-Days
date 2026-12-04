// Title screen + pause menu (one panel, two modes). Holds the control-scheme picker and options.
// Works with mouse, touch and controller (D-pad / stick to move, A to choose, B / Start to go back).
import { saveSettings } from '../core/settings.js';
import { CHANGELOG, GAME_VERSION } from '../changelog.js';
import { MUSIC_CREDITS } from '../audio/sound.js';
import { CHALLENGES, fmtTime, ordinal, medalName } from '../modes/challenges.js';
import { drawMap } from './map.js';
import { SETS, ACHIEVEMENTS } from '../modes/achievements.js';
import { CHAPTERS, DEFAULT_NAME } from '../modes/story.js';

const HELP = {
  kbm: [
    ['Mouse', 'look around; the dolphin swims where you look (click the game first)'],
    ['W / S', 'swim forward / backward'],
    ['A / D', 'swim sideways · spin in the air'],
    ['Shift / left click', 'boost'],
    ['Space / right click', 'jump'],
    ['M', 'map'],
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
  constructor(root, { input, settings, sound, progress, mapInfo, achievements, achContext, story, onPlay, onResume, onRestart, onMainMenu, onFreeSwim, onOpen, onChallenge, onStory, onStoryEndFree }) {
    this.mapInfo = mapInfo;
    this.ach = achievements; this.achContext = achContext; this.achSet = SETS[0].id;
    this.progress = progress;
    this.sound = sound;
    this.root = root;
    this.input = input;
    this.settings = settings;
    this.cb = { onPlay, onResume, onRestart, onMainMenu, onFreeSwim, onOpen, onChallenge, onStory, onStoryEndFree };
    this.story = story;
    this.mode = 'title';
    this.q = (s) => root.querySelector(s);
    this.schemeBtns = [...root.querySelectorAll('[data-scheme]')];
    this.help = this.q('#schemeHelp');
    this.padStatus = this.q('#padStatus');
    this.invertBtn = this.q('#invertBtn');
    this.guideBtn = this.q('#guideBtn');
    this.sensVal = this.q('#sensVal');
    this.lastPadName = null;

    for (const b of this.schemeBtns) b.addEventListener('click', () => this.chooseScheme(b.dataset.scheme));
    this.q('#playBtn').addEventListener('click', () => this.cb.onPlay());
    // modes and challenges
    this.q('#freeBtn').addEventListener('click', () => this.cb.onFreeSwim());
    // Open World: making the new ocean takes a moment, so say so first
    this.q('#openBtn').addEventListener('click', () => {
      const b = this.q('#openBtn'), span = b.querySelector('span'), was = span.textContent;
      if (b.disabled) return;
      b.disabled = true; span.textContent = 'Making a brand new ocean...';
      setTimeout(() => { try { this.cb.onOpen(); } finally { b.disabled = false; span.textContent = was; } }, 60);
    });
    this.q('#storyBtn').addEventListener('click', () => this.openStory());
    this.q('#storyBack').addEventListener('click', () => this.back());
    this.q('#endFreeBtn').addEventListener('click', () => this.cb.onStoryEndFree());
    this.q('#endMenuBtn').addEventListener('click', () => this.cb.onMainMenu());
    this.q('#chalBtn').addEventListener('click', () => this.openChallenges());
    this.q('#modesBack').addEventListener('click', () => this.back());
    this.q('#chalBack').addEventListener('click', () => this.back());
    this.q('#mapBtn').addEventListener('click', () => this.openMap());
    for (const id of ['#settingsBtn', '#pauseSettingsBtn']) this.q(id).addEventListener('click', () => this.openView('settings', '#settingsBack'));
    this.q('#settingsBack').addEventListener('click', () => this.back());
    this.q('#achBtn').addEventListener('click', () => this.openAchievements());
    this.q('#achBack').addEventListener('click', () => this.back());
    this.q('#mapBack').addEventListener('click', () => this.back());
    this.q('#retryBtn').addEventListener('click', () => this.cb.onChallenge(this.lastChallenge));
    this.q('#resListBtn').addEventListener('click', () => { this.cb.onMainMenu(); this.openChallenges(); });
    this.q('#resMenuBtn').addEventListener('click', () => this.cb.onMainMenu());
    this.q('#resumeBtn').addEventListener('click', () => this.cb.onResume());
    this.q('#restartBtn').addEventListener('click', () => this.cb.onRestart());
    this.q('#mainMenuBtn').addEventListener('click', () => this.cb.onMainMenu());
    this.invertBtn.addEventListener('click', () => { settings.invertY = !settings.invertY; this.save(); this.render(); });
    this.guideBtn.addEventListener('click', () => { settings.guide = !settings.guide; this.save(); this.render(); });
    this.q('#sensDown').addEventListener('click', () => this.changeSens(-0.25));
    this.q('#sensUp').addEventListener('click', () => this.changeSens(0.25));
    this.q('#newsBtn').addEventListener('click', () => this.openNews());
    this.q('#newsBack').addEventListener('click', () => this.back());
    this.q('#creditsBtn').addEventListener('click', () => this.openView('credits', '#creditsBack'));
    this.q('#creditsBack').addEventListener('click', () => this.back());
    for (const [id, key, d] of [['#musicDown', 'musicVol', -1], ['#musicUp', 'musicVol', 1], ['#sfxDown', 'sfxVol', -1], ['#sfxUp', 'sfxVol', 1]]) {
      this.q(id).addEventListener('click', () => this.changeVol(key, d));
    }
    // button sounds (Play / Back get their own)
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.sound?.ui(b.id === 'resumeBtn' || b.id === 'freeBtn' || b.id === 'retryBtn' || b.classList.contains('chal') ? 'play'
        : /Back$/.test(b.id) ? 'back' : 'click');
    });
    this.buildNews();
    this.buildCredits();
    this.render();
  }

  get visible() { return !this.root.classList.contains('hidden'); }

  show(mode, view = 'main') {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.root.dataset.view = view;
    this.root.classList.remove('hidden');
    this.render();
    if (this.input.gamepad.connected) this.focus(this.primaryButton());
  }
  hide() { this.root.classList.add('hidden'); this.clearFocus(); }

  primaryButton() {
    const v = this.root.dataset.view;
    if (v === 'news') return (this.newsSel == null && this.q('#newsList button')) || this.q('#newsBack');
    if (v === 'credits') return this.q('#creditsBack');
    if (v === 'modes') return this.q('#freeBtn');
    if (v === 'challenges') return this.q('#chalList button') || this.q('#chalBack');
    if (v === 'results') return this.q('#retryBtn');
    if (v === 'story') return [...this.root.querySelectorAll('#storyList button:not(:disabled)')].pop() || this.q('#storyBack');
    if (v === 'storyEnd') return this.q('#endFreeBtn');
    if (v === 'map') return this.q('#mapBack');
    if (v === 'settings') return this.q('#settingsBack');
    if (v === 'achievements') return this.q('#achTabs button.on') || this.q('#achBack');
    return this.q(this.mode === 'title' ? '#playBtn' : '#resumeBtn');
  }

  // ---------- "What's new" (changelog) ----------
  // The changelog: a list of updates to pick from; picking one shows what changed in it.
  buildNews() {
    const list = this.q('#newsList');
    list.textContent = '';
    list.scrollTop = 0;
    const date = (e) => new Date(`${e.date}T12:00:00Z`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    const e = CHANGELOG[this.newsSel];
    list.classList.toggle('detail', !!e);
    if (!e) {
      CHANGELOG.forEach((c, i) => {
        const b = document.createElement('button');
        b.className = 'news-item';
        b.dataset.i = i;
        const v = document.createElement('span'); v.className = 'ver'; v.textContent = `v${c.version}`;
        const t = document.createElement('span'); t.className = 't'; t.textContent = c.title;
        const d = document.createElement('span'); d.className = 'date'; d.textContent = date(c);
        b.append(v, t, d);
        if (i === 0) { const n = document.createElement('span'); n.className = 'latest'; n.textContent = 'Latest'; b.append(n); }
        b.addEventListener('click', () => this.openNewsEntry(i));
        list.append(b);
      });
      return;
    }
    const div = document.createElement('div'); div.className = 'entry';
    const h = document.createElement('h3');
    const v = document.createElement('span'); v.className = 'ver'; v.textContent = `v${e.version}`;
    h.append(v, e.title);
    const d = document.createElement('div'); d.className = 'date'; d.textContent = date(e);
    const ul = document.createElement('ul');
    for (const c of e.changes) { const li = document.createElement('li'); li.textContent = c; ul.append(li); }
    div.append(h, d, ul);
    list.append(div);
  }
  openNewsEntry(i) {
    this.newsSel = i;
    this.buildNews();
    if (this.input.gamepad.connected) this.focus(this.q('#newsBack'));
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
    if (this.input.gamepad.connected) this.focus(backSel ? this.q(backSel) : this.primaryButton());
  }

  // ---------- achievements ----------
  openAchievements() {
    this.buildAchievements();
    this.openView('achievements');
  }
  buildAchievements() {
    if (!this.ach) return;
    const ctx = this.achContext();
    const all = this.ach.count();
    this.q('#achTotal').textContent = `${all.got} / ${all.total}`;
    const tabs = this.q('#achTabs');
    tabs.textContent = '';
    for (const set of SETS) {
      const b = document.createElement('button');
      const c = this.ach.count(set.id);
      b.dataset.set = set.id;
      b.setAttribute('role', 'tab');
      b.className = set.id === this.achSet ? 'on' : '';
      b.innerHTML = `<span></span> <span class="count"></span>`;
      b.firstChild.textContent = `${set.icon} ${set.name}`;
      b.lastChild.textContent = `${c.got}/${c.total}`;
      b.addEventListener('click', () => { this.achSet = set.id; this.buildAchievements(); if (this.input.gamepad.connected) this.focus(this.q(`#achTabs [data-set="${set.id}"]`)); });
      tabs.append(b);
    }
    const list = this.q('#achList');
    list.textContent = '';
    const set = SETS.find((x) => x.id === this.achSet);
    // a note above the list (outside it, so every row in the list stays the same height)
    this.q('#achSoon')?.remove();
    if (set.soon) { const d = document.createElement('div'); d.id = 'achSoon'; d.className = 'ach-soon'; d.textContent = set.soon; list.before(d); }
    for (const a of ACHIEVEMENTS.filter((x) => x.set === this.achSet)) {
      const got = this.ach.isUnlocked(a.id);
      const d = document.createElement('div');
      d.className = `ach${got ? ' got' : ''}`;
      d.innerHTML = '<div class="ic"></div><div><b></b><small></small></div>';
      d.querySelector('.ic').textContent = a.icon;
      d.querySelector('b').textContent = a.name;
      d.querySelector('small').textContent = a.desc;
      d.title = a.desc;
      // every card has the same layout: name, description, then a progress line with its bar
      const v = got ? a.goal : set.soon ? 0 : this.ach.progress(a, ctx);
      const fmt = (n) => (a.unit === 'm' && a.goal >= 1000 ? `${(n / 1000).toFixed(1)} km` : `${Number.isInteger(n) ? n : n.toFixed(1)}${a.unit ? ` ${a.unit}` : ''}`);
      const p = document.createElement('small');
      p.textContent = got ? 'Unlocked' : set.soon ? 'Coming soon' : a.goal > 1 ? `${fmt(v)} / ${fmt(a.goal)}` : 'Not yet';
      const bar = document.createElement('div'); bar.className = 'bar';
      const fill = document.createElement('div'); fill.style.width = `${Math.round(v / a.goal * 100)}%`; bar.append(fill);
      const row = document.createElement('div'); row.className = 'prog'; row.append(p, bar);
      d.lastChild.append(row);
      list.append(d);
    }
  }

  // ---------- map ----------
  openMap() {
    this.openView('map');
    this.q('#mapInfo').textContent = drawMap(this.q('#mapCanvas'), this.mapInfo());
  }

  // ---------- modes / challenges ----------
  openModes() { this.openView('modes'); }
  openChallenges() {
    this.buildChallenges();
    this.root.dataset.mode = this.mode = 'title';
    this.openView('challenges');
    this.q('#chalList').scrollTop = 0;
  }
  medalDot(m) { return m >= 0 ? `<span class="medal-dot m${m}" title="${medalName(m)}"></span>` : ''; }
  bestText(c, p) {
    if (!p || p.best == null) return 'Not played';
    if (c.type === 'race') return `Best: ${ordinal(p.place)} · ${fmtTime(p.best)}`;
    if (c.type === 'rings') return `Best: ${fmtTime(p.best)}`;
    return `Best: ${p.best}${c.type === 'rush' ? ' rings' : ''}`;
  }
  buildChallenges() {
    const list = this.q('#chalList');
    list.textContent = '';
    for (const c of CHALLENGES) {
      const p = this.progress[c.id];
      const b = document.createElement('button');
      b.className = 'chal';
      b.innerHTML = `<span class="ic"></span><span><b></b><small></small></span><span class="best">${this.medalDot(p ? p.medal : -1)}<br><span class="bt"></span></span>`;
      b.querySelector('.ic').textContent = c.icon;
      b.querySelector('b').textContent = c.name;
      b.querySelector('small').textContent = c.desc;
      b.querySelector('.bt').textContent = this.bestText(c, p);
      b.addEventListener('click', () => this.cb.onChallenge(c.id));
      list.append(b);
    }
  }
  // ---------- story ----------
  openStory() {
    this.buildStory();
    this.root.dataset.mode = this.mode = 'title';
    this.openView('story');
  }
  buildStory() {
    const list = this.q('#storyList');
    list.textContent = '';
    const sv = this.story;
    CHAPTERS.forEach((c, i) => {
      const done = sv.done || i < sv.chapter, current = !sv.done && i === sv.chapter, locked = !done && !current;
      const b = document.createElement('button');
      b.className = `chal${locked ? ' locked' : ''}`;
      b.disabled = locked;
      b.innerHTML = '<span class="ic"></span><span><b></b><small></small></span><span class="best"></span>';
      b.querySelector('.ic').textContent = locked ? '🔒' : done ? '✓' : '▶';
      b.querySelector('b').textContent = `Chapter ${i + 1}: ${c.title}`;
      b.querySelector('small').textContent = locked ? `Finish chapter ${i} to unlock` : c.blurb;
      b.querySelector('.best').textContent = done ? 'Play again' : current ? (i === 0 ? 'Start' : 'Continue') : '';
      b.addEventListener('click', () => this.cb.onStory(i));
      list.append(b);
    });
  }
  storyProgress() {
    const sv = this.story;
    return sv.done ? 'Complete ✓' : sv.chapter > 0 ? `Chapter ${sv.chapter + 1} of ${CHAPTERS.length}` : '';
  }
  showStoryEnd() {
    this.q('#storyEndText').textContent = `${this.story.name || DEFAULT_NAME} found a name, three good friends and a home. Thanks for playing! The whole archipelago is still yours to explore in Free Swim.`;
    this.show('results', 'storyEnd');
  }
  medalCount() {
    const n = CHALLENGES.filter((c) => (this.progress[c.id]?.medal ?? -1) >= 0).length;
    return `${n} / ${CHALLENGES.length} medals`;
  }
  // The results screen after a challenge.
  showResults(def, r, isBest) {
    this.lastChallenge = def.id;
    const title = r.timeUp ? (def.type === 'rush' ? 'Out of time!' : "Time's up!")
      : def.type === 'race' ? (r.place === 1 ? 'You won!' : `${ordinal(r.place)} place`) : 'Finished!';
    this.q('#resTitle').textContent = `${def.name}: ${title}`;
    const m = this.q('#resMedal');
    m.className = `medal ${r.medal >= 0 ? `m${r.medal}` : 'none'}`;
    m.textContent = r.medal >= 0 ? medalName(r.medal) : 'No medal';
    const lines = [];
    if (def.type === 'race') lines.push(['Place', `${ordinal(r.place)} of ${r.of}`]);
    if (r.time != null) lines.push(['Time', fmtTime(r.time)]);
    if (def.type === 'tricks') lines.push(['Score', String(r.score)]);
    if (def.type === 'rush') lines.push(['Rings', String(r.score)]);
    if (def.medals) {
      const f = (v) => (def.type === 'rings' ? fmtTime(v) : v);
      lines.push(['Gold / Silver / Bronze', def.medals.map(f).join(' / ')]);
    } else lines.push(['Medals', def.rivals.length === 1 ? 'Win for gold' : '1st gold · 2nd silver · 3rd bronze']);
    const box = this.q('#resLines');
    box.textContent = '';
    for (const [k, v] of lines) {
      const d = document.createElement('div');
      const a = document.createElement('span'); a.textContent = k;
      const b = document.createElement('b'); b.textContent = v;
      d.append(a, b); box.append(d);
    }
    if (isBest) { const d = document.createElement('div'); d.className = 'pb'; d.textContent = 'New personal best!'; box.append(d); }
    this.show('results', 'results');
  }
  changeVol(key, d) {
    this.settings[key] = Math.min(10, Math.max(0, this.settings[key] + d));
    this.save(); this.render();
    this.sound?.applyVolume();
  }
  openNews() {
    this.root.dataset.view = 'news';
    this.newsSel = null; this.buildNews();
    if (this.settings.seenVersion !== GAME_VERSION) { this.settings.seenVersion = GAME_VERSION; this.save(); }
    this.render();
    if (this.input.gamepad.connected) this.focus(this.q('#newsList button') || this.q('#newsBack'));
  }
  // Go back one screen.
  back() {
    const from = this.root.dataset.view;
    if (from === 'news' && this.newsSel != null) {   // an update's details -> the list of updates
      const i = this.newsSel;
      this.newsSel = null; this.buildNews();
      const b = this.q(`#newsList [data-i="${i}"]`);
      b?.scrollIntoView({ block: 'nearest' });
      if (this.input.gamepad.connected) this.focus(b);
      return;
    }
    if (from === 'results') { this.cb.onMainMenu(); this.openChallenges(); return; }
    if (from === 'storyEnd') { this.cb.onMainMenu(); return; }
    this.root.dataset.view = from === 'challenges' || from === 'story' ? 'modes' : 'main';
    this.render();
    const to = { credits: '#creditsBtn', news: '#newsBtn', modes: '#playBtn', challenges: '#chalBtn', map: '#mapBtn', achievements: '#achBtn', story: '#storyBtn',
      settings: this.mode === 'pause' ? '#pauseSettingsBtn' : '#settingsBtn' }[from];
    if (this.input.gamepad.connected) this.focus(this.q(to) || this.primaryButton());
  }
  closeNews() { this.back(); }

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
    this.guideBtn.textContent = s.guide ? 'On' : 'Off';
    this.guideBtn.classList.toggle('on', s.guide);
    this.sensVal.textContent = `${s.mouseSens.toFixed(2).replace(/0$/, '')}x`;
    this.q('#newsBadge').classList.toggle('hidden', s.seenVersion === GAME_VERSION);
    this.q('#musicVal').textContent = s.musicVol;
    this.q('#sfxVal').textContent = s.sfxVol;
    this.q('#medalCount').textContent = this.medalCount();
    if (this.story) this.q('#storyProgress').textContent = this.storyProgress();
    if (this.ach) { const c = this.ach.count(); this.q('#achCount').textContent = `${c.got}/${c.total}`; }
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
      if (this.root.dataset.view !== 'main' && (ev === 'back' || ev === 'start')) { this.sound?.ui('back'); this.back(); return; }
      if (ev === 'start') { this.mode === 'title' ? this.cb.onPlay() : this.cb.onResume(); return; }
      if (ev === 'back' && this.mode === 'pause') { this.cb.onResume(); return; }
      if (ev === 'select') {
        if (cur < 0) { this.focus(this.primaryButton()); continue; }
        list[cur].click();
        // the clicked button may have re-rendered; keep focus on it (or, if it opened another
        // screen, the main button there)
        if (!this.visible) continue;
        this.focus(list[cur].offsetParent !== null ? list[cur] : this.primaryButton());
        continue;
      }
      if (cur < 0) { this.focus(this.primaryButton()); cur = list.indexOf(this.primaryButton()); continue; }
      if (((this.root.dataset.view === 'news' && this.newsSel != null) || this.root.dataset.view === 'credits') && (ev === 'up' || ev === 'down')) {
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
