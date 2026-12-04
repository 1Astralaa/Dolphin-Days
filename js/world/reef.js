// The coral reef around the island: brain corals, staghorn, table corals, tube sponges,
// sea fans, anemones, swaying seaweed/kelp, starfish and rocks, plus schools of fish.
// Static pieces are merged per 90 m grid cell (frustum culling still works, few draw calls).
import * as THREE from '../../lib/three.module.min.js';
import { part, merge, mat, jitterVerts, addFloatAttr } from '../core/geometry.js';
import { makeMaterial } from './materials.js';
import { groundH, reefAmount, islandT } from './heights.js';
import { rng, range, pick, TAU, clamp } from '../core/utils.js';

const CORAL = ['#ff6f91', '#ff9f43', '#feca57', '#a55eea', '#ff6b6b', '#f368e0', '#ff8fab', '#ffb86b'];
const COOL = ['#48dbfb', '#1dd1a1', '#7bed9f', '#70a1ff'];
const WEED = ['#2ecc71', '#27ae60', '#7bc043', '#5fa83a', '#9acd32'];
const CELL = 90;

// ---------- coral builders (each returns parts built around the origin, base at y=0) ----------
function brain(r) {
  const s = range(r, 0.6, 1.4);
  const g = jitterVerts(new THREE.IcosahedronGeometry(1, 1), 0.22, r() * 99);
  return [part(g, pick(r, CORAL), mat([0, s * 0.35, 0], [0, r() * 3, 0], [s, s * 0.7, s]), 0.12, r)];
}
function staghorn(r) {
  const parts = [], col = pick(r, CORAL), n = 5 + Math.floor(r() * 4), s = range(r, 0.7, 1.4);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r(), tilt = range(r, 0.2, 0.8), L = range(r, 0.9, 1.7) * s;
    const g = new THREE.CylinderGeometry(0.05 * s, 0.13 * s, L, 5);
    g.translate(0, L / 2, 0);
    parts.push(part(g, (x, y) => (y > L * 0.8 ? '#fff0d0' : col), mat([0, 0, 0], [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt]), 0.1, r));
    // a side branch
    const g2 = new THREE.CylinderGeometry(0.04 * s, 0.08 * s, L * 0.5, 5);
    g2.translate(0, L * 0.25, 0);
    const bx = Math.cos(a) * Math.sin(tilt) * L * 0.5, bz = Math.sin(a) * Math.sin(tilt) * L * 0.5;
    parts.push(part(g2, col, mat([bx, Math.cos(tilt) * L * 0.5, bz], [Math.sin(a + 1) * (tilt + 0.5), 0, -Math.cos(a + 1) * (tilt + 0.5)]), 0.1, r));
  }
  return parts;
}
function table(r) {
  const s = range(r, 1, 2.2), col = pick(r, [...CORAL, ...COOL]);
  return [
    part(new THREE.CylinderGeometry(0.15 * s, 0.25 * s, 0.7 * s, 5), '#d9a066', mat([0, 0.35 * s, 0])),
    part(jitterVerts(new THREE.CylinderGeometry(1 * s, 0.75 * s, 0.22 * s, 9), 0.1 * s, r() * 50), col, mat([0, 0.75 * s, 0], [range(r, -0.15, 0.15), r() * 3, range(r, -0.15, 0.15)]), 0.1, r),
  ];
}
function sponges(r) {
  const parts = [], col = pick(r, ['#feca57', '#ff9f43', '#a55eea', '#ff6b6b']), n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const h = range(r, 0.6, 1.8), rad = range(r, 0.13, 0.25);
    const g = new THREE.CylinderGeometry(rad, rad * 0.8, h, 6);
    g.translate(0, h / 2, 0);
    parts.push(part(g, (x, y) => (y > h - 0.02 ? '#4a1f2b' : col), mat([range(r, -0.4, 0.4), 0, range(r, -0.4, 0.4)], [range(r, -0.25, 0.25), 0, range(r, -0.25, 0.25)]), 0.08, r));
  }
  return parts;
}
function rock(r) {
  const s = range(r, 0.8, 2.6);
  return [part(jitterVerts(new THREE.DodecahedronGeometry(1, 0), 0.4, r() * 77), (x, y) => (y > s * 0.35 ? pick(r, ['#8aa07a', '#9c9284']) : '#857c70'), mat([0, s * 0.25, 0], [r(), r(), r()], [s, s * 0.6, s]), 0.08, r)];
}
function starfish(r) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = i / 10 * TAU, rr = i % 2 ? 0.1 : 0.3;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
  return [part(g, pick(r, ['#ff6b35', '#ff3e6c', '#ffb703']), mat([0, 0.08, 0], [-Math.PI / 2, r() * TAU, 0]))];
}

function tubes(r) {
  // clusters of tube coral: tall open pipes in cool colours
  const parts = [], col = pick(r, ['#70a1ff', '#a55eea', '#48dbfb', '#ff9ff3']), n = 4 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const h = range(r, 0.5, 1.6), rad = range(r, 0.08, 0.15);
    const g = new THREE.CylinderGeometry(rad * 1.2, rad, h, 6, 1, true);
    g.translate(0, h / 2, 0);
    parts.push(part(g, (x, y) => (y > h * 0.85 ? '#ffffff' : col), mat([range(r, -0.35, 0.35), 0, range(r, -0.35, 0.35)], [range(r, -0.3, 0.3), 0, range(r, -0.3, 0.3)]), 0.05, r));
  }
  return parts;
}
function urchin(r) {
  // a spiky dark sea urchin (sits among rocks and coral)
  const s = range(r, 0.6, 1);
  const parts = [part(new THREE.IcosahedronGeometry(0.16, 0), '#2a1f3d', mat([0, 0.12, 0], [0, 0, 0], [s, s * 0.8, s]))];
  for (let i = 0; i < 14; i++) {
    const a = r() * TAU, e = range(r, -0.2, 1.3);
    const g = new THREE.ConeGeometry(0.015, 0.4 * s, 3);
    g.translate(0, 0.2 * s, 0);
    parts.push(part(g, '#3b2a55', mat([0, 0.12, 0], [Math.cos(a) * (Math.PI / 2 - e), 0, Math.sin(a) * (Math.PI / 2 - e)])));
  }
  return parts;
}
function clam(r) {
  // giant clam: two wavy shells, slightly open, with a bright blue-purple mantle
  const s = range(r, 0.6, 1.1), lip = pick(r, ['#3ec1ff', '#7d5fff', '#1dd1a1']);
  const shell = (rot) => part(jitterVerts(new THREE.SphereGeometry(0.45, 7, 3, 0, Math.PI), 0.04, r() * 9), '#d8d0b8', mat([0, 0.2, 0], [0, 0, rot], [s, s * 0.7, s * 1.2]), 0.06, r);
  return [shell(-0.25), shell(Math.PI + 0.25), part(new THREE.BoxGeometry(0.05, 0.12, 0.85), lip, mat([0, 0.35 * s, 0], [0, 0, 0], [s, s, s * 1.1]))];
}

// ---------- swaying things (double-sided, weight in aSway) ----------
function weed(r, tall) {
  const parts = [], n = 2 + Math.floor(r() * 4), col = pick(r, WEED);
  for (let b = 0; b < n; b++) {
    const H = tall ? range(r, 4, 9) : range(r, 1, 2.6), segs = tall ? 6 : 4, w = tall ? 0.35 : 0.18;
    const ox = range(r, -0.5, 0.5), oz = range(r, -0.5, 0.5), rot = r() * TAU, bend = range(r, -0.4, 0.4);
    const pos = [];
    for (let s = 0; s < segs; s++) {
      const y0 = s / segs * H, y1 = (s + 1) / segs * H;
      const w0 = w * (1 - s / segs * 0.7), w1 = w * (1 - (s + 1) / segs * 0.7);
      const x0 = bend * (s / segs) ** 2, x1 = bend * ((s + 1) / segs) ** 2;
      pos.push(x0 - w0, y0, 0, x0 + w0, y0, 0, x1 - w1, y1, 0, x1 - w1, y1, 0, x0 + w0, y0, 0, x1 + w1, y1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const p = part(g, col, mat([ox, 0, oz], [0, rot, 0]), 0.12, r);
    addFloatAttr(p, 'aSway', (x, y) => clamp(y / 5, 0, 1.6));
    parts.push(p);
  }
  return parts;
}
// kelp: a long stalk up towards the light, with leaf blades along it
function kelp(r, H) {
  const pos = [], col = pick(r, ['#7a8f2a', '#8b7a2b', '#5f7d2a', '#9a9a35']);
  const segs = Math.max(4, Math.round(H / 1.6)), w = 0.07, bend = range(r, -0.6, 0.6);
  const xAt = (y) => bend * (y / H) ** 2;
  for (let s = 0; s < segs; s++) {
    const y0 = s / segs * H, y1 = (s + 1) / segs * H, x0 = xAt(y0), x1 = xAt(y1);
    pos.push(x0 - w, y0, 0, x0 + w, y0, 0, x1 - w, y1, 0, x1 - w, y1, 0, x0 + w, y0, 0, x1 + w, y1, 0);
    // long ribbon-like blades on alternating sides, streaming upwards with the current
    for (const side of [1, -1]) {
      const by = y0 + (side > 0 ? 0.25 : 0.75) * (y1 - y0), L = range(r, 1.1, 1.9), bw = 0.22;
      const bx = xAt(by), ang = range(r, 0.5, 0.9), tw = range(r, -0.5, 0.5);
      const mx = bx + side * Math.sin(ang) * L * 0.5, my = by + Math.cos(ang) * L * 0.5;
      const tip = [bx + side * Math.sin(ang) * L, by + Math.cos(ang) * L, tw];
      pos.push(bx, by - bw * 0.5, 0, mx + side * bw * 0.4, my - bw, tw * 0.5, mx - side * bw * 0.4, my + bw, tw * 0.5);
      pos.push(mx - side * bw * 0.4, my + bw, tw * 0.5, mx + side * bw * 0.4, my - bw, tw * 0.5, ...tip);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const p = part(g, col, mat([0, 0, 0], [0, r() * TAU, 0]), 0.1, r);
  addFloatAttr(p, 'aSway', (x, y) => clamp(y / 5, 0, 1.7));
  return [p];
}
// seagrass: a tuft of thin blades (meadows are made of many tufts)
function grassTuft(r) {
  const pos = [], n = 7 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const x = range(r, -0.5, 0.5), z = range(r, -0.5, 0.5), h = range(r, 0.35, 0.95), a = r() * TAU, lean = range(r, -0.15, 0.15);
    const dx = Math.cos(a) * 0.035, dz = Math.sin(a) * 0.035;
    pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lean, h, z + lean * 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const p = part(g, (cx, cy, cz, f) => ['#3fa34d', '#57b84a', '#2e8b57', '#6cc24a'][f % 4]);
  addFloatAttr(p, 'aSway', (x, y) => clamp(y * 0.5, 0, 0.5));
  return [p];
}

function fan(r) {
  const s = range(r, 0.9, 1.8);
  const g = new THREE.CircleGeometry(1, 9, 0, Math.PI);
  jitterVerts(g, 0.12, r() * 40);
  const p = part(g, pick(r, ['#a55eea', '#f368e0', '#ff6f91', '#ff9f43']), mat([0, 0, 0], [0, r() * TAU, 0], [s, s * 1.1, s]), 0.15, r);
  addFloatAttr(p, 'aSway', (x, y) => clamp(y / 2.5, 0, 1) * 0.6);
  return [p];
}
function anemone(r) {
  const parts = [], col = pick(r, ['#ff8fab', '#c77dff', '#ffd6a5']), n = 10;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, t = range(r, 0.2, 0.7), L = range(r, 0.4, 0.7);
    const g = new THREE.ConeGeometry(0.045, L, 3);
    g.translate(0, L / 2, 0);
    const p = part(g, col, mat([Math.cos(a) * 0.12, 0.05, Math.sin(a) * 0.12], [Math.sin(a) * t, 0, -Math.cos(a) * t]));
    addFloatAttr(p, 'aSway', (x, y) => clamp(y / 0.7, 0, 1) * 0.5);
    parts.push(p);
  }
  return parts;
}

// ---------- fish ----------
function fishGeometry() {
  // nose towards +z; tail weight in aSway for the wiggle
  const body = part(new THREE.SphereGeometry(1, 6, 4), (x, y) => (y < -0.02 ? '#ffffff' : '#e8e8e8'), mat([0, 0, 0], [0, 0, 0], [0.09, 0.18, 0.32]));
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 0, 0.16, -0.48, 0, -0.16, -0.48], 3));
  const g = merge([body, part(tail, '#ffffff')]);
  addFloatAttr(g, 'aSway', (x, y, z) => clamp(-z * 2.2, 0, 1.2));
  return g;
}

export function createFish(r, { schools: SCHOOLS = 7, minD = 60, maxD = 140 } = {}) {
  const PER = 14, COUNT = SCHOOLS * PER;
  const mesh = new THREE.InstancedMesh(fishGeometry(), makeMaterial({ sway: 0.1, swaySpeed: 14, side: THREE.DoubleSide }), COUNT);
  mesh.frustumCulled = false;
  const schools = [];
  const colors = ['#ffd32a', '#ff9f1a', '#18dcff', '#7d5fff', '#ff4d4d', '#32ff7e', '#fffa65'];
  const c = new THREE.Color();
  for (let s = 0; s < SCHOOLS; s++) {
    let x = 0, z = 0;
    for (let k = 0; k < 50; k++) {
      const a = r() * TAU, d = range(r, minD, maxD);
      x = Math.cos(a) * d; z = Math.sin(a) * d;
      if (reefAmount(x, z) > 0.5) break;
    }
    const school = { x, z, y: groundH(x, z) + range(r, 1.8, 3.5), rad: range(r, 5, 11), speed: range(r, 0.25, 0.5) * (r() < 0.5 ? -1 : 1), fish: [], scatter: new THREE.Vector3() };
    for (let i = 0; i < PER; i++) {
      school.fish.push({ off: new THREE.Vector3(range(r, -1.6, 1.6), range(r, -0.8, 0.8), range(r, -1.6, 1.6)), ph: r() * TAU, s: range(r, 0.8, 1.25) });
      mesh.setColorAt(s * PER + i, c.set(colors[s % colors.length]));
    }
    schools.push(school);
  }
  const o = new THREE.Object3D(), p = new THREE.Vector3(), q = new THREE.Vector3(), away = new THREE.Vector3();
  return {
    mesh,
    update(dt, t, dolphinPos) {
      let idx = 0;
      for (const sc of schools) {
        // the school darts away when the dolphin comes close
        const cx = sc.x + Math.cos(t * sc.speed) * sc.rad, cz = sc.z + Math.sin(t * sc.speed) * sc.rad;
        away.set(cx - dolphinPos.x, sc.y - dolphinPos.y, cz - dolphinPos.z);
        const d = away.length();
        if (d < 9 && d > 0.01) sc.scatter.lerp(away.multiplyScalar((9 - d) / d * 0.9), 1 - Math.exp(-6 * dt));
        else sc.scatter.multiplyScalar(Math.exp(-0.8 * dt));
        for (const f of sc.fish) {
          const tt = t * sc.speed + f.ph * 0.02;
          const wob = Math.sin(t * 1.3 + f.ph) * 0.4;
          p.set(sc.x + Math.cos(tt) * (sc.rad + f.off.x + wob), sc.y + f.off.y + Math.sin(t + f.ph) * 0.3, sc.z + Math.sin(tt) * (sc.rad + f.off.z)).add(sc.scatter);
          const tt2 = tt + 0.05 * Math.sign(sc.speed);
          q.set(sc.x + Math.cos(tt2) * (sc.rad + f.off.x + wob), p.y, sc.z + Math.sin(tt2) * (sc.rad + f.off.z)).add(sc.scatter);
          o.position.copy(p);
          o.lookAt(q);
          o.scale.setScalar(f.s);
          o.updateMatrix();
          mesh.setMatrixAt(idx++, o.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createReef() {
  const r = rng(1234);
  const cells = new Map();   // static, per grid cell
  const swayParts = [];
  const cellOf = (x, z) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    if (!cells.has(k)) cells.set(k, []);
    return cells.get(k);
  };
  const place = (list, parts, x, z, s = 1) => {
    const m = mat([x, groundH(x, z) - 0.1, z], [0, r() * TAU, 0], s);
    for (const g of parts) list.push(g.applyMatrix4(m));
  };

  const builders = [[brain, 3], [staghorn, 3], [table, 2], [sponges, 2], [rock, 2], [starfish, 1], [tubes, 2], [urchin, 1.5], [clam, 1]];
  const total = builders.reduce((a, b) => a + b[1], 0);
  const chooseBuilder = () => {
    let k = r() * total;
    for (const [fn, w] of builders) { if ((k -= w) < 0) return fn; }
    return brain;
  };

  // kelp forests where the reef shelf drops away into deeper water
  for (let k = 0, groves = 0; k < 400 && groves < 9; k++) {
    const a = r() * TAU, d = range(r, 90, 200), cx = Math.cos(a) * d, cz = Math.sin(a) * d, h = groundH(cx, cz);
    if (h > -9 || h < -16) continue;
    groves++;
    for (let i = 0; i < 26; i++) {
      const x = cx + range(r, -9, 9), z = cz + range(r, -9, 9), hh = groundH(x, z);
      if (hh > -6) continue;
      place(swayParts, kelp(r, -hh - range(r, 0.8, 3)), x, z);
    }
  }
  // seagrass meadows on the sandy lagoon floor
  for (let k = 0, patches = 0; k < 600 && patches < 30; k++) {
    const a = r() * TAU, d = range(r, 45, 110), cx = Math.cos(a) * d, cz = Math.sin(a) * d, h = groundH(cx, cz);
    if (h > -1.8 || h < -7 || islandT(cx, cz) < 1.04) continue;
    patches++;
    const n = 55 + Math.floor(r() * 35), rad = range(r, 3, 7);
    for (let i = 0; i < n; i++) {
      const ang = r() * TAU, dd = Math.sqrt(r()) * rad, x = cx + Math.cos(ang) * dd, z = cz + Math.sin(ang) * dd;
      if (groundH(x, z) > -1.5) continue;
      place(swayParts, grassTuft(r), x, z, range(r, 0.8, 1.4));
    }
  }

  for (let i = 0; i < 3200; i++) {
    const a = r() * TAU, d = range(r, 30, 230), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = groundH(x, z), reef = reefAmount(x, z);
    if (h > -1.6 || islandT(x, z) < 1.02) continue;              // keep clear of the beach
    const chance = reef * 0.9 + 0.06;
    if (r() > chance) continue;
    const roll = r();
    if (roll < 0.52) place(cellOf(x, z), chooseBuilder()(r), x, z);
    else if (roll < 0.82) place(swayParts, weed(r, h < -9), x, z);
    else if (roll < 0.92) place(swayParts, fan(r), x, z);
    else place(swayParts, anemone(r), x, z);
  }

  const group = new THREE.Group();
  group.name = 'reef';
  const staticMat = makeMaterial();
  for (const parts of cells.values()) {
    const m = new THREE.Mesh(merge(parts), staticMat);
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  const sway = new THREE.Mesh(merge(swayParts), makeMaterial({ sway: 0.55, swaySpeed: 1.2, side: THREE.DoubleSide }));
  sway.matrixAutoUpdate = false;
  group.add(sway);

  const fish = createFish(r);
  group.add(fish.mesh);
  return { group, update: fish.update };
}

// the builders, for dressing the other places of the map (places.js)
export const REEF_PARTS = { brain, staghorn, table, sponges, rock, starfish, tubes, urchin, clam, weed, kelp, grassTuft, fan, anemone };
