// Story mode: a short story in four chapters on Coral Atoll, the story's own little map. A young
// dolphin with no name meets the locals, gets a name, learns tricks from Rio, plays tag with Zip,
// brings some lost turtle hatchlings home while Gnash the grumpy shark gives chase, and in the end
// helps Gnash too.
//
// Each chapter is a list of steps:
//   say     a character talks (the game holds the dolphin still; the player taps to continue)
//   name    the player picks the dolphin's name
//   go      swim to a spot (a beam of light and an arrow show where)
//   ride    ride a current (the arrow shows where to join it, then where to get off)
//   hoops   leap through hoops hanging over the water
//   rings   swim through rings, following a friend who leads the way
//   copy    copy a friend's tricks: watch, then do the same
//   tag     catch a friend who swims away from you, a few times
//   clams   open clams until you've found enough pearls (not every clam has one)
//   collect pick up a few glowing things, in any order (net knots, to free Gnash)
//   rescue  find the hatchlings (they follow you once you reach them)
//   escort  lead the hatchlings somewhere while Gnash chases you (if he bumps into you, one
//           hatchling gets scared and swims off: go and get it back)
// Swimming around there are also currents to ride and sparkle trails to collect (storyFeatures.js).
// Pure logic, no rendering, so it can be tested in Node.
import { clamp, damp, dampAngle, wrapAngle } from '../core/utils.js';
import { groundH } from '../world/heights.js';
import { ATOLL, atollH } from '../world/storyMap.js';
import { setupAtoll, flowAt, Sparkles, Shark, CURRENTS } from './storyFeatures.js';

const KEY = 'dolphin-days-story-v1';
export const DEFAULT_NAME = 'Kai';
export const NAME_IDEAS = ['Kai', 'Coral', 'Finn', 'Nami', 'Pip'];
export const MAX_NAME = 12;

// who's who (colours match the challenge rivals)
export const CAST = {
  shelly: { name: 'Shelly', icon: '🐢', colour: '#7bd389', kind: 'turtle', scale: 1.5, about: 'a wise old sea turtle' },
  rio: { name: 'Rio', icon: '🐬', colour: '#bba5e6', kind: 'dolphin', about: 'a show-off spinner dolphin' },
  zip: { name: 'Zip', icon: '🐟', colour: '#5fb7ff', kind: 'sailfish', about: 'the fastest fish in the sea, and a bit of a worrier' },
  gnash: { name: 'Gnash', icon: '🦈', colour: '#9fb3c2', kind: 'shark', scale: 1.6, about: 'a grumpy shark from the Blue' },
  baby: { name: 'Hatchling', icon: '🐢', colour: '#a8e6a1', kind: 'turtle', scale: 0.45 },
  you: { name: '', icon: '🐬', colour: '#7ff6ea' },
  story: { name: '', icon: '📖', colour: '#ffd36e' },
};
// 'baby2' -> 'baby'
export const castId = (id) => id.replace(/\d+$/, '');

const P = (x, y, z) => ({ x, y, z });
const A = ATOLL;
// places in the story (all checked to be open water in tests/story.test.mjs)
const AT = {
  start: { ...P(-4, -4, 84), yaw: Math.PI },
  shelly: P(8, -3, 56),
  loopIn: P(-58, -3.2, 40),              // where to join the Lagoon Loop current
  rio: P(86, -4, -12),
  caveExit: P(6, -4, 14),
  zip: P(A.garden.x, -3.5, A.garden.z),
  gardenEdge: P(32, -4, -2),
  westIn: P(-66, -3.2, -14),             // where the West Pass current leaves the lagoon... (it flows in)
  blue: P(-146, -7, -10),
  home: P(2, -3.5, 60),
  eastIn: P(74, -3.5, 32),               // where the East Pass current starts
  wreck: P(140, -14, 46),
};
// hoops over the water west of the Home Reef: each faces along `dir` (the way you jump through)
const HOOPS = [P(-14, 1.8, 46), P(-32, 1.8, 40), P(-50, 1.8, 34)].map((h) => ({ ...h, dir: Math.atan2(-18, -6) }));
// Rio's Cave race: in at the east end, out of the west end
const CAVE_AXIS = [Math.cos(0.5), Math.sin(0.5)];
const caveAt = (u, y = -5.6) => P(A.cave.x + CAVE_AXIS[0] * u, y, A.cave.z + CAVE_AXIS[1] * u);
const CAVE_RINGS = [P(60, -4, 10), caveAt(13), caveAt(0), caveAt(-13), AT.caveExit];
// clams around the Coral Garden (pearl: has a pearl inside)
const CLAMS = [[0.3, 10, 1], [1.4, 15, 0], [2.4, 9, 1], [3.3, 17, 0], [4.3, 12, 0], [5.3, 15, 1]].map(([a, d, pearl]) => {
  const x = A.garden.x + Math.cos(a) * d, z = A.garden.z + Math.sin(a) * d;
  return { x, y: atollH(x, z) + 0.9, z, pearl: !!pearl };
});
const HATCHLINGS = [P(-140, -6, -18), P(-152, -9, 4), P(-162, -5, -8)];
const KNOTS = [P(137, -13, 43), P(143.5, -15, 47), P(140, -11.5, 50)];

// `{name}` in any text is replaced by the dolphin's name.
export const CHAPTERS = [
  {
    id: 'name', title: 'A Name of Your Own', blurb: 'Wake up in the lagoon and meet Shelly.', start: AT.start,
    cast: { shelly: AT.shelly },
    steps: [
      { type: 'say', who: 'story', lines: ['A young dolphin wakes up in a warm, sparkly lagoon. Everything here is new.', 'Someone is waving a flipper nearby...'] },
      { type: 'go', to: AT.shelly, r: 9, text: 'Follow the sparkles to the sea turtle', who: 'shelly' },
      { type: 'say', who: 'shelly', lines: ['Well, hello there, little one! I\'m Shelly. Welcome to Coral Atoll.', 'I don\'t think I know your name... Do you have one?', 'No? Every dolphin needs a name. What shall we call you?'] },
      { type: 'name' },
      { type: 'say', who: 'shelly', lines: ['{name}! What a splendid name.', 'Now then, {name}, every dolphin should know how to leap.', 'See those hoops over the water? Swim up fast and jump through them!'] },
      { type: 'hoops', hoops: HOOPS, r: 2.4, text: 'Jump through the hoops', jumpHint: true },
      { type: 'say', who: 'shelly', lines: ['Wonderful! You\'re a natural.', 'My friend Rio lives by Rio\'s Rock, across the lagoon. He knows every trick there is.', 'The quickest way is the Lagoon Loop: the glowing current. Jump in and let it carry you!'] },
      { type: 'ride', current: 'loop', enter: AT.loopIn, to: AT.rio, r: 12, text: 'Ride the glowing current to Rio', who: 'rio' },
    ],
  },
  {
    id: 'rio', title: 'Rio', blurb: 'Copy the best spinner around, then race him through his cave.', start: { ...AT.rio, x: AT.rio.x - 8, yaw: 1.6 },
    cast: { rio: AT.rio, shelly: AT.shelly },
    steps: [
      { type: 'say', who: 'rio', lines: ['Whoa, a new face! Shelly sent you? Then you must be {name}.', 'I\'m Rio, best spinner in the whole atoll. Think you can copy me?', 'Watch closely, then do what I do!'] },
      {
        type: 'copy', who: 'rio', rounds: [
          { move: 'leap', show: 'Watch Rio...', text: 'Your turn: jump out of the water', jumpHint: true },
          { move: 'spin', spins: 1, show: 'Watch Rio...', text: 'Your turn: jump and spin', spinHint: true },
          { move: 'spin', spins: 2, show: 'Watch Rio... two spins!', text: 'Your turn: jump and spin twice (dive deep first)', spinHint: true },
        ],
      },
      { type: 'say', who: 'rio', lines: ['No way! You copied all of them!', 'OK, one more: a race through my cave. Follow me through the rings!'] },
      { type: 'rings', rings: CAVE_RINGS, r: 2.6, lead: 'rio', text: 'Race Rio through the cave' },
      { type: 'say', who: 'story', lines: ['As you shoot out of the cave, a big grey shadow glides across the lagoon...'], moveCast: { gnash: P(-150, -9, -8) } },
      { type: 'say', who: 'rio', lines: ['Yikes! That was Gnash. He\'s the grumpiest shark in the whole sea.', 'He lives out in the Blue, past the West Pass. Best keep away from him!', 'Hey, Zip is in the Coral Garden. Go and say hi. Zip loves a game of tag!'], moveCast: { rio: P(40, -4, 26) } },
    ],
  },
  {
    id: 'zip', title: 'Zip', blurb: 'Tag! You\'re it. Then help find pearls in the Coral Garden.', start: { ...AT.caveExit, yaw: 1.9 },
    cast: { zip: AT.zip, rio: P(40, -4, 26), gnash: P(-150, -9, -8) },
    steps: [
      { type: 'go', to: AT.zip, r: 11, text: 'Find Zip in the Coral Garden', who: 'zip' },
      { type: 'say', who: 'zip', lines: ['Oh! Hi! Sorry, you made me jump. I\'m Zip! You must be {name}. Rio told everyone about you.', 'Do you want to play tag? You\'re it! Catch me if you can!'] },
      { type: 'tag', who: 'zip', count: 3, around: AT.zip, zone: 24, r: 2.8, text: 'Tag Zip!' },
      { type: 'say', who: 'zip', lines: ['Hee hee! You\'re SO fast!', 'Ooh, Shelly and her hatchlings are coming to hunt for pearls. Help us open the clams!'], moveCast: { shelly: AT.gardenEdge, baby1: P(30, -4, -4), baby2: P(34, -4, 0), baby3: P(28, -4.5, 1) } },
      { type: 'clams', items: CLAMS, need: 3, r: 2.6, text: 'Open the clams to find pearls' },
      { type: 'say', who: 'shelly', lines: ['Three pearls! Aren\'t they lovely, my little ones?'] },
      { type: 'say', who: 'story', lines: ['Suddenly, a huge grey shape bursts out of the deep...', 'GNASH!'], moveCast: { gnash: P(36, -5, -10) }, place: { gnash: P(-6, -6, -24) } },
      { type: 'say', who: 'gnash', lines: ['GRRR! What\'s all this noise in MY sea?!'], moveCast: { baby1: P(-150, -8, -10), baby2: P(-150, -9, 0), baby3: P(-155, -7, -6), gnash: P(-150, -9, -8) } },
      { type: 'say', who: 'shelly', lines: ['Oh no! My hatchlings! They got such a fright they swam out of the West Pass, towards the Blue!', 'That\'s right where Gnash lives. {name}, please, bring them home!'] },
    ],
  },
  {
    id: 'home', title: 'Home Again', blurb: 'Bring the hatchlings home, and find out what Gnash is really like.', start: { ...AT.zip, x: AT.zip.x - 10, yaw: -1.4 },
    cast: { shelly: AT.gardenEdge, zip: P(36, -4, -2), rio: P(40, -4, 26), gnash: P(-162, -10, 6) },
    steps: [
      { type: 'go', to: AT.blue, r: 22, text: 'Swim out of the West Pass to the Blue' },
      { type: 'rescue', items: HATCHLINGS, r: 4, text: 'Find the hatchlings by the drop-off' },
      { type: 'say', who: 'baby', lines: ['Peep! Peep peep!', '(They seem to want you to lead the way home.)'] },
      { type: 'escort', to: AT.home, r: 12, text: 'Lead the hatchlings home to the Home Reef', moveCast: { shelly: P(0, -3.5, 64), zip: P(-6, -3.5, 60), rio: P(8, -3.5, 66) } },
      { type: 'say', who: 'shelly', lines: ['My babies! You\'re safe! Oh, {name}, thank you.'] },
      { type: 'say', who: 'story', lines: ['Then, far away, someone calls out... "Heeelp!"', 'It\'s coming from the Old Wreck, outside the East Pass.'], place: { gnash: AT.wreck }, caught: true },
      { type: 'ride', current: 'east', enter: AT.eastIn, to: { ...AT.wreck, y: -8 }, r: 16, text: 'Ride the East Pass current out to the Old Wreck' },
      { type: 'say', who: 'gnash', lines: ['Grr... oh. It\'s you. Go on then, laugh. I\'m stuck in this silly old net.'] },
      { type: 'collect', kind: 'knot', items: KNOTS, r: 2.6, text: 'Bite through the knots to free Gnash' },
      { type: 'say', who: 'gnash', lines: ['You... you set me free? Even after I chased you?', 'I\'m sorry I was so grumpy. Nobody ever wants to play with a shark, you see.'], free: true, moveCast: { shelly: P(128, -8, 40), zip: P(132, -7, 52), rio: P(126, -6, 46) } },
      { type: 'say', who: 'zip', lines: ['I\'ll play with you! Tag! You\'re it!'] },
      { type: 'say', who: 'rio', lines: ['Ha! Told you {name} was something special.'] },
      { type: 'say', who: 'shelly', lines: ['You came to us without a name, {name}. Now you have friends, and a home.', 'Even a grumpy old shark for a friend!', 'Welcome to the family.'] },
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

export class Npc {
  constructor(id, at) {
    this.id = id;
    this.pos = { x: at.x, y: at.y, z: at.z };
    this.home = { x: at.x, y: at.y, z: at.z };
    this.yaw = Math.random() * 6.28; this.pitch = 0; this.speed = 0;
    this.roll = null;      // set during a trick (spins)
    this.t = Math.random() * 10;
    this.visible = true;
  }
  // swim towards a point at up to `speed`, easing in as it arrives
  moveTo(p, speed, dt, turn = 3) {
    const dx = p.x - this.pos.x, dy = p.y - this.pos.y, dz = p.z - this.pos.z;
    const d = Math.hypot(dx, dy, dz);
    const want = d < 0.3 ? 0 : Math.min(speed, d * 1.6);
    this.speed = damp(this.speed, want, 3, dt);
    if (d > 0.3) {
      this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), turn, dt);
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

const SHOW_TIME = 3.2;       // how long Rio's demonstration takes
const TRICK_TIME = 1.5;      // ...of which this long in the air

// ---------- one chapter being played ----------
export class StoryRun {
  // save: the story save (name is read from it and written to it)
  constructor(index, save) {
    setupAtoll();
    this.index = index;
    this.def = CHAPTERS[index];
    this.save = save;
    this.start = this.def.start;
    this.npcs = {};
    for (const [id, at] of Object.entries(this.def.cast)) this.npcs[id] = new Npc(id, at);
    this.babies = [];         // hatchlings following you (chapter 4)
    this.trail = [];          // the player's recent path, for followers
    this.stepIndex = -1;
    this.dialog = null;       // { who, lines, i }
    this.prompt = null;       // 'name' while choosing a name
    this.items = [];          // pearls / hatchlings / clams / knots still to find: { x, y, z, got }
    this.sparkles = new Sparkles();
    this.shark = null;        // Gnash's chase brain, during the escort
    this.gnashState = 'roam'; // roam | caught | friend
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
    const text = fill(s.text || '', this.name);
    if (s.type === 'collect' || s.type === 'rescue') return `${text}  ${this.items.filter((i) => i.got).length} / ${this.items.length}`;
    if (s.type === 'rings') return `${text}  ${Math.min(this.ring + 1, s.rings.length)} / ${s.rings.length}`;
    if (s.type === 'hoops') return `${text}  ${Math.min(this.ring + 1, s.hoops.length)} / ${s.hoops.length}`;
    if (s.type === 'tag') return `${text}  ${this.tags} / ${s.count}`;
    if (s.type === 'clams') return `${text}  ${this.pearls} / ${s.need} pearls`;
    if (s.type === 'copy') { const r = s.rounds[this.round]; return r ? (this.phase === 'show' ? r.show : `${r.text}  ${this.round + 1} / ${s.rounds.length}`) : ''; }
    if (s.type === 'escort') {
      const lost = this.items.filter((i) => !i.got).length;
      if (lost) return `A hatchling got scared! Go and get it back`;
      if (this.shark && this.shark.state === 'chase') return 'Gnash is chasing you! Outswim him, or hide in the Kelp Grove';
    }
    if (s.type === 'ride' && !this.rode) return text.replace(/ to .*| out .*/, '');
    return text;
  }
  // the current step's hint for the controls, if any ('jump' or 'spin')
  get hint() {
    const s = this.step;
    if (!s || this.dialog || this.prompt) return null;
    if (s.type === 'copy') { const r = s.rounds[this.round]; return this.phase === 'you' && r ? (r.spinHint ? 'spin' : r.jumpHint ? 'jump' : null) : null; }
    return s.spinHint ? 'spin' : s.jumpHint ? 'jump' : null;
  }
  // where the arrow points (null = nowhere)
  get target() {
    const s = this.step;
    if (!s || this.dialog || this.prompt) return null;
    if (s.type === 'go') return s.to;
    if (s.type === 'ride') return this.rode ? this.rideTarget(s) : s.enter;
    if (s.type === 'rings') return s.rings[this.ring] || null;
    if (s.type === 'hoops') return s.hoops[this.ring] || null;
    if (s.type === 'tag') return this.npcs[s.who]?.pos || null;
    if (s.type === 'copy') return null;
    if (s.type === 'escort') return this.nearestItem || s.to;
    if (s.type === 'collect' || s.type === 'rescue' || s.type === 'clams') return this.nearestItem;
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
  get gnash() { return this.npcs.gnash; }

  // while riding a current, the arrow points a little way along it, until the place to get off
  rideTarget(s) {
    const c = CURRENTS.find((k) => k.id === s.current), p = this.lastPos;
    if (!c || !p) return s.to;
    const near = (q) => { let best = null, bd = Infinity; for (const pt of c.pts) { const d = Math.hypot(pt.x - q.x, pt.z - q.z); if (d < bd) { bd = d; best = pt; } } return [best, bd]; };
    const [here, d] = near(p);
    if (d > 10) return s.to;                         // left the current: straight there
    const exitS = (s.exitS ??= near(s.to)[0].s);
    const ahead = c.loop ? (exitS - here.s + c.length) % c.length : exitS - here.s;
    if (ahead < 12) return s.to;                     // nearly there: hop off
    const want = here.s + Math.min(ahead, 22);
    const sw = c.loop ? want % c.length : want;
    return c.pts.find((pt) => pt.s >= sw) || c.pts[c.pts.length - 1];
  }

  emit(e) { this.events.push(e); }
  // hand over (and forget) everything that happened since last time
  take() { const e = this.events; this.events = []; return e; }

  // how the water moves where the player is (currents; only if you swim along with them)
  flow(p, yaw) { return flowAt(p, yaw); }

  // go to the next step
  next() {
    this.stepIndex++;
    const s = this.step;
    this.dialog = null; this.prompt = null;
    if (!s) { this.state = 'done'; this.emit({ type: 'chapterDone', index: this.index }); return; }
    if (s.who && !['story', 'baby', 'you'].includes(s.who)) this.meet(s.who);
    if (s.place) for (const [id, at] of Object.entries(s.place)) {
      const n = (this.npcs[id] ||= new Npc(id, at));
      n.pos = { ...at }; n.home = { ...at };
    }
    if (s.moveCast) for (const [id, at] of Object.entries(s.moveCast)) {
      (this.npcs[id] ||= new Npc(id, { x: at.x + 30, y: at.y, z: at.z + 30 })).home = { ...at };
    }
    if (s.caught) this.gnashState = 'caught';
    if (s.free) { this.gnashState = 'friend'; this.meet('gnash'); this.emit({ type: 'freed' }); }
    if (s.type === 'say') {
      if (s.who === 'gnash') this.meet('gnash');
      this.dialog = { who: s.who, lines: s.lines.map((l) => fill(l, this.name)), i: 0 };
      this.emit({ type: 'say', who: s.who, text: this.dialog.lines[0] });
      return;
    }
    if (s.type === 'name') {
      this.prompt = 'name';
      this.emit({ type: 'namePrompt' });
      return;
    }
    this.items = [];
    this.fresh = true;   // a new goal: the game may fly the camera over to show where it is
    if (s.type === 'rings' || s.type === 'hoops') { this.ring = 0; }
    if (s.type === 'ride') this.rode = false;
    if (s.type === 'tag') { this.tags = 0; this.dash = 0; }
    if (s.type === 'copy') { this.round = 0; this.phase = 'show'; this.showT = 0; }
    if (s.type === 'clams') { this.pearls = 0; this.items = s.items.map((p) => ({ ...p, got: false })); }
    if (s.type === 'collect' || s.type === 'rescue') this.items = s.items.map((p) => ({ ...p, got: false }));
    if (s.type === 'escort') {
      const g = this.gnash;
      this.shark = new Shark({ x: AT.blue.x - 8, z: AT.blue.z });
      this.shark.events = [];
      this.shark.hideZones = [{ x: A.kelp.x, z: A.kelp.z, r: 22 }];
      if (g) { this.shark.pos = { ...g.pos }; this.shark.yaw = g.yaw; }
    }
    this.emit({ type: 'objective', text: this.objective, fresh: true });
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
    const active = s && !this.dialog && !this.prompt && this.state === 'running';

    // sparkles: collect them wherever you swim
    if (!this.dialog && !this.prompt) for (const sp of this.sparkles.update(dt, p, this.t)) this.emit({ type: 'sparkle', ...sp, total: this.sparkles.count });

    if (active) {
      const near = (q, r) => Math.hypot(p.x - q.x, p.z - q.z) < r && p.y < 1.5;
      if (s.type === 'go') {
        if (near(s.to, s.r)) this.next();
      } else if (s.type === 'ride') {
        if (!this.rode && flowAt(p).id === s.current) { this.rode = true; this.emit({ type: 'objective', text: this.objective }); this.emit({ type: 'ride' }); }
        if (near(s.to, s.r)) this.next();
      } else if (s.type === 'rings') {
        const g = s.rings[this.ring];
        if (g && Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) < s.r + 0.8) this.passRing(g, s.rings.length);
      } else if (s.type === 'hoops') {
        const g = s.hoops[this.ring];
        if (g && ctrl.mode === 'air' && Math.hypot(p.x - g.x, p.z - g.z) < s.r + 1.3 && Math.abs(p.y - g.y) < s.r + 1) this.passRing(g, s.hoops.length);
      } else if (s.type === 'copy') {
        this.updateCopy(dt, s, ctrlEvents);
      } else if (s.type === 'tag') {
        const z = this.npcs[s.who];
        if (z && this.dash <= 0 && Math.hypot(p.x - z.pos.x, p.y - z.pos.y, p.z - z.pos.z) < s.r) {
          this.tags++;
          this.emit({ type: 'tag', x: z.pos.x, y: z.pos.y, z: z.pos.z, count: this.tags, total: s.count });
          // off Zip shoots, to the far side of the garden
          const a = Math.atan2(z.pos.z - s.around.z, z.pos.x - s.around.x) + Math.PI * (0.6 + 0.4 * Math.random());
          this.dashTo = { x: s.around.x + Math.cos(a) * s.zone * 0.7, y: s.around.y, z: s.around.z + Math.sin(a) * s.zone * 0.7 };
          this.dash = 1.6;
          if (this.tags >= s.count) this.next(); else this.emit({ type: 'objective', text: this.objective });
        }
      } else if (s.type === 'clams') {
        for (const it of this.items) {
          if (it.got || Math.hypot(p.x - it.x, p.y - it.y, p.z - it.z) > s.r) continue;
          it.got = true;
          if (it.pearl) this.pearls++;
          this.emit({ type: 'clam', ...it, count: this.pearls, total: s.need });
          if (this.pearls >= s.need) { this.next(); break; }
          this.emit({ type: 'objective', text: this.objective });
        }
      } else if (s.type === 'collect' || s.type === 'rescue') {
        for (const it of this.items) {
          if (it.got || Math.hypot(p.x - it.x, p.y - it.y, p.z - it.z) > s.r) continue;
          it.got = true;
          if (s.type === 'rescue') this.babies.push(new Npc('baby', it));
          const kind = s.type === 'rescue' ? 'found' : s.kind || 'pearl';
          this.emit({ type: kind, ...it, count: this.items.filter((i) => i.got).length, total: this.items.length });
          if (this.items.every((i) => i.got)) { this.next(); break; }
          this.emit({ type: 'objective', text: this.objective });
        }
      } else if (s.type === 'escort') {
        this.updateEscort(dt, s, ctrl);
      }
    }
    this.moveCast(dt, p);
    return this.take();
  }

  passRing(g, total) {
    this.emit({ type: 'ring', ...g });
    this.ring++;
    if (this.ring >= total) this.next(); else this.emit({ type: 'objective', text: this.objective });
  }

  // copy: Rio shows a trick, then it's your turn
  updateCopy(dt, s, ctrlEvents) {
    const r = s.rounds[this.round];
    if (this.phase === 'show') {
      this.showT += dt;
      if (this.showT >= SHOW_TIME) { this.phase = 'you'; this.emit({ type: 'objective', text: this.objective }); }
      return;
    }
    for (const e of ctrlEvents) {
      if (e.type !== 'splash' || e.airTime < 0.45) continue;
      if (e.spins >= (r.spins || 0)) {
        this.emit({ type: 'copied', round: this.round + 1, total: s.rounds.length });
        this.round++;
        if (this.round >= s.rounds.length) { this.next(); return; }
        this.phase = 'show'; this.showT = 0;
        this.emit({ type: 'objective', text: this.objective });
      } else this.emit({ type: 'tryAgain', text: `Nearly! ${r.spins === 1 ? 'Spin' : `Spin ${r.spins} times`} in the air` });
      return;
    }
  }

  // escort: the hatchlings follow you home, Gnash gives chase
  updateEscort(dt, s, ctrl) {
    const p = ctrl.pos, sh = this.shark;
    const res = sh.update(dt, p);
    for (const e of sh.events.splice(0)) this.emit({ type: e === 'spotted' ? 'gnashSpotted' : 'gnashLost' });
    if (res === 'bump') {
      this.emit({ type: 'gnashBump', x: p.x, y: p.y, z: p.z });
      ctrl.speed = Math.min(ctrl.speed, 3);
      const b = this.babies.pop();
      if (b) {
        // the hatchling swims off in a fright: go and fetch it
        const a = sh.yaw + (Math.random() < 0.5 ? 1 : -1) * 1.2;
        let x = b.pos.x + Math.sin(a) * 14, z = b.pos.z + Math.cos(a) * 14;
        if (groundH(x, z) > -4) { x = b.pos.x; z = b.pos.z; }
        const y = clamp(-4, groundH(x, z) + 1.5, -2);
        this.items.push({ x, y, z, got: false, npc: b });
        b.home = { x, y, z };
      }
      this.emit({ type: 'objective', text: this.objective });
    }
    // pick up scared hatchlings
    for (const it of this.items) {
      if (it.got || Math.hypot(p.x - it.x, p.y - it.y, p.z - it.z) > 4) continue;
      it.got = true;
      this.babies.push(it.npc);
      this.emit({ type: 'found', ...it, count: this.babies.length, total: 3 });
      this.emit({ type: 'objective', text: this.objective });
    }
    this.items = this.items.filter((i) => !i.got);
    if (!this.items.length && Math.hypot(p.x - s.to.x, p.z - s.to.z) < s.r) { this.shark = null; this.gnash.home = { x: AT.blue.x - 10, y: -9, z: AT.blue.z }; this.next(); }
    else if (this.lastObjText !== this.objective) { this.lastObjText = this.objective; this.emit({ type: 'objective', text: this.objective }); }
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
      n.roll = null;
      if (n.id === 'gnash' && this.shark) {
        // chasing: Gnash's own brain moves him
        Object.assign(n.pos, this.shark.pos); n.yaw = this.shark.yaw; n.pitch = this.shark.pitch; n.speed = this.shark.speed;
        n.chasing = this.shark.state === 'chase';
        continue;
      }
      n.chasing = false;
      if (n.id === 'gnash' && this.gnashState === 'caught' && Math.hypot(n.pos.x - n.home.x, n.pos.z - n.home.z) < 6) {
        // stuck in the net: wriggle
        n.t += dt; n.speed = 2; n.yaw += Math.sin(n.t * 5) * dt * 1.5; n.pitch = Math.sin(n.t * 3.3) * 0.2;
        continue;
      }
      if (s && s.type === 'rings' && s.lead === n.id && !this.dialog) {
        // lead the way: swim to the ring after the player's next one, waiting if they fall behind
        const aim = s.rings[Math.min(this.ring + 1, s.rings.length - 1)];
        const gap = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
        n.moveTo(aim, gap > 24 ? 3 : 12, dt, 5);
        n.home = { ...s.rings[s.rings.length - 1], x: s.rings[s.rings.length - 1].x - 6 };
      } else if (s && s.type === 'copy' && s.who === n.id) {
        this.showTrick(dt, n, s, p);
      } else if (s && s.type === 'tag' && s.who === n.id) {
        this.flee(dt, n, s, p);
      } else if (Math.hypot(n.pos.x - n.home.x, n.pos.z - n.home.z) > 6) {
        n.moveTo(n.home, n.id === 'gnash' ? 14 : 11, dt);   // on the way somewhere
      } else n.idle(dt, p);
    }
    // hatchlings follow in a line behind the player (scared ones swim off to hide)
    const lost = new Set(this.items.map((i) => i.npc).filter(Boolean));
    for (const b of lost) b.moveTo(b.home, 9, dt);
    const sh = this.npcs.shelly;
    const homeSafe = this.def.id === 'home' && this.stepIndex >= 4 && sh;   // home at last: back to Shelly
    this.babies.forEach((b, i) => {
      if (homeSafe) {
        b.home = { x: sh.pos.x + (i - 1) * 2.5, y: sh.pos.y, z: sh.pos.z - 3 };
        if (Math.hypot(b.pos.x - b.home.x, b.pos.z - b.home.z) > 4) b.moveTo(b.home, 11, dt); else b.idle(dt, null);
        return;
      }
      const tp = this.trail[Math.min(this.trail.length - 1, 2 + i * 2)];
      if (!tp) return;
      const far = Math.hypot(tp.x - b.pos.x, tp.z - b.pos.z);
      b.moveTo(tp, far > 20 ? 30 : 20, dt);
    });
  }

  // Rio's trick: swim up, leap (spinning), splash down, swim back
  showTrick(dt, n, s, p) {
    const r = s.rounds[this.round];
    if (this.phase !== 'show' || !r) {
      if (Math.hypot(n.pos.x - n.home.x, n.pos.z - n.home.z) > 3) n.moveTo(n.home, 7, dt); else n.idle(dt, p);
      return;
    }
    const t = this.showT, up = SHOW_TIME - TRICK_TIME - 0.6;
    // jump across in front of the player
    const side = Math.atan2(p.x - n.home.x, p.z - n.home.z) + Math.PI / 2;
    if (t < up) {
      const start = { x: n.home.x - Math.sin(side) * 8, y: -2.5, z: n.home.z - Math.cos(side) * 8 };
      n.moveTo(start, 12, dt, 6);
      n.trickFrom = { ...n.pos };
      n.trickYaw = side;
    } else if (t < up + TRICK_TIME) {
      const u = (t - up) / TRICK_TIME, f = n.trickFrom, yaw = n.trickYaw;
      const dist = 16 * u;
      n.pos.x = f.x + Math.sin(yaw) * dist; n.pos.z = f.z + Math.cos(yaw) * dist;
      n.pos.y = f.y + (Math.sin(Math.PI * u) * 5.5) + 1.5 * u;
      n.yaw = yaw; n.pitch = Math.cos(Math.PI * u) * 0.8; n.speed = 10;
      n.roll = (r.spins || 0) * Math.PI * 2 * clamp(u * 1.25 - 0.1, 0, 1);
      if (u > 0.95 && !n.splashed) { n.splashed = true; this.emit({ type: 'npcSplash', x: n.pos.x, z: n.pos.z }); }
      if (u < 0.1) n.splashed = false;
    } else n.moveTo(n.home, 6, dt);
  }

  // tag: Zip swims away from you, staying in the garden
  flee(dt, n, s, p) {
    const c = s.around;
    if (this.dash > 0) { this.dash -= dt; n.moveTo(this.dashTo, 15, dt, 6); return; }
    const dx = n.pos.x - p.x, dz = n.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
    if (d > 16) { n.idle(dt, p); n.home = { ...n.pos }; return; }
    // away from you, bending round when the edge of the garden is in the way
    let ax = n.pos.x + dx / d * 10, az = n.pos.z + dz / d * 10;
    const ox = ax - c.x, oz = az - c.z, od = Math.hypot(ox, oz);
    if (od > s.zone) {
      const tx = -oz / od, tz = ox / od, sgn = Math.sign(tx * dx + tz * dz) || 1;
      ax = c.x + ox / od * s.zone + tx * sgn * 10; az = c.z + oz / od * s.zone + tz * sgn * 10;
    }
    const speed = d < 6 ? 10.5 : 8.5;   // you need to boost to catch up
    n.moveTo({ x: ax, y: c.y + Math.sin(this.t) * 1.2, z: az }, speed, dt, 4);
  }
}

export const STORY_SPOTS = { AT, HOOPS, CAVE_RINGS, CLAMS, HATCHLINGS, KNOTS };
export { wrapAngle, CURRENTS };
