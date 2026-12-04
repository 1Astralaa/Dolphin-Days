// Story mode: a short story in four chapters. A young dolphin with no name meets the locals of the
// archipelago, gets a name, learns to leap and spin, helps a friend and brings some lost turtle
// hatchlings home.
//
// Each chapter is a list of steps:
//   say     a character talks (the game holds the dolphin still; the player taps to continue)
//   name    the player picks the dolphin's name
//   go      swim to a spot (a beam of light and an arrow show where)
//   rings   swim through rings, following a friend who leads the way
//   jump    jump out of the water (optionally with spins)
//   arch    jump through Arch Rock
//   collect pick up a few glowing pearls, in any order
//   rescue  find the hatchlings (they follow you once you reach them)
// Pure logic, no rendering, so it can be tested in Node.
import { clamp, damp, dampAngle, wrapAngle } from '../core/utils.js';
import { groundH, ARCH } from '../world/heights.js';

const KEY = 'dolphin-days-story-v1';
export const DEFAULT_NAME = 'Kai';
export const NAME_IDEAS = ['Kai', 'Coral', 'Finn', 'Nami', 'Pip'];
export const MAX_NAME = 12;

// who's who (colours match the challenge rivals)
export const CAST = {
  shelly: { name: 'Shelly', icon: '🐢', colour: '#7bd389', kind: 'turtle', scale: 1.5, about: 'a wise old sea turtle' },
  rio: { name: 'Rio', icon: '🐬', colour: '#bba5e6', kind: 'dolphin', about: 'a show-off spinner dolphin' },
  zip: { name: 'Zip', icon: '🐟', colour: '#5fb7ff', kind: 'sailfish', about: 'the fastest fish in the sea, and a bit of a worrier' },
  baby: { name: 'Hatchling', icon: '🐢', colour: '#a8e6a1', kind: 'turtle', scale: 0.45 },
  you: { name: '', icon: '🐬', colour: '#7ff6ea' },
  story: { name: '', icon: '📖', colour: '#ffd36e' },
};

const P = (x, y, z) => ({ x, y, z });
// places in the story (all checked to be open water in tests/story.test.mjs)
const AT = {
  start: { ...P(6, -4, 122), yaw: Math.PI },
  shelly: P(26, -5, 150),
  rio: P(-282, -4, -214),
  archGate: P(-400, -3, 28),
  zip: P(-236, -6, 212),
  hole: P(232, -6, 238),
  kelp: P(42, -8, -380),
  coveBay: P(330, -5, -98),
};
const RIO_RINGS = [P(-300, -4, -180), P(-328, -8, -132), P(-352, -5, -84), P(-372, -9, -36), P(-392, -4, 0)];
const PEARLS = [P(-268, -17, 252), P(-256, -14, 204), P(-226, -8, 238)];
const HATCHLINGS = [P(24, -11, -372), P(62, -13, -398), P(44, -9, -418)];

// `{name}` in any text is replaced by the dolphin's name.
export const CHAPTERS = [
  {
    id: 'name', title: 'A Name of Your Own', blurb: 'Wake up on the reef and meet Shelly.', start: AT.start,
    cast: { shelly: AT.shelly },
    steps: [
      { type: 'say', who: 'story', lines: ['A young dolphin wakes up on the reef by Palm Island. Everything here is new.', 'Someone is waving a flipper nearby...'] },
      { type: 'go', to: AT.shelly, r: 9, text: 'Swim over to the sea turtle', who: 'shelly' },
      { type: 'say', who: 'shelly', lines: ['Well, hello there, little one! I\'m Shelly. I\'ve swum these waters for eighty years.', 'I don\'t think I know your name... Do you have one?', 'No? Every dolphin needs a name. What shall we call you?'] },
      { type: 'name' },
      { type: 'say', who: 'shelly', lines: ['{name}! What a splendid name.', 'Now then, {name}, every dolphin should know how to leap. Swim up to the surface and jump!'] },
      { type: 'jump', text: 'Swim up to the surface and jump', who: 'shelly' },
      { type: 'say', who: 'shelly', lines: ['Wonderful! You\'re a natural.', 'My friend Rio lives by Lighthouse Rock. He knows every trick there is. Tell him Shelly sent you!'] },
    ],
  },
  {
    id: 'rio', title: 'Rio', blurb: 'Keep up with the best spinner around.', start: { ...AT.shelly, yaw: -2.4 },
    cast: { rio: AT.rio, shelly: AT.shelly },
    steps: [
      { type: 'go', to: AT.rio, r: 10, text: 'Find Rio at Lighthouse Rock', who: 'rio' },
      { type: 'say', who: 'rio', lines: ['Whoa, a new face! Shelly sent you? Then you must be {name}. She never stops talking about new arrivals.', 'I\'m Rio, best spinner in the whole archipelago. Think you can keep up with me?', 'Follow me through the rings!'] },
      { type: 'rings', rings: RIO_RINGS, r: 3.2, lead: 'rio', text: 'Follow Rio through the rings' },
      { type: 'go', to: AT.archGate, r: 10, text: 'Meet Rio at Arch Rock', who: 'rio' },
      { type: 'say', who: 'rio', lines: ['Not bad, {name}! Not bad at all.', 'Now for the real trick: jump right through the middle of Arch Rock!'] },
      { type: 'arch', text: 'Jump through Arch Rock', who: 'rio' },
      { type: 'say', who: 'rio', lines: ['YES! Now finish it in style: spin while you\'re in the air!'] },
      { type: 'jump', spins: 1, text: 'Jump and spin in the air', spinHint: true, who: 'rio' },
      { type: 'say', who: 'rio', lines: ['Ha! You spin like you were born to do it.', 'Hey, Zip has been acting all jumpy down by the Old Shipwreck. Something\'s up. Go and see?'] },
    ],
  },
  {
    id: 'zip', title: 'Zip', blurb: 'Something has the fastest fish in a flap.', start: { ...AT.archGate, yaw: 0.73 },
    cast: { zip: AT.zip, rio: AT.archGate, shelly: P(226, -6, 246) },
    steps: [
      { type: 'go', to: AT.zip, r: 10, text: 'Find Zip at the Old Shipwreck', who: 'zip' },
      { type: 'say', who: 'zip', lines: ['Oh! Oh no, oh no... Oh! Hi! Sorry. I\'m Zip. You must be {name}, Rio told everyone about you.', 'Last night\'s storm scattered my lucky pearls all around the wreck. Three of them!', 'Could you help me find them? Pleeease?'] },
      { type: 'collect', items: PEARLS, r: 2.6, text: 'Find Zip\'s pearls around the wreck' },
      { type: 'say', who: 'zip', lines: ['My pearls! All three! Thank you, {name}!', 'Hey... Shelly said she\'d be at the Blue Hole today. Race you there!'] },
      { type: 'go', to: AT.hole, r: 14, text: 'Race Zip to the Blue Hole', who: 'zip', race: true },
      { type: 'say', who: 'shelly', lines: ['Oh, {name}, Zip, thank goodness you\'re here!', 'My three hatchlings went exploring in the Kelp Forest, and now they can\'t find their way home.', 'I\'m far too slow to search all that kelp. Will you find them?'] },
    ],
  },
  {
    id: 'home', title: 'Home Again', blurb: 'Bring the lost hatchlings home.', start: { ...AT.hole, yaw: -2.84 },
    cast: { shelly: AT.hole, zip: P(240, -5, 230) },
    steps: [
      { type: 'go', to: AT.kelp, r: 22, text: 'Swim to the Kelp Forest' },
      { type: 'rescue', items: HATCHLINGS, r: 4, text: 'Find the lost hatchlings in the kelp' },
      { type: 'say', who: 'baby', lines: ['Peep! Peep peep!', '(They seem to want you to lead the way.)'] },
      { type: 'go', to: AT.coveBay, r: 12, text: 'Lead the hatchlings home to Turtle Cove', who: 'shelly', moveCast: { shelly: AT.coveBay, rio: P(338, -4, -94), zip: P(322, -4, -92) } },
      { type: 'say', who: 'shelly', lines: ['My babies! You\'re safe! Oh, {name}, thank you.'] },
      { type: 'say', who: 'rio', lines: ['Told you {name} was something special!'] },
      { type: 'say', who: 'zip', lines: ['Best. Day. EVER!'] },
      { type: 'say', who: 'shelly', lines: ['You came to us without a name, {name}. Now you have friends, and a home.', 'Welcome to the family.'] },
    ],
  },
];

export function chapterIndex(id) { return CHAPTERS.findIndex((c) => c.id === id); }
export const fill = (text, name) => text.replaceAll('{name}', name || DEFAULT_NAME);

// ---------- saving ----------
export function loadStory() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode etc. */ }
  return { name: typeof s.name === 'string' ? s.name : '', chapter: Math.min(CHAPTERS.length, s.chapter | 0), done: !!s.done, met: Array.isArray(s.met) ? s.met : [] };
}
export function saveStory(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ }
}
export function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_NAME);
}

// ---------- characters that swim around ----------
function waterY(x, y, z) { return clamp(y, groundH(x, z) + 1.2, -0.9); }

class Npc {
  constructor(id, at) {
    this.id = id;
    this.pos = { x: at.x, y: at.y, z: at.z };
    this.home = { x: at.x, y: at.y, z: at.z };
    this.yaw = Math.random() * 6.28; this.pitch = 0; this.speed = 0;
    this.t = Math.random() * 10;
    this.visible = true;
  }
  // swim towards a point at up to `speed`, easing in as it arrives
  moveTo(p, speed, dt) {
    const dx = p.x - this.pos.x, dy = p.y - this.pos.y, dz = p.z - this.pos.z;
    const d = Math.hypot(dx, dy, dz);
    const want = d < 0.3 ? 0 : Math.min(speed, d * 1.6);
    this.speed = damp(this.speed, want, 3, dt);
    if (d > 0.3) {
      this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 3, dt);
      this.pitch = damp(this.pitch, clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.6), 3, dt);
    }
    const step = Math.min(this.speed * dt, d);
    if (d > 1e-6) { this.pos.x += dx / d * step; this.pos.y += dy / d * step; this.pos.z += dz / d * step; }
    this.pos.y = waterY(this.pos.x, this.pos.y, this.pos.z);
    return d;
  }
  // idle: drift in a slow, small circle round its spot; face the player when they're close
  idle(dt, player) {
    this.t += dt;
    const h = this.home;
    const p = { x: h.x + Math.sin(this.t * 0.35) * 2.5, y: h.y + Math.sin(this.t * 0.8) * 0.3, z: h.z + Math.cos(this.t * 0.35) * 2.5 };
    this.moveTo(p, 1.5, dt);
    if (player && Math.hypot(player.x - this.pos.x, player.z - this.pos.z) < 16) {
      this.yaw = dampAngle(this.yaw, Math.atan2(player.x - this.pos.x, player.z - this.pos.z), 2.5, dt);
    }
  }
}

// ---------- one chapter being played ----------
export class StoryRun {
  // save: the story save (name is read from it and written to it)
  constructor(index, save) {
    this.index = index;
    this.def = CHAPTERS[index];
    this.save = save;
    this.start = this.def.start;
    this.npcs = {};
    for (const [id, at] of Object.entries(this.def.cast)) this.npcs[id] = new Npc(id, at);
    this.babies = [];         // hatchlings (chapter 4)
    this.trail = [];          // the player's recent path, for followers
    this.stepIndex = -1;
    this.dialog = null;       // { who, lines, i }
    this.prompt = null;       // 'name' while choosing a name
    this.items = [];          // pearls / hatchlings still to find: { x, y, z, got }
    this.state = 'running';   // 'running' | 'done'
    this.events = [];
    this.t = 0;
    this.next();
  }

  get name() { return this.save.name || DEFAULT_NAME; }
  get step() { return this.def.steps[this.stepIndex]; }
  get inputLocked() { return !!this.dialog || !!this.prompt; }
  get objective() {
    const s = this.step;
    if (!s || this.dialog || this.prompt) return '';
    if (s.type === 'collect' || s.type === 'rescue') return `${fill(s.text, this.name)}  ${this.items.filter((i) => i.got).length} / ${this.items.length}`;
    if (s.type === 'rings') return `${fill(s.text, this.name)}  ${Math.min(this.ring + 1, s.rings.length)} / ${s.rings.length}`;
    return fill(s.text || '', this.name);
  }
  // where the arrow points (null = nowhere)
  get target() {
    const s = this.step;
    if (!s || this.dialog || this.prompt) return null;
    if (s.type === 'go') return s.to;
    if (s.type === 'rings') return s.rings[this.ring] || null;
    if (s.type === 'arch') return { x: ARCH.x, y: 2, z: ARCH.z };
    if (s.type === 'collect' || s.type === 'rescue') return this.nearestItem;
    return null;
  }
  get nearestItem() {
    let best = null, bd = Infinity;
    const p = this.lastPos || this.start;
    for (const it of this.items) {
      if (it.got) continue;
      const d = Math.hypot(it.x - p.x, it.y - p.y, it.z - p.z);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  emit(e) { this.events.push(e); }
  // hand over (and forget) everything that happened since last time
  take() { const e = this.events; this.events = []; return e; }

  // go to the next step
  next() {
    this.stepIndex++;
    const s = this.step;
    this.dialog = null; this.prompt = null;
    if (!s) { this.state = 'done'; this.emit({ type: 'chapterDone', index: this.index }); return; }
    if (s.who && s.who !== 'story' && s.who !== 'baby' && s.who !== 'you') this.meet(s.who);
    if (s.type === 'say') {
      this.dialog = { who: s.who, lines: s.lines.map((l) => fill(l, this.name)), i: 0 };
      this.emit({ type: 'say', who: s.who, text: this.dialog.lines[0] });
    } else if (s.type === 'name') {
      this.prompt = 'name';
      this.emit({ type: 'namePrompt' });
    } else {
      if (s.type === 'rings') { this.ring = 0; this.leadAt = 0; }
      if (s.type === 'collect' || s.type === 'rescue') this.items = s.items.map((p) => ({ ...p, got: false }));
      if (s.moveCast) for (const [id, at] of Object.entries(s.moveCast)) (this.npcs[id] ||= new Npc(id, { x: at.x + 30, y: at.y, z: at.z + 30 })).home = { ...at };
      this.emit({ type: 'objective', text: this.objective });
    }
  }
  meet(id) {
    if (!CAST[id] || this.save.met.includes(id)) return;
    this.save.met.push(id);
    this.emit({ type: 'met', id });
  }

  // the player tapped to continue the conversation
  advance() {
    if (!this.dialog) return;
    const d = this.dialog;
    if (++d.i < d.lines.length) { this.emit({ type: 'say', who: d.who, text: d.lines[d.i] }); return; }
    this.next();
  }
  // the player chose a name
  setName(name) {
    if (this.prompt !== 'name') return;
    this.save.name = cleanName(name) || DEFAULT_NAME;
    this.emit({ type: 'named', name: this.save.name });
    this.next();
  }

  update(dt, ctrl, ctrlEvents = []) {
    this.t += dt;
    const p = ctrl.pos;
    this.lastPos = p;
    this.recordTrail(p);
    const s = this.step;

    if (s && !this.dialog && !this.prompt && this.state === 'running') {
      if (s.type === 'go') {
        if (Math.hypot(p.x - s.to.x, p.z - s.to.z) < s.r && p.y < 1.5) this.next();
      } else if (s.type === 'rings') {
        const g = s.rings[this.ring];
        if (g && Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) < s.r + 0.8) {
          this.emit({ type: 'ring', ...g });
          this.ring++;
          if (this.ring >= s.rings.length) this.next(); else this.emit({ type: 'objective', text: this.objective });
        }
      } else if (s.type === 'jump') {
        for (const e of ctrlEvents) if (e.type === 'splash' && e.airTime >= 0.45 && e.spins >= (s.spins || 0)) { this.next(); break; }
      } else if (s.type === 'arch') {
        if (ctrl.mode === 'air' && p.y > 1 && Math.hypot(p.x - ARCH.x, p.z - ARCH.z) < 7) { this.emit({ type: 'arch' }); this.next(); }
      } else if (s.type === 'collect' || s.type === 'rescue') {
        for (const it of this.items) {
          if (it.got || Math.hypot(p.x - it.x, p.y - it.y, p.z - it.z) > s.r) continue;
          it.got = true;
          if (s.type === 'rescue') this.babies.push(new Npc('baby', it));
          this.emit({ type: s.type === 'rescue' ? 'found' : 'pearl', ...it, count: this.items.filter((i) => i.got).length, total: this.items.length });
          if (this.items.every((i) => i.got)) { this.next(); break; }
          this.emit({ type: 'objective', text: this.objective });
        }
      }
    }
    this.moveCast(dt, p);
    return this.take();
  }

  // keep the player's path, one point every 1.2 m, for followers to trace
  recordTrail(p) {
    const last = this.trail[0];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > 1.2) {
      this.trail.unshift({ x: p.x, y: p.y, z: p.z });
      if (this.trail.length > 40) this.trail.pop();
    }
  }

  moveCast(dt, p) {
    const s = this.step;
    for (const n of Object.values(this.npcs)) {
      if (s && s.type === 'rings' && s.lead === n.id && !this.dialog) {
        // lead the way: swim to the ring after the player's next one, waiting if they fall behind
        const aim = s.rings[Math.min(this.ring + 1, s.rings.length - 1)];
        const gap = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
        n.moveTo(aim, gap > 28 ? 3 : 12.5, dt);
        n.home = { ...AT.archGate };
      } else if (s && s.race && s.who === n.id && !this.dialog) {
        // a friendly race: off it goes, but it waits for you a little way ahead
        const gap = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
        const d = n.moveTo(s.to, gap > 45 ? 4 : 14, dt);
        if (d < 4) n.home = { ...s.to, x: s.to.x + 6 };
      } else if (Math.hypot(n.pos.x - n.home.x, n.pos.z - n.home.z) > 6) {
        n.moveTo(n.home, 11, dt);   // on the way somewhere
      } else n.idle(dt, p);
    }
    // hatchlings follow in a line behind the player
    this.babies.forEach((b, i) => {
      const tp = this.trail[Math.min(this.trail.length - 1, 2 + i * 2)];
      if (!tp) return;
      const far = Math.hypot(tp.x - b.pos.x, tp.z - b.pos.z);
      b.moveTo(tp, far > 20 ? 30 : 16, dt);
    });
    // the dolphin's own home on the last chapter: the hatchlings swim to Shelly
    if (this.state === 'done') this.babies.forEach((b, i) => { b.home = { x: AT.coveBay.x + (i - 1) * 2.5, y: -4, z: AT.coveBay.z - 3 }; });
  }
}

export const STORY_SPOTS = { AT, RIO_RINGS, PEARLS, HATCHLINGS };
export { wrapAngle };
