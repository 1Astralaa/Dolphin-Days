// Sound manager: music (real, royalty-free tracks streamed from assets/music), ocean ambience and
// synthesised effects. Browsers only allow audio after the player clicks / taps / presses a key,
// so everything starts on the first such gesture.
//
//   menu music  -> loops on the title screen
//   game music  -> shuffled playlist while playing (quieter in the pause menu)
//   underwater  -> music and water sounds are muffled while the camera is below the surface
import * as S from './synth.js';

// Each song is cut into pieces (CHUNK seconds of new music + ~1 s of overlap) so it can be played
// through Web Audio without unpacking a whole song into memory. Web Audio, unlike an <audio>
// element, doesn't take over the phone's audio, so music from other apps (Spotify...) keeps playing.
const CHUNK = 20;
const MUSIC = {
  menu: [{ dir: 'menu-island-meet-and-greet', chunks: 11 }],
  game: [{ dir: 'game-moonlight-beach', chunks: 17 }, { dir: 'game-tiki-bar-mixer', chunks: 11 }, { dir: 'game-rainbows', chunks: 11 }],
};
export const MUSIC_CREDITS = [
  ['Island Meet and Greet', 'title screen'],
  ['Moonlight Beach', 'in game'],
  ['Tiki Bar Mixer', 'in game'],
  ['Rainbows', 'in game'],
];

const level = (v) => Math.pow(Math.max(0, Math.min(10, v)) / 10, 2); // 0..10 setting -> gain

// Where does piece b start inside piece a? Nominally CHUNK seconds in, but MP3 decoders add a few
// ms of delay that differs between pieces and browsers, so match the overlapping audio exactly.
export function alignOffset(a, b) {
  const sr = a.sampleRate, A = a.getChannelData(0), B = b.getChannelData(0);
  const guess = Math.round(CHUNK * sr), R = Math.round(0.06 * sr), W = 4096, q0 = Math.round(0.1 * sr);
  if (guess + q0 + R + W >= A.length || q0 + W >= B.length) return guess;
  const score = (lag, step) => {
    let ab = 0, aa = 1e-9;
    for (let k = 0; k < W; k += step) { const x = A[guess + q0 + lag + k], y = B[q0 + k]; ab += x * y; aa += x * x; }
    return ab / Math.sqrt(aa);
  };
  let best = 0, bestS = -Infinity;
  for (let lag = -R; lag <= R; lag += 4) { const sc = score(lag, 4); if (sc > bestS) { bestS = sc; best = lag; } }
  const coarse = best; bestS = -Infinity;
  for (let lag = coarse - 4; lag <= coarse + 4; lag++) { const sc = score(lag, 1); if (sc > bestS) { bestS = sc; best = lag; } }
  return guess + best;
}

// one music player: streams a playlist piece by piece (loads the next piece a few seconds early),
// with a fader for switching between menu and game music
class Deck {
  constructor(sound, tracks) {
    this.ctx = sound.ctx;
    this.tracks = tracks;
    this.ti = Math.floor(Math.random() * tracks.length); this.ci = 0;   // next piece to load
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(sound.musicIn);
    this.on = false; this.loading = false; this.retryAt = 0;
    this.cur = null;          // the piece playing now: { src, g, buf, start, ti, ci, url }
    this.live = new Set();    // every source still scheduled or playing
    this.gen = 0;             // bumps when stopped, so late downloads are ignored
    this.stopTimer = 0;
  }
  url(ti, ci) { return `assets/music/${this.tracks[ti].dir}/${String(ci).padStart(2, '0')}.mp3`; }
  get playing() { return !!this.cur && this.cur.start <= this.ctx.currentTime; }

  fade(to, seconds) {
    clearTimeout(this.stopTimer);
    const g = this.gain.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + seconds);
    if (to > 0) { this.on = true; this.tick(); } else if (this.on) {
      this.on = false;
      this.stopTimer = setTimeout(() => { if (!this.on) this.stopAll(); }, seconds * 1000 + 100);
    }
  }
  stopAll() {
    this.gen++;
    for (const src of this.live) { try { src.stop(); } catch { /* already stopped */ } }
    this.live.clear();
    this.cur = null; this.loading = false;
  }

  // called every frame: fetch the next piece when the current one has < 6 s left
  tick() {
    if (!this.on || this.loading || performance.now() < this.retryAt) return;
    if (this.cur && this.cur.start + CHUNK - this.ctx.currentTime > 6) return;
    this.loadNext();
  }
  async loadNext() {
    this.loading = true;
    const gen = this.gen, ti = this.ti, ci = this.ci, url = this.url(ti, ci);
    let buf;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      buf = await this.ctx.decodeAudioData(await r.arrayBuffer());
    } catch {
      if (gen === this.gen) { this.loading = false; this.retryAt = performance.now() + 4000; } // offline? try again soon
      return;
    }
    if (gen !== this.gen) return;
    this.loading = false;
    if (!this.on) return;
    this.ci++;
    if (this.ci >= this.tracks[ti].chunks) { this.ci = 0; this.ti = (ti + 1) % this.tracks.length; }
    this.schedule(buf, ti, ci, url);
  }
  schedule(buf, ti, ci, url) {
    const ctx = this.ctx, now = ctx.currentTime, prev = this.cur;
    let start, xfAt, xf;
    if (prev && prev.ti === ti && prev.ci === ci - 1) {
      // the next piece of the same song: line it up exactly, then a tiny crossfade
      start = prev.start + alignOffset(prev.buf, buf) / buf.sampleRate;
      xfAt = start + 0.3; xf = 0.05;
    } else if (prev) {
      // a new song (or the song starting over): crossfade from the end of the last piece
      start = prev.start + prev.buf.duration - 0.6; xfAt = start; xf = 0.5;
    } else { start = now + 0.05; xfAt = start; xf = 0.01; }
    // arrived late (slow connection)? start part-way in, so the song stays in time
    let offset = 0;
    if (start < now + 0.03) { offset = now + 0.03 - start; start = now + 0.03; xfAt = Math.max(xfAt, start); }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = prev ? 0 : 1;
    if (prev) {
      g.gain.setValueAtTime(0, xfAt); g.gain.linearRampToValueAtTime(1, xfAt + xf);
      prev.g.gain.setValueAtTime(1, xfAt); prev.g.gain.linearRampToValueAtTime(0, xfAt + xf);
      try { prev.src.stop(xfAt + xf + 0.05); } catch { /* ignore */ }
    }
    src.connect(g).connect(this.gain);
    src.start(start, offset);
    this.live.add(src);
    src.onended = () => this.live.delete(src);
    this.cur = { src, g, buf, start: start - offset, ti, ci, url };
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
    // iPhone / iPad (Safari): mark the game's sound as "ambient" so it mixes with music from other
    // apps instead of stopping it
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* unsupported */ }
    const unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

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
    this.applyMusic(0.3); // music at 0 is switched off completely (nothing downloads or plays)
  }

  applyMusic(seconds = 1.5) {
    if (!this.ctx) return;
    const game = this.music === 'game', on = this.settings.musicVol > 0;
    this.menuDeck.fade(on && !game ? 1 : 0, seconds);
    this.gameDeck.fade(on && game ? (this.paused ? 0.45 : 1) : 0, seconds);
  }

  // ---------- called by the game ----------
  setMusic(which) { this.music = which; this.paused = false; this.applyMusic(); }
  setPaused(p) { this.paused = p; this.applyMusic(0.4); }

  ui(kind) { if (this.ctx) S.ui(this.ctx, this.uiOut, this.ctx.currentTime + 0.005, kind); }
  sparkle(streak) { if (this.ctx) S.sparkle(this.ctx, this.uiOut, this.ctx.currentTime + 0.005, streak); }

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
    this.menuDeck.tick(); this.gameDeck.tick();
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
