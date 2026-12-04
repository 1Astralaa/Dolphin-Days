// Open World: one play of a freshly made ocean (see world/openMap.js). Swim anywhere: discover its
// places, collect its golden shells and sparkles, ride its currents, and help the animals with a
// "!" over their heads (find something they lost, race them, or take something to a friend).
// Shaped like a StoryRun (dialog, objective, target, step, npcs, events), so Story mode's view, the
// fly-to guide and the conversation box all work with it. Pure logic, so it can be tested in Node.
import { useMap } from '../world/heights.js';
import { Npc, DEFAULT_NAME } from './story.js';
import { Sparkles, flowAt, setFlow, smoothPath } from './storyFeatures.js';

export const PICKUP_R = 2.6;     // how close to a shell or a lost thing
const TALK_R = 7;                // how close to a friend to start talking
const RACER_SPEED = 12;          // m/s: a fair race (boost to win)

export class OpenRun {
  constructor(W, save = {}) {
    useMap('open');
    this.open = true;
    this.world = W;
    this.save = save;
    this.label = 'Open World';
    this.start = W.spawn;
    // currents (smoothed like the atoll's) and sparkle trails become the active ones
    this.currents = W.currents.map((c) => ({ id: c.id, name: c.name, ...smoothPath(c.points, false) }));
    setFlow(this.currents, W.sparkles);
    this.npcs = {};
    for (const f of W.friends) {
      const n = new Npc(f.id, f.at);
      n.look = f.look; n.name = f.name; n.colour = f.look.colour; n.friend = f;
      this.npcs[f.id] = n;
    }
    this.babies = [];
    this.found = new Set([W.start.id]);
    this.got = new Set();              // golden shells, by index
    this.questsDone = 0;
    this.quest = null;                 // { f, phase: 'find' | 'back' | 'race' | 'deliver', item?, racer? }
    this.sparkles = new Sparkles();
    this.items = [];
    this.dialog = null; this.prompt = null; this.after = null;
    this.state = 'running';
    this.gnashState = 'roam'; this.ring = 0;
    this.events = [];
    this.t = 0;
    this.talkCool = 0;
    this.allDone = false;
    this.talk('story', [
      `Welcome to a brand new ocean! The island behind you is ${W.start.name}.`,
      'Swim off and find new places, collect golden shells, and look out for friends with a ! over their heads. They need your help!',
    ]);
  }

  get name() { return this.save.name || DEFAULT_NAME; }
  get placeById() { return (id) => this.world.places.find((p) => p.id === id); }
  get inputLocked() { return !!this.dialog; }
  get hint() { return null; }
  get gnash() { return null; }
  get shellTotal() { return this.world.shells.length; }
  get questTotal() { return this.world.friends.length; }
  // what Story mode's view draws for the goal: a beam over 'go' targets, a glowing pearl for 'collect'
  get step() {
    const q = this.quest;
    if (!q) return { type: 'free' };
    if (q.phase === 'find') return { type: 'collect' };
    return { type: 'go', to: this.target };
  }
  get target() {
    const q = this.quest;
    if (!q || this.dialog) return null;
    if (q.phase === 'find') return q.item.got ? null : q.item;
    if (q.phase === 'back') return this.npcs[q.f.id].pos;
    if (q.phase === 'race') return q.f.quest.to;
    if (q.phase === 'deliver') return this.npcs[q.f.quest.to].pos;
    return null;
  }
  get objective() {
    if (this.dialog) return '';
    const q = this.quest, P = (id) => this.placeById(id)?.name;
    if (q) {
      const f = q.f, Q = f.quest;
      if (q.phase === 'find') return `Find ${f.name}${f.name.endsWith('s') ? "'" : "'s"} ${Q.thing} near ${P(Q.place)}`;
      if (q.phase === 'back') return `Take the ${Q.thing} back to ${f.name}`;
      if (q.phase === 'race') return `Race ${f.name} to ${P(Q.place)}! (boost to win)`;
      if (q.phase === 'deliver') return `Take ${Q.thing} to ${this.npcs[Q.to].name}`;
    }
    return `Explore! ${this.found.size} / ${this.world.places.length} places · ${this.got.size} / ${this.shellTotal} shells · ${this.questsDone} / ${this.questTotal} friends helped`;
  }

  emit(e) { this.events.push(e); }
  take() { const e = this.events; this.events = []; return e; }
  flow(p, yaw) { return flowAt(p, yaw); }

  // a conversation; `then` runs when it's over
  talk(who, lines, then = null) {
    this.dialog = { who, lines, i: 0 };
    this.after = then;
    this.emit({ type: 'say', who, text: lines[0] });
  }
  advance() {
    const d = this.dialog;
    if (!d) return;
    if (++d.i < d.lines.length) { this.emit({ type: 'say', who: d.who, text: d.lines[d.i] }); return; }
    this.dialog = null;
    const then = this.after; this.after = null;
    this.talkCool = 1.5;
    if (then) then();
    this.emit({ type: 'objective', text: this.objective, fresh: !!this.quest });
  }
  speaker(n) { return { name: n.name, icon: n.look.icon, colour: n.colour }; }

  // a friend with a favour to ask
  askFor(n) {
    const f = n.friend, Q = f.quest, P = (id) => this.placeById(id).name, me = this.speaker(n);
    if (Q.kind === 'find') {
      this.talk(me, [`Oh, hello! I'm ${f.name}. I've lost my ${Q.thing} somewhere near ${P(Q.place)}!`, 'Could you find it for me? Please?'],
        () => { this.quest = { f, phase: 'find', item: { ...Q.at, got: false } }; this.items = [this.quest.item]; this.emit({ type: 'quest', name: f.name }); });
    } else if (Q.kind === 'race') {
      this.talk(me, [`Hi! I'm ${f.name}, the fastest swimmer around here!`, `Bet you can't beat me to ${P(Q.place)}. Ready... set... GO!`],
        () => { this.quest = { f, phase: 'race' }; this.emit({ type: 'quest', name: f.name, race: true }); });
    } else {
      const to = this.npcs[Q.to];
      this.talk(me, [`Hello there! I'm ${f.name}. My friend ${to.name} lives near ${P(to.friend.home)}.`, `Could you take ${Q.thing} to them for me?`],
        () => { this.quest = { f, phase: 'deliver' }; this.emit({ type: 'quest', name: f.name }); });
    }
  }
  finishQuest(lines, who) {
    const f = this.quest.f;
    f.quest.done = true;
    this.quest = null; this.items = [];
    this.questsDone++;
    this.talk(who, lines);
    this.emit({ type: 'questDone', name: f.name, count: this.questsDone, total: this.questTotal });
    this.checkAll();
  }
  checkAll() {
    if (this.allDone || this.found.size < this.world.places.length || this.got.size < this.shellTotal || this.questsDone < this.questTotal) return;
    this.allDone = true;
    this.emit({ type: 'allDone' });
  }

  update(dt, ctrl) {
    this.t += dt;
    const p = ctrl.pos, W = this.world;
    this.lastPos = p;
    this.talkCool -= dt;
    if (!this.dialog) for (const sp of this.sparkles.update(dt, p, this.t)) this.emit({ type: 'sparkle', ...sp, total: this.sparkles.count });

    // places
    for (const P of W.places) {
      if (this.found.has(P.id) || Math.hypot(p.x - P.x, p.z - P.z) > P.r) continue;
      this.found.add(P.id);
      this.emit({ type: 'discover', place: P, count: this.found.size, total: W.places.length });
      this.emit({ type: 'objective', text: this.objective });
      this.checkAll();
    }
    // golden shells
    W.shells.forEach((s, i) => {
      if (this.got.has(i) || Math.abs(s.x - p.x) > 3 || Math.abs(s.z - p.z) > 3) return;
      if (Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) > PICKUP_R) return;
      this.got.add(i);
      this.emit({ type: 'shell', i, x: s.x, y: s.y, z: s.z, count: this.got.size, total: this.shellTotal });
      this.emit({ type: 'objective', text: this.objective });
      this.checkAll();
    });

    // friends: idle by their homes (a racer races), and talk when you swim up to them
    const q = this.quest;
    for (const n of Object.values(this.npcs)) {
      if (q && q.phase === 'race' && n.friend === q.f) continue;
      n.idle(dt, p);
    }
    if (this.dialog) return this.take();
    const close = (n) => Math.hypot(p.x - n.pos.x, p.y - n.pos.y, p.z - n.pos.z) < TALK_R && p.y < 1;
    if (!q) {
      if (this.talkCool <= 0) {
        // the closest one with a favour to ask
        const dist = (m) => Math.hypot(p.x - m.pos.x, p.y - m.pos.y, p.z - m.pos.z);
        const n = Object.values(this.npcs).filter((m) => !m.friend.quest.done && close(m)).sort((a, b) => dist(a) - dist(b))[0];
        if (n) this.askFor(n);
      }
    } else if (q.phase === 'find') {
      const it = q.item;
      if (Math.hypot(p.x - it.x, p.y - it.y, p.z - it.z) < PICKUP_R) {
        it.got = true; q.phase = 'back';
        this.emit({ type: 'questItem', x: it.x, y: it.y, z: it.z, thing: q.f.quest.thing });
        this.emit({ type: 'objective', text: this.objective, fresh: true });
      }
    } else if (q.phase === 'back') {
      const n = this.npcs[q.f.id];
      if (close(n)) this.finishQuest([`My ${q.f.quest.thing}! You found it! Thank you so much!`], this.speaker(n));
    } else if (q.phase === 'deliver') {
      const n = this.npcs[q.f.quest.to];
      if (close(n)) this.finishQuest([`${q.f.quest.thing[0].toUpperCase()}${q.f.quest.thing.slice(1)}... from ${q.f.name}? For me? How lovely! Thank you!`], this.speaker(n));
    } else if (q.phase === 'race') {
      const racer = this.npcs[q.f.id], goal = q.f.quest.to;
      const d = racer.moveTo({ x: goal.x, y: -2.5, z: goal.z }, RACER_SPEED, dt, 4);
      if (Math.hypot(p.x - goal.x, p.z - goal.z) < 8 && p.y < 2) {
        racer.home = { ...racer.pos };
        this.finishQuest(['Whoa! You beat me! You really are fast!'], this.speaker(racer));
      } else if (d < 3) {
        // lost: they swim home again, and you can try again any time
        this.quest = null;
        this.talk(this.speaker(racer), ['Ha! I win! Come back and race me again any time. (Hold boost to swim faster!)'],
          () => { racer.pos = { ...q.f.at }; racer.home = { ...q.f.at }; });
        this.emit({ type: 'raceLost' });
      }
    }
    return this.take();
  }
}
