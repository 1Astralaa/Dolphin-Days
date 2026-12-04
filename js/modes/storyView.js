// Draws Story mode: the characters (with name tags), a beam of light over where to go, rings to
// follow Rio through, hoops to jump through, clams, the net Gnash gets stuck in, the lost
// hatchlings, the glowing currents and sparkle trails, and the story HUD: chapter and objective,
// an arrow to the goal, the conversation box and the name picker.
import * as THREE from '../../lib/three.module.min.js';
import { createCharacter } from '../world/characters.js';
import { part, merge, mat } from '../core/geometry.js';
import { makeMaterial } from '../world/materials.js';
import { CAST, CHAPTERS, NAME_IDEAS, MAX_NAME, DEFAULT_NAME, castId } from './story.js';
import { CURRENTS, SPARKLES, CURRENT_SPEED } from './storyFeatures.js';

const LOOK = {
  shelly: { kind: 'turtle', scale: 1.5 },
  rio: { kind: 'dolphin', colours: { back: '#6c4fa3', side: '#bba5e6', fin: '#8f74c6', mouth: '#4b3478' } },
  zip: { kind: 'sailfish' },
  baby: { kind: 'turtle', scale: 0.45 },
  gnash: { kind: 'shark', scale: 1.6 },
};
const HINTS = {
  spin: { kbm: ' (hold A or D in the air)', gamepad: ' (push the stick sideways in the air)', touch: ' (push the stick sideways in the air)' },
  jump: { kbm: ' (Space near the surface)', gamepad: ' (A near the surface)', touch: ' (Jump near the surface)' },
};
const TYPE_SPEED = 55;   // letters per second in the conversation box

export class StoryView {
  constructor(scene, els) {
    this.scene = scene;
    this.els = els;   // { panel, chap, obj, arrow, dist, tags, talk, face, who, text, more, prompt, nameInput, ideas, nameOk, card }
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.chars = new Map();   // npc -> { ch, tag }
    this._v = new THREE.Vector3();

    // beam of light over the goal
    const beamGeo = new THREE.CylinderGeometry(0.55, 0.55, 60, 10, 1, true);
    beamGeo.translate(0, 30, 0);
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
      color: '#ffe7a0', transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    }));
    this.group.add(this.beam);
    // the next ring (Rio's course)
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 6, 28), new THREE.MeshBasicMaterial({ color: '#ffd36e', fog: false }));
    this.group.add(this.ring);
    // pearls
    const pearlGeo = new THREE.IcosahedronGeometry(0.42, 1);
    this.pearlMat = new THREE.MeshBasicMaterial({ color: '#fff4fb', fog: false });
    this.pearls = [0, 1, 2].map(() => { const m = new THREE.Mesh(pearlGeo, this.pearlMat); this.group.add(m); return m; });
    const haloMat = new THREE.SpriteMaterial({ map: haloTexture(), color: '#ffd6f0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.halos = this.pearls.map((p) => { const s = new THREE.Sprite(haloMat); s.scale.setScalar(2.6); p.add(s); return s; });
    // hoops over the water
    const hoopGeo = new THREE.TorusGeometry(1, 0.16, 6, 32);
    this.hoops = [0, 1, 2].map(() => { const m = new THREE.Mesh(hoopGeo, new THREE.MeshBasicMaterial({ color: '#7ff6ea', fog: false })); this.group.add(m); return m; });
    // clams: a bottom shell and a lid that opens, with a pearl inside some of them
    const shell = (top, c1, c2) => part(new THREE.SphereGeometry(1, 9, 3, 0, Math.PI * 2, top ? 0 : Math.PI / 2, Math.PI / 2), (x, y, z, f) => (f % 3 ? c1 : c2), mat([0, 0, 0.75], [0, 0, 0], [0.85, top ? 0.42 : 0.32, 0.75]));
    const clamMat = makeMaterial({ side: THREE.DoubleSide });
    const bottomGeo = merge([shell(false, '#9c74bb', '#86629f')]), lidGeo = merge([shell(true, '#c39ad9', '#ab84c4')]);
    const halo2 = new THREE.SpriteMaterial({ map: haloMat.map, color: '#d7b6ff', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    this.clams = Array.from({ length: 6 }, () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bottomGeo, clamMat));
      const lid = new THREE.Mesh(lidGeo, clamMat); g.add(lid);
      const pearl = new THREE.Mesh(pearlGeo, this.pearlMat); pearl.scale.setScalar(0.7); pearl.position.set(0, 0.25, 0.75); g.add(pearl);
      const glow = new THREE.Sprite(halo2); glow.scale.setScalar(3.2); glow.position.set(0, 0.4, 0.75); g.add(glow);
      this.group.add(g);
      return { g, lid, pearl, glow, open: 0 };
    });
    // the old fishing net round Gnash, and its knots
    this.net = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#e6d6a8', wireframe: true, transparent: true, opacity: 0.85 }));
    this.group.add(this.net);
    const knotGeo = new THREE.TorusKnotGeometry(0.32, 0.12, 28, 5);
    const knotMat = new THREE.MeshBasicMaterial({ color: '#ffb347', fog: false });
    const knotHalo = new THREE.SpriteMaterial({ map: haloMat.map, color: '#ffc46b', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.knots = [0, 1, 2].map(() => { const m = new THREE.Mesh(knotGeo, knotMat); const h = new THREE.Sprite(knotHalo); h.scale.setScalar(2.4); m.add(h); this.group.add(m); return m; });
    this.haloTex = haloMat.map;   // the currents and sparkles are built when the story first starts

    // conversation: tap the box (or press jump / A / Enter) to continue
    this.onAdvance = null;
    els.talk.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onAdvance?.(); });
    // name picker
    this.onName = null;
    for (const n of NAME_IDEAS) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = n; b.className = 'idea';
      b.addEventListener('click', () => { els.nameInput.value = n; this.markIdea(); });
      els.ideas.append(b);
    }
    els.nameInput.maxLength = MAX_NAME;
    els.nameInput.addEventListener('input', () => this.markIdea());
    els.prompt.addEventListener('submit', (e) => { e.preventDefault(); this.submitName(); });
  }

  start(run) {
    this.clear();
    this.run = run;
    this.group.visible = true;
    this.els.panel.classList.remove('hidden');
    this.els.chap.textContent = run.label || `Chapter ${run.index + 1} · ${run.def.title}`;
    this.lastObj = null;
    this.lastSparkles = -1;
    // (re)build the bubbles and sparkles for this map's currents (Coral Atoll's or an Open World's)
    if (this.flowOf !== CURRENTS) this.buildCurrents(this.haloTex);
    this.syncCast();
  }
  // a new chapter follows straight on: keep the characters where they are
  continueWith(run) {
    const old = this.run;
    for (const [id, n] of Object.entries(run.npcs)) {
      const o = old && old.npcs[id];
      if (o) { n.pos = { ...o.pos }; n.yaw = o.yaw; }
    }
    if (old) { run.babies = old.babies; run.sparkles = old.sparkles; }
    this.start(run);
  }

  clear() {
    for (const { ch, tag } of this.chars.values()) { this.group.remove(ch.mesh); tag?.remove(); }
    this.chars.clear();
    this.run = null;
    this.group.visible = false;
    const E = this.els;
    E.panel.classList.add('hidden'); E.arrow.classList.add('hidden'); E.sparkles?.classList.add('hidden');
    this.hideTalk(); this.hidePrompt();
  }

  // make sure every character (and hatchling) has a model
  syncCast() {
    const run = this.run;
    const want = [...Object.values(run.npcs), ...run.babies];
    for (const n of want) {
      if (this.chars.has(n)) continue;
      const id = castId(n.id), look = n.look || LOOK[id];
      const ch = createCharacter(look.kind, look);
      this.group.add(ch.mesh);
      let tag = null;
      if (id !== 'baby') {
        tag = document.createElement('div');
        tag.className = 'rivalTag'; tag.textContent = n.name || CAST[id].name; tag.style.setProperty('--c', n.colour || CAST[id].colour);
        this.els.tags.append(tag);
      }
      this.chars.set(n, { ch, tag });
    }
  }

  // ---------- conversation ----------
  say(who, text, name) {
    // who: a cast id, or { name, icon, colour } (Open World's animals)
    const E = this.els, c = typeof who === 'object' ? who : CAST[who] || CAST.story;
    E.talk.classList.remove('hidden');
    E.talk.style.setProperty('--c', c.colour);
    E.face.textContent = c.icon;
    E.who.textContent = who === 'story' ? '' : who === 'baby' ? 'Hatchlings' : who === 'you' ? name : c.name;
    E.talk.classList.toggle('narrator', who === 'story');
    this.fullText = text; this.shown = 0;
    E.text.textContent = '';
    E.more.classList.remove('ready');
  }
  // the first tap shows the whole line; the next one moves on
  get typing() { return this.fullText && this.shown < this.fullText.length; }
  finishTyping() { this.shown = this.fullText.length; this.els.text.textContent = this.fullText; this.els.more.classList.add('ready'); }
  hideTalk() { this.els.talk.classList.add('hidden'); this.fullText = ''; }

  // ---------- name picker ----------
  askName(current) {
    const E = this.els;
    this.hideTalk();
    E.prompt.classList.remove('hidden');
    E.nameInput.value = current || DEFAULT_NAME;
    this.markIdea();
  }
  markIdea() {
    for (const b of this.els.ideas.children) b.classList.toggle('on', b.textContent === this.els.nameInput.value.trim());
  }
  submitName() {
    if (this.els.prompt.classList.contains('hidden')) return;
    const v = this.els.nameInput.value;
    this.hidePrompt();
    this.onName?.(v);
  }
  hidePrompt() { this.els.prompt.classList.add('hidden'); this.els.nameInput.blur(); this.padFocus = -1; }
  get prompting() { return !this.els.prompt.classList.contains('hidden'); }
  // controller: left / right through the name ideas, A to pick one, Start or A on "That's me!" to confirm
  pollPad(pad) {
    if (!this.prompting) return;
    const btns = [...this.els.ideas.children, this.els.nameOk];
    if (this.padFocus == null || this.padFocus < 0) this.padFocus = btns.length - 1;
    let f = this.padFocus;
    if (pad.pressed('LEFT') || pad.pressed('UP')) f = (f + btns.length - 1) % btns.length;
    if (pad.pressed('RIGHT') || pad.pressed('DOWN')) f = (f + 1) % btns.length;
    if (f !== this.padFocus) { this.padFocus = f; }
    btns.forEach((b, i) => b.classList.toggle('pad-focus', i === this.padFocus));
    if (pad.pressed('START')) this.submitName();
    else if (pad.pressed('A')) btns[this.padFocus].click();
  }

  chapterCard(index) {
    const c = this.els.card, def = CHAPTERS[index];
    c.innerHTML = '<small></small><b></b>';
    c.firstChild.textContent = `Chapter ${index + 1}`;
    c.lastChild.textContent = def.title;
    c.className = ''; void c.offsetWidth; c.className = 'show';
  }
  endCard(text) {
    const c = this.els.card;
    c.innerHTML = '<b></b>'; c.firstChild.textContent = text;
    c.className = ''; void c.offsetWidth; c.className = 'show';
  }

  update(dt, t, camera) {
    const run = this.run;
    if (!run) return;
    const E = this.els;
    this.syncCast();
    // typewriter
    if (this.typing) {
      this.shown = Math.min(this.fullText.length, this.shown + dt * TYPE_SPEED);
      E.text.textContent = this.fullText.slice(0, Math.floor(this.shown));
      if (!this.typing) E.more.classList.add('ready');
    }
    // objective
    let obj = run.objective;
    const hint = run.hint;
    if (obj && hint) obj += HINTS[hint][document.body.dataset.scheme] || '';
    if (obj !== this.lastObj) { E.obj.textContent = obj; this.lastObj = obj; E.panel.classList.toggle('talking', !obj); }

    // characters + name tags
    const w = innerWidth, h = innerHeight;
    for (const [n, { ch, tag }] of this.chars) {
      ch.update(dt, { x: n.pos.x, y: n.pos.y, z: n.pos.z, yaw: n.yaw, pitch: n.pitch, roll: n.roll }, n.speed);
      if (!tag) continue;
      if (n.friend) {
        // Open World: a "!" over animals who need your help
        const t = n.friend.quest && !n.friend.quest.done ? `${n.name} !` : n.name;
        if (tag.textContent !== t) { tag.textContent = t; tag.classList.toggle('ask', t !== n.name); }
      }
      const v = this._v.set(n.pos.x, n.pos.y + 1.4, n.pos.z);
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && dist < (tag.classList.contains('ask') ? 150 : 60);
      tag.style.display = on ? '' : 'none';
      if (on) tag.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(0)}px, ${((1 - v.y) / 2 * h).toFixed(0)}px) translate(-50%, -100%)`;
    }

    // goal markers
    const s = run.step, g = run.target;
    const ringStep = s && s.type === 'rings' && g;
    this.ring.visible = !!ringStep;
    if (ringStep) {
      const nxt = s.rings[run.ring + 1] || g, prev = s.rings[run.ring - 1] || run.lastPos || g;
      this.ring.position.set(g.x, g.y, g.z);
      this.ring.lookAt(g.x + (nxt.x - prev.x), g.y, g.z + (nxt.z - prev.z));
      this.ring.scale.setScalar(s.r * (1 + Math.sin(t * 5) * 0.04));
    }
    this.beam.visible = !!g && ['go', 'ride', 'rings', 'escort'].includes(s.type) && !(s.type === 'escort' && g !== s.to);
    if (g) this.beam.position.set(g.x, Math.max(g.y, 0.2), g.z);
    this.beam.material.opacity = 0.2 + Math.sin(t * 3) * 0.06;
    const pearls = s && s.type === 'collect' ? run.items : [];
    this.pearls.forEach((m, i) => {
      const it = pearls[i];
      m.visible = !!it && !it.got;
      if (m.visible) { m.position.set(it.x, it.y + Math.sin(t * 2 + i) * 0.2, it.z); m.rotation.y = t; }
    });
    // hatchlings waiting to be found bob in place (found ones are moved by the story)
    if (s && s.type === 'rescue') {
      for (const it of run.items) if (!it.got) {
        if (!it.npc) { it.npc = { id: 'baby', pos: { x: it.x, y: it.y, z: it.z }, yaw: 0, pitch: 0, speed: 0.6 }; }
        it.npc.yaw += dt * 0.6; it.npc.pos.y = it.y + Math.sin(t * 1.5) * 0.25;
        if (!this.chars.has(it.npc)) { const ch = createCharacter('turtle', LOOK.baby); this.group.add(ch.mesh); this.chars.set(it.npc, { ch, tag: null }); }
      }
      for (const it of run.items) if (it.got && it.npc && this.chars.has(it.npc)) {
        this.group.remove(this.chars.get(it.npc).ch.mesh); this.chars.delete(it.npc); it.npc = null;
      }
    }

    // hoops: all of them, the next one glowing
    const hoopStep = s && s.type === 'hoops' && !run.dialog;
    this.hoops.forEach((m, i) => {
      const h = hoopStep && s.hoops[i];
      m.visible = !!h && i >= run.ring;
      if (!m.visible) return;
      m.position.set(h.x, h.y + Math.sin(t * 2 + i) * 0.12, h.z);
      m.rotation.set(0, h.dir, 0);
      const next = i === run.ring;
      m.scale.setScalar(s.r * (next ? 1 + Math.sin(t * 5) * 0.05 : 0.9));
      m.material.color.set(next ? '#ffd36e' : '#7ff6ea');
    });
    // clams
    const clamStep = s && s.type === 'clams';
    this.clams.forEach((c, i) => {
      const it = clamStep && run.items[i];
      c.g.visible = !!it;
      if (!it) return;
      c.g.position.set(it.x, it.y - 0.75, it.z);
      c.g.rotation.y = i * 2.1;
      c.open += ((it.got ? 1 : 0) - c.open) * Math.min(1, dt * 6);
      c.lid.rotation.x = -c.open * 1.05 + (it.got ? 0 : Math.max(0, Math.sin(t * 1.3 + i * 1.7)) * 0.12);   // closed clams breathe
      c.pearl.visible = it.got && it.pearl;
      c.glow.visible = !it.got;
      c.glow.material.opacity = 0.35 + Math.sin(t * 3 + i) * 0.15;
    });
    // Gnash's net, and its knots
    const gn = run.gnash, caught = run.gnashState === 'caught' && gn && Math.hypot(gn.pos.x - gn.home.x, gn.pos.z - gn.home.z) < 6;
    this.net.visible = !!caught;
    if (caught) { this.net.position.set(gn.pos.x, gn.pos.y, gn.pos.z); this.net.scale.set(3, 2.4, 3.6); this.net.rotation.y = gn.yaw; }
    const knots = s && s.type === 'collect' && s.kind === 'knot' ? run.items : [];
    this.knots.forEach((m, i) => {
      const it = knots[i];
      m.visible = !!it && !it.got;
      if (m.visible) { m.position.set(it.x, it.y, it.z); m.rotation.set(t * 0.7, t, 0); }
    });
    this.updateCurrents(dt, t, run);

    // arrow to the goal (a compass: straight up = dead ahead)
    if (g) {
      const v = this._v.set(g.x, g.y, g.z).applyMatrix4(camera.matrixWorldInverse);
      const ang = Math.atan2(v.x, -v.z);
      const ndc = this._v.set(g.x, g.y, g.z).project(camera);
      const onScreen = ndc.z < 1 && Math.abs(ndc.x) < 0.75 && Math.abs(ndc.y) < 0.75;
      E.arrow.classList.toggle('hidden', onScreen);
      E.arrow.style.setProperty('--a', `${ang.toFixed(3)}rad`);
      E.dist.textContent = `${Math.round(Math.hypot(g.x - camera.position.x, g.z - camera.position.z))} m`;
    } else E.arrow.classList.add('hidden');
  }
}

// ---------- currents and sparkles ----------
StoryView.prototype.buildCurrents = function (tex) {
  // bubbles streaming along each current
  for (const o of [this.streamPts, this.sparkPts]) if (o) { this.group.remove(o); o.geometry.dispose(); o.material.dispose(); }
  this.flowOf = CURRENTS;
  this.streams = [];
  const pos = [], col = [];
  for (const c of CURRENTS) {
    const n = Math.round(c.length / 0.9);
    for (let i = 0; i < n; i++) {
      this.streams.push({ c, s: Math.random() * c.length, a: Math.random() * Math.PI * 2, r: Math.sqrt(Math.random()) * 1.7, v: CURRENT_SPEED * (0.75 + Math.random() * 0.5) });
      pos.push(0, -500, 0); col.push(1, 1, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  this.streamPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.55, map: tex, color: '#c8f8ff', vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  this.streamPts.frustumCulled = false;
  this.group.add(this.streamPts);
  // sparkle trails
  const sp = new THREE.BufferGeometry();
  sp.setAttribute('position', new THREE.Float32BufferAttribute(SPARKLES.flatMap((p) => [p.x, p.y, p.z]), 3));
  sp.setAttribute('color', new THREE.Float32BufferAttribute(SPARKLES.flatMap(() => [1, 1, 1]), 3));
  this.sparkPts = new THREE.Points(sp, new THREE.PointsMaterial({ size: 1.3, map: tex, color: '#fff0a0', vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  this.sparkPts.frustumCulled = false;
  this.group.add(this.sparkPts);
};

StoryView.prototype.updateCurrents = function (dt, t, run) {
  // bubbles: move along their stream, fading in and out at the ends of one-way streams
  const P = this.streamPts.geometry.attributes.position, C = this.streamPts.geometry.attributes.color;
  this.streams.forEach((b, i) => {
    const c = b.c;
    b.s += b.v * dt;
    if (b.s > c.length) b.s -= c.length;
    // find the point along the path (binary search on distance)
    let lo = 0, hi = c.pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c.pts[m].s < b.s) lo = m; else hi = m; }
    const p = c.pts[lo], q = c.pts[hi], u = q.s > p.s ? (b.s - p.s) / (q.s - p.s) : 0;
    // offset sideways round the middle of the stream
    const ox = -p.dz, oz = p.dx;
    const a = b.a + b.s * 0.15;
    const x = p.x + (q.x - p.x) * u + ox * Math.cos(a) * b.r, y = p.y + (q.y - p.y) * u + Math.sin(a) * b.r * 0.6, z = p.z + (q.z - p.z) * u + oz * Math.cos(a) * b.r;
    P.setXYZ(i, x, Math.min(y, -0.4), z);
    const k = c.loop ? 1 : Math.min(1, b.s / 8, (c.length - b.s) / 8);
    const tw = 0.55 + 0.45 * Math.sin(t * 6 + i);
    C.setXYZ(i, k * tw, k * tw, k * tw);
  });
  P.needsUpdate = true; C.needsUpdate = true;
  // sparkles: twinkle; collected ones are hidden until they come back
  const SP = this.sparkPts.geometry.attributes.color, SPP = this.sparkPts.geometry.attributes.position;
  const gone = run.sparkles.gone;
  SPARKLES.forEach((p, i) => {
    const off = gone.has(p.id);
    SPP.setY(i, off ? -500 : p.y + Math.sin(t * 1.7 + i) * 0.15);
    const k = 0.6 + 0.4 * Math.sin(t * 4 + i * 1.9);
    SP.setXYZ(i, k, k, k);
  });
  SP.needsUpdate = true; SPP.needsUpdate = true;
  // the HUD counter
  const n = run.sparkles.count;
  if (n !== this.lastSparkles) {
    const el = this.els.sparkles;
    el.classList.remove('hidden');
    el.textContent = `\u2728 ${n} sparkle${n === 1 ? '' : 's'}`;
    if (this.lastSparkles >= 0) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    this.lastSparkles = n;
  }
};

function haloTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
