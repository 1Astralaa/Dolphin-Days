// Synthesised sound effects (Web Audio). Every effect is built from oscillators and noise at play
// time, so there are no sound files to download. Each function schedules one sound at time `t`
// into the `out` node; `N` holds shared noise buffers (see makeNoise).

export function makeNoise(ctx) {
  const len = ctx.sampleRate * 3;
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const w = white.getChannelData(0), b = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const r = Math.random() * 2 - 1;
    w[i] = r;
    last = (last + 0.02 * r) / 1.02;
    b[i] = last * 3.5;
  }
  // a tiny click (decaying noise burst) for dolphin echolocation clicks
  const click = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.006), ctx.sampleRate);
  const c = click.getChannelData(0);
  for (let i = 0; i < c.length; i++) c[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.length * 0.18));
  return { white, brown, click };
}

const rand = (a, b) => a + Math.random() * (b - a);

// gain envelope: quick rise to `peak`, exponential fall over `decay` seconds
function env(ctx, out, t, attack, peak, decay) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}
function noise(ctx, buf, t, dur) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.start(t, Math.random() * (buf.duration - dur - 0.05), dur);
  return s;
}
function filter(ctx, type, freq, q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  return f;
}
function tone(ctx, type, t, dur) {
  const o = ctx.createOscillator();
  o.type = type;
  o.start(t); o.stop(t + dur + 0.05);
  return o;
}

// ---------------- water ----------------

// a single droplet "plink"
export function droplet(ctx, out, t, vol = 0.05) {
  const o = tone(ctx, 'sine', t, 0.06);
  const f = rand(900, 2600);
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * rand(1.6, 2.4), t + 0.04);
  o.connect(env(ctx, out, t, 0.003, vol, 0.05));
}

// a bubble: a short rising "bloop"
export function bubble(ctx, out, t, size = 1, vol = 0.05) {
  const o = tone(ctx, 'sine', t, 0.1);
  const f = rand(350, 900) / size;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.06);
  o.connect(env(ctx, out, t, 0.004, vol, 0.07));
}

// diving or crashing into the water. power 0..1
export function splash(ctx, out, N, t, power) {
  const p = Math.min(1, Math.max(0.1, power));
  // the rush of water: bright noise sweeping down
  const s = noise(ctx, N.white, t, 1.6);
  const bp = filter(ctx, 'bandpass', 2600 + p * 1600, 0.6);
  bp.frequency.setValueAtTime(2600 + p * 1600, t);
  bp.frequency.exponentialRampToValueAtTime(450, t + 0.5 + p * 0.6);
  s.connect(bp).connect(env(ctx, out, t, 0.008, 0.35 + 0.45 * p, 0.45 + 0.8 * p));
  // a low "plunge"
  const o = tone(ctx, 'sine', t, 0.35);
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.28);
  o.connect(env(ctx, out, t, 0.006, 0.3 * p, 0.3));
  // droplets raining back down
  const n = Math.round(5 + p * 12);
  for (let i = 0; i < n; i++) droplet(ctx, out, t + rand(0.12, 0.35 + p * 0.8), rand(0.02, 0.06) * (0.6 + p));
}

// small splash / slosh of the water at the surface
export function slosh(ctx, out, N, t, vol = 0.12) {
  const s = noise(ctx, N.white, t, 0.5);
  const bp = filter(ctx, 'bandpass', rand(900, 1500), 0.8);
  bp.frequency.exponentialRampToValueAtTime(rand(500, 700), t + 0.3);
  s.connect(bp).connect(env(ctx, out, t, 0.03, vol, 0.3));
  if (Math.random() < 0.6) droplet(ctx, out, t + rand(0.05, 0.2), vol * 0.25);
}

// one tail stroke: a soft swoosh of water. strength 0..1
export function stroke(ctx, out, N, t, strength, under) {
  const s = noise(ctx, N.white, t, 0.6);
  const f0 = under ? 260 : 520;
  const bp = filter(ctx, 'bandpass', f0, 0.9);
  bp.frequency.setValueAtTime(f0, t);
  bp.frequency.linearRampToValueAtTime(f0 * 1.7, t + 0.12);
  bp.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 0.4);
  s.connect(bp).connect(env(ctx, out, t, 0.08, 0.05 + 0.2 * strength, 0.3));
}

// the dolphin breathing out through its blowhole: "pffsh"
export function blow(ctx, out, N, t) {
  const s = noise(ctx, N.white, t, 0.8);
  const hp = filter(ctx, 'highpass', 900, 0.5);
  const bp = filter(ctx, 'bandpass', 2200, 0.4);
  bp.frequency.setValueAtTime(2600, t);
  bp.frequency.exponentialRampToValueAtTime(1300, t + 0.5);
  s.connect(hp).connect(bp).connect(env(ctx, out, t, 0.02, 0.42, 0.5));
  const p = noise(ctx, N.brown, t, 0.3);
  p.connect(filter(ctx, 'lowpass', 400)).connect(env(ctx, out, t, 0.01, 0.4, 0.15));
}

// leaving the water at speed: an airy whoosh
export function whoosh(ctx, out, N, t, vol = 0.3) {
  const s = noise(ctx, N.white, t, 0.7);
  const bp = filter(ctx, 'bandpass', 500, 0.7);
  bp.frequency.setValueAtTime(500, t);
  bp.frequency.exponentialRampToValueAtTime(1800, t + 0.35);
  s.connect(bp).connect(env(ctx, out, t, 0.12, vol, 0.35));
}

// bumping into the beach
export function thud(ctx, out, N, t) {
  const o = tone(ctx, 'sine', t, 0.3);
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(50, t + 0.2);
  o.connect(env(ctx, out, t, 0.004, 0.4, 0.22));
  const s = noise(ctx, N.brown, t, 0.25);
  s.connect(filter(ctx, 'lowpass', 600)).connect(env(ctx, out, t, 0.004, 0.35, 0.18));
}

// ---------------- dolphin voice ----------------
// Real dolphin whistles sit around 5-20 kHz; these are pitched lower so they're pleasant on any
// speaker, keeping the characteristic sweeping, warbling shapes.

const SHAPES = {
  rise: (x) => 1 + 0.75 * x * x,
  fall: (x) => 1.7 - 0.7 * x,
  arch: (x) => 1 + 0.6 * Math.sin(Math.PI * x),
  dip: (x) => 1.5 - 0.5 * Math.sin(Math.PI * x),
  warble: (x) => 1.1 + 0.4 * x + 0.12 * Math.sin(x * Math.PI * 2 * 4),
};

export function whistle(ctx, out, t, { shape = 'arch', base = 2400, dur = 0.6, vol = 0.09 } = {}) {
  const fn = SHAPES[shape] || SHAPES.arch;
  const curve = new Float32Array(64), curve2 = new Float32Array(64);
  for (let i = 0; i < 64; i++) { curve[i] = base * fn(i / 63); curve2[i] = curve[i] * 2; }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.03);
  g.gain.setValueAtTime(vol, t + dur - 0.08);
  g.gain.linearRampToValueAtTime(0, t + dur);
  g.connect(out);
  const o1 = tone(ctx, 'sine', t, dur), o2 = tone(ctx, 'sine', t, dur);
  o1.frequency.setValueCurveAtTime(curve, t, dur);
  o2.frequency.setValueCurveAtTime(curve2, t, dur);
  const h = ctx.createGain(); h.gain.value = 0.18;
  o1.connect(g); o2.connect(h).connect(g);
}

// echolocation: a rapid train of clicks that speeds up
export function clicks(ctx, out, N, t, n = 18, vol = 0.22) {
  let at = t, gap = rand(0.05, 0.08);
  const hp = filter(ctx, 'highpass', 2200, 0.7);
  hp.connect(out);
  for (let i = 0; i < n; i++) {
    const s = ctx.createBufferSource(); s.buffer = N.click;
    const g = ctx.createGain(); g.gain.value = vol * rand(0.7, 1);
    s.connect(g).connect(hp);
    s.start(at);
    at += gap; gap = Math.max(0.012, gap * rand(0.82, 0.9));
  }
}

// happy chatter: a quick run of short squeaks
export function chatter(ctx, out, t, vol = 0.08) {
  const n = 4 + Math.floor(Math.random() * 4);
  let base = rand(2000, 2600), at = t;
  for (let i = 0; i < n; i++) {
    const d = rand(0.06, 0.1);
    whistle(ctx, out, at, { shape: Math.random() < 0.5 ? 'arch' : 'rise', base, dur: d, vol });
    at += d + rand(0.015, 0.04);
    base *= rand(0.9, 1.15);
  }
}

// one random dolphin call
export function call(ctx, out, N, t) {
  const r = Math.random();
  if (r < 0.45) {
    whistle(ctx, out, t, { shape: ['rise', 'fall', 'arch', 'dip', 'warble'][Math.floor(Math.random() * 5)], base: rand(1900, 2900), dur: rand(0.45, 0.9) });
    if (Math.random() < 0.4) whistle(ctx, out, t + rand(0.7, 1.1), { shape: 'warble', base: rand(2000, 2800), dur: rand(0.4, 0.7) });
  } else if (r < 0.75) clicks(ctx, out, N, t, Math.floor(rand(12, 26)));
  else chatter(ctx, out, t);
}

// ---------------- menu ----------------
// soft marimba-like notes

function note(ctx, out, t, freq, vol = 0.12, decay = 0.25) {
  const o = tone(ctx, 'sine', t, decay + 0.05);
  o.frequency.value = freq;
  o.connect(env(ctx, out, t, 0.004, vol, decay));
  const o2 = tone(ctx, 'sine', t, 0.08);
  o2.frequency.value = freq * 4;
  o2.connect(env(ctx, out, t, 0.002, vol * 0.25, 0.05));
}

export function ui(ctx, out, t, kind) {
  switch (kind) {
    case 'move': note(ctx, out, t, 1046, 0.05, 0.08); break;
    case 'back': note(ctx, out, t, 659, 0.1); note(ctx, out, t + 0.07, 523, 0.1); break;
    case 'play': [523, 659, 784, 1046].forEach((f, i) => note(ctx, out, t + i * 0.07, f, 0.11, 0.3)); break;
    // challenges
    case 'tick': note(ctx, out, t, 880, 0.12, 0.18); break;                                   // 3, 2, 1...
    case 'go': note(ctx, out, t, 1318, 0.14, 0.5); note(ctx, out, t, 659, 0.1, 0.5); break;   // GO!
    case 'ring': note(ctx, out, t, 1046, 0.1, 0.2); note(ctx, out, t + 0.06, 1568, 0.1, 0.3); break;
    case 'finish': [784, 988, 1175, 1568].forEach((f, i) => note(ctx, out, t + i * 0.11, f, 0.12, i === 3 ? 0.8 : 0.3)); break;
    case 'lose': [659, 587, 523].forEach((f, i) => note(ctx, out, t + i * 0.16, f, 0.1, 0.35)); break;
    case 'shell': [1568, 2093, 2637].forEach((f, i) => note(ctx, out, t + i * 0.05, f, 0.08, 0.25)); break;
    case 'discover': [523, 659, 784, 1046, 1318].forEach((f, i) => note(ctx, out, t + i * 0.09, f, 0.1, i === 4 ? 0.9 : 0.3)); break;
    case 'achieve': [784, 1046, 1318, 1568, 2093].forEach((f, i) => note(ctx, out, t + i * 0.07, f, 0.1, i === 4 ? 1 : 0.25)); note(ctx, out, t + 0.35, 1046, 0.06, 1); break;
    case 'trick': note(ctx, out, t, 1175, 0.08, 0.15); note(ctx, out, t + 0.05, 1760, 0.07, 0.2); break;
    // story
    case 'uhoh': [392, 370, 311].forEach((f, i) => note(ctx, out, t + i * 0.14, f, 0.13, 0.4)); break;   // Gnash!
    case 'phew': [523, 784].forEach((f, i) => note(ctx, out, t + i * 0.12, f, 0.1, 0.3)); break;
    case 'pop': note(ctx, out, t, 330, 0.12, 0.12); note(ctx, out, t + 0.04, 660, 0.08, 0.15); break;      // a clam opening
    default: note(ctx, out, t, 784, 0.11, 0.18); break;
  }
}

// a sparkle: each one in a row rings a step higher up a major scale
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export function sparkle(ctx, out, t, streak) {
  const f = 880 * 2 ** (SCALE[Math.min(streak - 1, SCALE.length - 1)] / 12);
  note(ctx, out, t, f, 0.07, 0.35);
}
