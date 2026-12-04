// Draws Story mode: the characters (with name tags), a beam of light over where to go, rings to
// follow Rio through, glowing pearls, the lost hatchlings, and the story HUD: chapter and
// objective, an arrow to the goal, the conversation box and the name picker.
import * as THREE from '../../lib/three.module.min.js';
import { createCharacter } from '../world/characters.js';
import { CAST, CHAPTERS, NAME_IDEAS, MAX_NAME, DEFAULT_NAME } from './story.js';

const LOOK = {
  shelly: { kind: 'turtle', scale: 1.5 },
  rio: { kind: 'dolphin', colours: { back: '#6c4fa3', side: '#bba5e6', fin: '#8f74c6', mouth: '#4b3478' } },
  zip: { kind: 'sailfish' },
  baby: { kind: 'turtle', scale: 0.45 },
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
    this.els.chap.textContent = `Chapter ${run.index + 1} · ${run.def.title}`;
    this.lastObj = null;
    this.syncCast();
  }
  // a new chapter follows straight on: keep the characters where they are
  continueWith(run) {
    const old = this.run;
    for (const [id, n] of Object.entries(run.npcs)) {
      const o = old && old.npcs[id];
      if (o) { n.pos = { ...o.pos }; n.yaw = o.yaw; }
    }
    run.babies = old ? old.babies : run.babies;
    this.start(run);
  }

  clear() {
    for (const { ch, tag } of this.chars.values()) { this.group.remove(ch.mesh); tag?.remove(); }
    this.chars.clear();
    this.run = null;
    this.group.visible = false;
    const E = this.els;
    E.panel.classList.add('hidden'); E.arrow.classList.add('hidden');
    this.hideTalk(); this.hidePrompt();
  }

  // make sure every character (and hatchling) has a model
  syncCast() {
    const run = this.run;
    const want = [...Object.values(run.npcs), ...run.babies];
    for (const n of want) {
      if (this.chars.has(n)) continue;
      const look = LOOK[n.id];
      const ch = createCharacter(look.kind, look);
      this.group.add(ch.mesh);
      let tag = null;
      if (n.id !== 'baby') {
        tag = document.createElement('div');
        tag.className = 'rivalTag'; tag.textContent = CAST[n.id].name; tag.style.setProperty('--c', CAST[n.id].colour);
        this.els.tags.append(tag);
      }
      this.chars.set(n, { ch, tag });
    }
  }

  // ---------- conversation ----------
  say(who, text, name) {
    const E = this.els, c = CAST[who] || CAST.story;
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
    if (obj && run.step.spinHint) obj += { kbm: ' (hold A or D in the air)', gamepad: ' (push the stick sideways in the air)', touch: ' (push the stick sideways in the air)' }[document.body.dataset.scheme] || '';
    if (obj !== this.lastObj) { E.obj.textContent = obj; this.lastObj = obj; E.panel.classList.toggle('talking', !obj); }

    // characters + name tags
    const w = innerWidth, h = innerHeight;
    for (const [n, { ch, tag }] of this.chars) {
      ch.update(dt, { x: n.pos.x, y: n.pos.y, z: n.pos.z, yaw: n.yaw, pitch: n.pitch }, n.speed);
      if (!tag) continue;
      const v = this._v.set(n.pos.x, n.pos.y + 1.4, n.pos.z);
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && dist < 60;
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
    this.beam.visible = !!g && !(s.type === 'collect' || s.type === 'rescue');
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

function haloTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
