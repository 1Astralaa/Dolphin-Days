// Water effects with fixed-size pools (no allocations during play):
//  - droplets: low-poly spray thrown up by breaches, re-entries and surface swimming
//  - foam rings: expanding rings on the surface after a splash
//  - bubbles: trail behind the dolphin underwater, bursts when diving in
import * as THREE from '../../lib/three.module.min.js';
import { waveH } from '../world/heights.js';
import { range } from '../core/utils.js';

class Pool {
  constructor(count, geometry, material) {
    this.n = count;
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.p = new Float32Array(count * 3); this.v = new Float32Array(count * 3);
    this.life = new Float32Array(count); this.max = new Float32Array(count); this.size = new Float32Array(count);
    this.next = 0;
    this.m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
  }
  spawn(x, y, z, vx, vy, vz, life, size) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = this.max[i] = life; this.size[i] = size;
  }
}

export class WaterFX {
  constructor(scene) {
    this.drops = new Pool(300, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#f2feff' }));
    this.bubbles = new Pool(160, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#c9f6ff' }));
    scene.add(this.drops.mesh, this.bubbles.mesh);

    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.75, 1, 18, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; m.renderOrder = 3;
      m.userData = { life: 0, max: 1, grow: 1 };
      scene.add(m); this.rings.push(m);
    }
    this.ringNext = 0;
    this.acc = { wake: 0, bubble: 0 };
  }

  splash(x, z, power, t) {
    const y = waveH(x, z, t);
    const n = Math.floor(25 + power * 70);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = range(Math.random, 1, 4) * (0.6 + power);
      this.drops.spawn(x + Math.cos(a) * 0.4, y, z + Math.sin(a) * 0.4,
        Math.cos(a) * s, range(Math.random, 3, 9) * (0.5 + power), Math.sin(a) * s, range(Math.random, 0.7, 1.4), range(Math.random, 0.035, 0.09));
    }
    this.ring(x, z, 1 + power * 2, y);
    if (power > 0.5) setTimeout(() => this.ring(x, z, 0.8 + power, y), 180);
  }

  // the dolphin breathing out: a short misty spout from the blowhole
  blow(x, y, z) {
    for (let i = 0; i < 36; i++) {
      this.drops.spawn(x + range(Math.random, -0.08, 0.08), y, z + range(Math.random, -0.08, 0.08),
        range(Math.random, -0.5, 0.5), range(Math.random, 4.5, 7.5), range(Math.random, -0.5, 0.5),
        range(Math.random, 0.5, 0.9), range(Math.random, 0.045, 0.095));
    }
  }

  ring(x, z, grow, y = 0) {
    const r = this.rings[this.ringNext]; this.ringNext = (this.ringNext + 1) % this.rings.length;
    r.position.set(x, y + 0.06, z);
    r.userData.life = r.userData.max = 1.4; r.userData.grow = grow;
    r.visible = true;
  }

  bubbleBurst(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      this.bubbles.spawn(x + range(Math.random, -0.6, 0.6), y + range(Math.random, -0.6, 0.3), z + range(Math.random, -0.6, 0.6),
        range(Math.random, -0.5, 0.5), range(Math.random, 0.5, 2), range(Math.random, -0.5, 0.5), range(Math.random, 1.5, 3), range(Math.random, 0.02, 0.06));
    }
  }

  // d: dolphin controller (read-only)
  update(dt, t, d) {
    const f = d.forward();
    // spray while swimming along the surface
    if (d.mode === 'swim' && d.atSurface && d.speed > 4) {
      this.acc.wake += dt * d.speed * 1.6;
      while (this.acc.wake > 1) {
        this.acc.wake -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const rx = Math.cos(d.yaw) * side, rz = -Math.sin(d.yaw) * side;   // dolphin's side
        const hx = d.pos.x + f.x * 0.9, hz = d.pos.z + f.z * 0.9;
        this.drops.spawn(hx + rx * 0.25, waveH(hx, hz, t), hz + rz * 0.25,
          rx * range(Math.random, 0.5, 1.5) + f.x * 2, range(Math.random, 1, 2.6), rz * range(Math.random, 0.5, 1.5) + f.z * 2, 0.6, range(Math.random, 0.04, 0.08));
      }
    }
    // bubble trail underwater (more when boosting)
    if (d.mode === 'swim' && d.depth > 0.6) {
      this.acc.bubble += dt * (d.boosting ? 30 : 3);
      while (this.acc.bubble > 1) {
        this.acc.bubble -= 1;
        this.bubbles.spawn(d.pos.x - f.x * 1.1 + range(Math.random, -0.2, 0.2), d.pos.y - f.y * 1.1, d.pos.z - f.z * 1.1 + range(Math.random, -0.2, 0.2),
          range(Math.random, -0.3, 0.3), range(Math.random, 0.6, 1.4), range(Math.random, -0.3, 0.3), range(Math.random, 1, 2.2), range(Math.random, 0.015, 0.04));
      }
    }

    this.step(this.drops, dt, t, true);
    this.step(this.bubbles, dt, t, false);

    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.userData;
      u.life -= dt;
      if (u.life <= 0) { r.visible = false; continue; }
      const k = 1 - u.life / u.max;
      r.scale.setScalar(0.6 + k * 4 * u.grow);
      r.material.opacity = (1 - k) * 0.75;
    }
  }

  step(pool, dt, t, isDrop) {
    const { p, v, life, max, size, m, mesh } = pool;
    for (let i = 0; i < pool.n; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const k = i * 3;
      if (isDrop) v[k + 1] -= 14 * dt;
      else { v[k] *= 0.97; v[k + 2] *= 0.97; v[k + 1] = Math.min(v[k + 1] + dt * 1.5, 2.2); }
      p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
      const surf = waveH(p[k], p[k + 2], t);
      // droplets vanish back into the sea; bubbles pop at the surface
      if ((isDrop && v[k + 1] < 0 && p[k + 1] < surf) || (!isDrop && p[k + 1] > surf - 0.05)) life[i] = 0;
      const s = life[i] > 0 ? size[i] * (isDrop ? Math.min(1, life[i] / max[i] * 2) : 1) : 0;
      m.makeScale(s, s, s).setPosition(p[k], p[k + 1], p[k + 2]);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
