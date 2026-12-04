// Draws a challenge: glowing rings (the next one gold, with a beam of light so you can spot it from
// afar), a pop when you swim through one, the rival animals with name tags, and the challenge HUD
// (clock, place / score, a pointer to the next ring and the 3-2-1 countdown).
import * as THREE from '../../lib/three.module.min.js';
import { createCharacter } from '../world/characters.js';
import { fmtTime, ordinal } from './challenges.js';
import { clamp } from '../core/utils.js';

const RIVAL_LOOK = {
  rio: { kind: 'dolphin', colours: { back: '#6c4fa3', side: '#bba5e6', fin: '#8f74c6', mouth: '#4b3478' } },
  shelly: { kind: 'turtle', scale: 1.5 },
  zip: { kind: 'sailfish' },
};
const SHOW_AHEAD = 3;          // rings drawn: the next one and a couple after it

export class ChallengeView {
  constructor(scene, els) {
    this.scene = scene;
    this.els = els;            // { panel, main, sub, arrow, dist, count, tags, hint }
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    const ringGeo = new THREE.TorusGeometry(1, 0.14, 6, 28);
    this.matNext = new THREE.MeshBasicMaterial({ color: '#ffd36e', fog: false });
    this.matJump = new THREE.MeshBasicMaterial({ color: '#ff8fa3', fog: false });
    this.matLater = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false });
    this.rings = [];
    for (let i = 0; i < SHOW_AHEAD; i++) {
      const m = new THREE.Mesh(ringGeo, this.matLater);
      this.group.add(m); this.rings.push(m);
    }
    // a soft beam of light above the next ring
    const beamGeo = new THREE.CylinderGeometry(0.45, 0.45, 60, 10, 1, true);
    beamGeo.translate(0, 30, 0);
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
      color: '#ffe7a0', transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    }));
    this.group.add(this.beam);
    // pop: a ring that grows and fades where you just went through
    this.pop = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, depthWrite: false, fog: false }));
    this.pop.visible = false; this.popT = 0;
    this.group.add(this.pop);
    this.rivals = [];
    this._v = new THREE.Vector3();
    this.lastPlace = 0; this.placeTimer = 0;
  }

  start(run) {
    this.clear();
    this.run = run;
    this.group.visible = true;
    this.els.panel.classList.remove('hidden');
    for (const rv of run.rivals || []) {
      const look = RIVAL_LOOK[rv.id];
      const ch = createCharacter(look.kind, look);
      ch.update(0, rv.pos, 0);
      this.group.add(ch.mesh);
      const tag = document.createElement('div');
      tag.className = 'rivalTag'; tag.textContent = rv.name; tag.style.setProperty('--c', rv.colour);
      this.els.tags.append(tag);
      this.rivals.push({ rv, ch, tag });
    }
    this.lastPlace = 0;
    this.layoutRings();
  }

  clear() {
    for (const r of this.rivals) { this.group.remove(r.ch.mesh); r.ch.mesh.geometry.dispose(); r.tag.remove(); }
    this.rivals = [];
    this.run = null;
    this.group.visible = false;
    this.els.panel.classList.add('hidden');
    this.els.arrow.classList.add('hidden');
    this.els.count.className = '';
    this.els.hint.classList.add('hidden');
  }

  layoutRings() {
    const run = this.run;
    this.rings.forEach((m, k) => {
      const g = run.rings[run.next + k];
      m.visible = !!g && run.state !== 'done';
      if (!g) return;
      m.position.set(g.x, g.y, g.z);
      m.lookAt(g.x + g.n.x, g.y + g.n.y, g.z + g.n.z);
      m.scale.setScalar(g.r);
      m.material = k === 0 ? (g.jump ? this.matJump : this.matNext) : this.matLater;
    });
    const g = run.rings[run.next];
    this.beam.visible = !!g && run.state !== 'done';
    if (g) this.beam.position.set(g.x, Math.max(g.y + g.r, 0.2), g.z);   // the beam starts at the surface
  }

  countdown(text) {
    const c = this.els.count;
    c.textContent = text;
    c.className = '';
    void c.offsetWidth;
    c.className = text === 'GO!' ? 'show go' : 'show';
  }

  onEvents(events) {
    for (const e of events) {
      if (e.type === 'count') this.countdown(String(e.n));
      if (e.type === 'go') this.countdown('GO!');
      if (e.type === 'ring') {
        const m = this.rings[0];
        this.pop.position.copy(m.position); this.pop.quaternion.copy(m.quaternion);
        this.pop.visible = true; this.popT = 0; this.popR = m.scale.x;
      }
      if (e.type === 'ring' || e.type === 'finish') this.layoutRings();
    }
  }

  update(dt, t, camera) {
    const run = this.run;
    if (!run) return;
    // rings breathe gently so they read as "go here"
    const pulse = 1 + Math.sin(t * 5) * 0.04;
    const g0 = run.rings[run.next];
    if (g0 && this.rings[0].visible) this.rings[0].scale.setScalar(g0.r * pulse);
    this.beam.material.opacity = 0.2 + Math.sin(t * 3) * 0.06;
    if (this.pop.visible) {
      this.popT += dt;
      const k = this.popT / 0.45;
      this.pop.scale.setScalar(this.popR * (1 + k * 0.9));
      this.pop.material.opacity = 1 - k;
      if (k >= 1) this.pop.visible = false;
    }

    // rivals + their name tags
    const w = innerWidth, h = innerHeight;
    for (const { rv, ch, tag } of this.rivals) {
      ch.update(dt, rv.pos, rv.speed);
      const v = this._v.set(rv.pos.x, rv.pos.y + 1.3, rv.pos.z);
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && dist < 70;
      tag.style.display = on ? '' : 'none';
      if (on) tag.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(0)}px, ${((1 - v.y) / 2 * h).toFixed(0)}px) translate(-50%, -100%)`;
    }

    // pointer to the next ring (a compass: straight up = dead ahead)
    const E = this.els;
    if (g0 && run.state === 'running') {
      const v = this._v.set(g0.x, g0.y, g0.z).applyMatrix4(camera.matrixWorldInverse);
      const ang = Math.atan2(v.x, -v.z);
      const ndc = this._v.set(g0.x, g0.y, g0.z).project(camera);
      const onScreen = ndc.z < 1 && Math.abs(ndc.x) < 0.8 && Math.abs(ndc.y) < 0.8;
      E.arrow.classList.toggle('hidden', onScreen);
      E.arrow.style.setProperty('--a', `${ang.toFixed(3)}rad`);
      E.dist.textContent = `${Math.round(Math.hypot(g0.x - camera.position.x, g0.z - camera.position.z))} m`;
      E.hint.classList.toggle('hidden', !g0.jump);
    } else { E.arrow.classList.add('hidden'); E.hint.classList.add('hidden'); }

    // clock and details
    const type = run.def.type;
    let main, sub;
    if (type === 'rings' || type === 'race') {
      main = fmtTime(run.t);
      sub = `Ring ${Math.min(run.next + 1, run.total)} / ${run.total}`;
      if (type === 'race') sub = `${ordinal(run.place)} of ${run.rivals.length + 1}  ·  ${sub}`;
    } else {
      main = fmtTime(Math.max(0, run.timeLeft));
      sub = type === 'tricks' ? `Score ${run.score}${run.combo > 1 && run.comboTimer > 0 ? `  ·  x${run.combo} combo` : ''}` : `Rings ${run.score}`;
    }
    if (run.state === 'countdown') main = type === 'rings' || type === 'race' ? '0.00' : fmtTime(run.def.time);
    if (main !== this.lastMain) { E.main.textContent = main; this.lastMain = main; }
    if (sub !== this.lastSub) { E.sub.textContent = sub; this.lastSub = sub; }
    E.main.classList.toggle('low', type !== 'rings' && type !== 'race' && run.timeLeft < 5 && run.state === 'running');
  }
}
