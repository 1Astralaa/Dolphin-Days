// Sound manager: music (real, royalty-free tracks streamed from assets/music), ocean ambience and
// synthesised effects. Browsers only allow audio after the player clicks / taps / presses a key,
// so everything starts on the first such gesture.
//
//   menu music  -> loops on the title screen
//   game music  -> shuffled playlist while playing (quieter in the pause menu)
//   underwater  -> music and water sounds are muffled while the camera is below the surface
import * as S from './synth.js';

const MUSIC = {
  menu: ['assets/music/menu-island-meet-and-greet.mp3'],
  game: ['assets/music/game-moonlight-beach.mp3', 'assets/music/game-tiki-bar-mixer.mp3', 'assets/music/game-rainbows.mp3'],
};
// credits for the music (Creative Commons: By Attribution 4.0), shown in the menu
export const MUSIC_CREDITS = [
  ['Island Meet and Greet', 'title screen'],
  ['Moonlight Beach', 'in game'],
  ['Tiki Bar Mixer', 'in game'],
  ['Rainbows', 'in game'],
];

const level = (v) => Math.pow(Math.max(0, Math.min(10, v)) / 10, 2); // 0..10 setting -> gain

// one music player: an <audio> element (streams, so nothing big is decoded up front) with a fader
class Deck {
  constructor(sound, list) {
    this.ctx = sound.ctx;
    this.list = list;
    this.i = Math.floor(Math.random() * list.length);
    this.el = new Audio();
    this.el.preload = 'none';
    this.el.loop = list.length === 1;
    this.el.addEventListener('ended', () => this.next());
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;
    this.ctx.createMediaElementSource(this.el).connect(this.gain).connect(sound.musicIn);
    this.on = false;
    this.stopTimer = 0;
  }
  next() { this.i = (this.i + 1) % this.list.length; this.el.src = this.list[this.i]; this.play(); }
  play() {
    if (!this.el.src) this.el.src = this.list[this.i];
    this.el.play().catch(() => {});
  }
  fade(to, seconds) {
    clearTimeout(this.stopTimer);
    const g = this.gain.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + seconds);
    if (to > 0) { this.on = true; this.play(); } else {
      this.on = false;
      this.stopTimer = setTimeout(() => { if (!this.on) this.el.pause(); }, seconds * 1000 + 100);
    }
  }
}

export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.music = 'menu';      // which music should be playing
    this.paused = false;
    this.under = 0;            // 0 above water .. 1 underwater (smoothed)
    this.lastStroke = 0;
    this.callTimer = 6;
    this.bubbleTimer = 0;
    this.sloshFlip = false;
    const unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) { this.ctx.suspend(); for (const d of this.decks()) d.el.pause(); }
      else { this.ctx.resume(); for (const d of this.decks()) if (d.on) d.play(); }
    });
  }

  decks() { return this.menuDeck ? [this.menuDeck, this.gameDeck] : []; }

  // first user gesture: build the audio graph and start the music
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.N = S.makeNoise(ctx);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 4;
    comp.connect(ctx.destination);
    const master = ctx.createGain(); master.connect(comp);

    // music: decks -> musicIn -> muffle filter -> music volume
    this.musicVol = ctx.createGain(); this.musicVol.connect(master);
    this.musicFilter = ctx.createBiquadFilter(); this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 20000;
    this.musicFilter.connect(this.musicVol);
    this.musicIn = ctx.createGain(); this.musicIn.connect(this.musicFilter);

    // effects: "water" sounds are muffled underwater; the dolphin's voice and menu clicks aren't
    this.sfxVol = ctx.createGain(); this.sfxVol.connect(master);
    this.waterFilter = ctx.createBiquadFilter(); this.waterFilter.type = 'lowpass'; this.waterFilter.frequency.value = 20000;
    this.waterFilter.connect(this.sfxVol);
    this.water = ctx.createGain(); this.water.connect(this.waterFilter);
    this.voice = ctx.createGain(); this.voice.connect(this.sfxVol);
    this.uiOut = ctx.createGain(); this.uiOut.connect(this.sfxVol);

    this.buildAmbience();
    this.menuDeck = new Deck(this, MUSIC.menu);
    this.gameDeck = new Deck(this, MUSIC.game);
    this.applyVolume();
    this.applyMusic(0.3);
  }

  // looping ocean beds: waves above water, a deep hum below, and a rush that grows with speed
  buildAmbience() {
    const ctx = this.ctx, N = this.N;
    const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    const lfo = (rate, depth, target) => {
      const o = ctx.createOscillator(); o.frequency.value = rate;
      const g = ctx.createGain(); g.gain.value = depth;
      o.connect(g).connect(target); o.start();
    };
    // above: soft surf that swells and falls like waves
    this.aboveBed = ctx.createGain(); this.aboveBed.gain.value = 0; this.aboveBed.connect(this.sfxVol);
    const surf = ctx.createGain(); surf.gain.value = 0.22; surf.connect(this.aboveBed);
    lfo(0.11, 0.12, surf.gain);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    loop(N.brown).connect(lp).connect(surf);
    const hiss = ctx.createGain(); hiss.gain.value = 0.025; hiss.connect(this.aboveBed);
    lfo(0.07, 0.02, hiss.gain);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 0.4;
    loop(N.white).connect(bp).connect(hiss);
    // below: a deep, calm hum
    this.belowBed = ctx.createGain(); this.belowBed.gain.value = 0; this.belowBed.connect(this.sfxVol);
    const deep = ctx.createBiquadFilter(); deep.type = 'lowpass'; deep.frequency.value = 220;
    loop(N.brown).connect(deep).connect(this.belowBed);
    // speed: water rushing past
    this.rush = ctx.createGain(); this.rush.gain.value = 0; this.rush.connect(this.sfxVol);
    this.rushFilter = ctx.createBiquadFilter(); this.rushFilter.type = 'bandpass'; this.rushFilter.Q.value = 0.5; this.rushFilter.frequency.value = 600;
    loop(N.white).connect(this.rushFilter).connect(this.rush);
  }

  applyVolume() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicVol.gain.setTargetAtTime(level(this.settings.musicVol) * 0.8, now, 0.05);
    this.sfxVol.gain.setTargetAtTime(level(this.settings.sfxVol), now, 0.05);
  }

  applyMusic(seconds = 1.5) {
    if (!this.ctx) return;
    const game = this.music === 'game';
    this.menuDeck.fade(game ? 0 : 1, seconds);
    this.gameDeck.fade(game ? (this.paused ? 0.45 : 1) : 0, seconds);
  }

  // ---------- called by the game ----------
  setMusic(which) { this.music = which; this.paused = false; this.applyMusic(); }
  setPaused(p) { this.paused = p; this.applyMusic(0.4); }

  ui(kind) { if (this.ctx) S.ui(this.ctx, this.uiOut, this.ctx.currentTime + 0.005, kind); }

  onEvents(events, playing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.01, c = this.ctx, N = this.N;
    for (const e of events) {
      if (e.type === 'splash') {
        S.splash(c, this.water, N, t, e.power);
        for (let i = 0; i < 8; i++) S.bubble(c, this.water, t + 0.1 + Math.random() * 0.6, 1 + Math.random(), 0.04);
        // big jump or a spin: a happy chatter
        if (playing && (e.spins >= 1 || e.height > 3.5)) S.chatter(c, this.voice, t + 0.5);
      }
      if (e.type === 'breach') { S.splash(c, this.water, N, t, e.power * 0.45); S.whoosh(c, this.water, N, t + 0.05); }
      if (e.type === 'blow') S.blow(c, this.water, N, t);
      if (e.type === 'bump') S.slosh(c, this.water, N, t, 0.15);
      if (e.type === 'respawn') { S.thud(c, this.water, N, t); S.splash(c, this.water, N, t + 0.15, 0.35); }
    }
  }

  // every frame: ambience, tail strokes, bubbles and the odd dolphin call
  update(dt, d, cameraUnder, playing) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, now = c.currentTime, N = this.N;
    this.under += ((cameraUnder ? 1 : 0) - this.under) * Math.min(1, dt * 6);
    const u = this.under, quiet = this.paused ? 0.5 : 1;

    // underwater: muffle music and water sounds
    const cut = 20000 * Math.pow(900 / 20000, u);
    this.musicFilter.frequency.setTargetAtTime(cut, now, 0.05);
    this.waterFilter.frequency.setTargetAtTime(20000 * Math.pow(1400 / 20000, u), now, 0.05);
    this.aboveBed.gain.setTargetAtTime((1 - u) * 0.9 * quiet, now, 0.1);
    this.belowBed.gain.setTargetAtTime(u * 0.5 * quiet, now, 0.1);

    const speed = Math.abs(d.speed), inAir = d.mode === 'air';
    const sp = Math.min(1, Math.max(0, (speed - 3) / 14));
    this.rush.gain.setTargetAtTime(this.paused ? 0 : sp * sp * (inAir ? 0.05 : 0.16), now, 0.15);
    this.rushFilter.frequency.setTargetAtTime(d.depth > 0.6 ? 380 + sp * 300 : 700 + sp * 700, now, 0.2);
    if (this.paused) return;

    // a swoosh on every tail stroke (twice per beat), plus sloshing when swimming along the surface
    const stroke = Math.floor(d.anim.phase / Math.PI);
    if (stroke !== this.lastStroke) {
      this.lastStroke = stroke;
      const strength = Math.min(1, Math.max(0, (d.anim.amp - 0.03) / 0.14));
      if (!inAir && strength > 0.05) {
        S.stroke(c, this.water, N, now, strength * (playing ? 1 : 0.5), d.depth > 0.6);
        this.sloshFlip = !this.sloshFlip;
        if (d.atSurface && speed > 2 && this.sloshFlip) S.slosh(c, this.water, N, now + 0.05, 0.05 + 0.08 * sp);
      }
    }

    // bubbles while underwater (lots when boosting)
    if (!inAir && d.depth > 0.6) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) {
        S.bubble(c, this.water, now, 0.8 + Math.random() * 1.4, 0.03 + 0.03 * Math.random());
        this.bubbleTimer = d.boosting ? 0.05 + Math.random() * 0.1 : 0.4 + Math.random() * 1.6;
      }
    }

    // now and then the dolphin calls out (clearer underwater)
    if (playing) {
      this.callTimer -= dt;
      if (this.callTimer <= 0) {
        const out = c.createGain(); out.gain.value = d.depth > 0.6 ? 1 : 0.55; out.connect(this.voice);
        S.call(c, out, N, now);
        this.callTimer = 10 + Math.random() * 14;
      }
    }
  }
}
