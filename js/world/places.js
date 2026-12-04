// The rest of the map beyond Palm Island: Turtle Cove, Lighthouse Rock, Arch Rock, the Blue Hole,
// the Old Shipwreck, the Sunken Ruins, the Kelp Forest and scattered life on the open sea floor.
// Each place is merged into a few meshes. Underwater places are hidden while the camera is far
// away (you couldn't see them through the water anyway), which keeps phones fast.
import * as THREE from '../../lib/three.module.min.js';
import { part, merge, mat, jitterVerts, addFloatAttr } from '../core/geometry.js';
import { makeMaterial } from './materials.js';
import { groundH, isleT, ISLES, ARCH, placeById, reefAmount, mapInfo } from './heights.js';
import { setColliders, trianglesOf } from './collision.js';
import { REEF_PARTS as R } from './reef.js';
import { ISLAND_PARTS as I } from './island.js';
import { createCharacter } from './characters.js';
import { rng, range, pick, TAU, clamp, lerp } from '../core/utils.js';

const CORAL_BUILDERS = [[R.brain, 3], [R.staghorn, 3], [R.table, 2], [R.sponges, 2], [R.rock, 2], [R.starfish, 1], [R.tubes, 2], [R.urchin, 1.5], [R.clam, 1]];
const STONE = ['#d8c7a0', '#cdb98f', '#c2ad82', '#e0d2ae'];
const WOOD = ['#6b4a33', '#5c3f2b', '#74513a', '#4e3626'];
const ROCKS = ['#a19785', '#8e8576', '#b3a996', '#7d7469'];

function pickWeighted(r, list) {
  const total = list.reduce((a, b) => a + b[1], 0);
  let k = r() * total;
  for (const [fn, w] of list) if ((k -= w) < 0) return fn;
  return list[0][0];
}

// A collection of parts for one place: static, swaying sea plants, swaying land plants.
export class Place {
  constructor(id, x, z, { far = 330, always = false } = {}) {
    this.id = id; this.x = x; this.z = z; this.far = far; this.always = always;
    this.solid = []; this.sea = []; this.veg = []; this.solid2 = [];
    this.rock = []; this.rock2 = [];   // like solid / solid2, but the dolphin can't swim through them
    this.group = new THREE.Group(); this.group.name = `place-${id}`;
    this.animate = [];
  }
  // put parts (built at the origin) on the ground at x, z
  put(list, parts, x, z, { rot = 0, s = 1, dy = 0, y, sway = 0, tilt } = {}) {
    const m = mat([x, (y ?? groundH(x, z)) + dy, z], tilt ? [tilt[0], rot, tilt[1]] : [0, rot, 0], s);
    for (const g of parts) {
      if (sway) addFloatAttr(g, 'aSway', (px, py) => clamp(py / sway, 0, 1));
      list.push(g.applyMatrix4(m));
    }
  }
}

// ---------- island dressing ----------
export function dressIsland(P, isle, r, { palms = 10, bushes = 14, flowers = 20, grass = 150, rocks = 10 }) {
  const spot = (maxT) => {
    for (let k = 0; k < 40; k++) {
      const a = r() * TAU, d = Math.sqrt(r()) * isle.r * 1.1, x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
      if (isleT(isle, x, z) < maxT) return [x, z];
    }
    return null;
  };
  for (let i = 0, n = 0; i < 300 && n < palms; i++) {
    const s = spot(0.93); if (!s) continue;
    if (groundH(...s) < 1.2) continue;
    P.put(P.veg, I.palm(r, range(r, 5.5, 8.5)).parts, s[0], s[1], { s: range(r, 0.85, 1.15), dy: -0.2, sway: 9 }); n++;
  }
  for (let i = 0; i < bushes; i++) { const s = spot(0.86); if (s && groundH(...s) > 1.6) P.put(P.veg, I.bush(r), s[0], s[1], { rot: r() * TAU, s: range(r, 0.7, 1.3), dy: -0.2, sway: 9 }); }
  for (let i = 0; i < flowers; i++) { const s = spot(0.84); if (s && groundH(...s) > 1.7) P.put(P.veg, I.flowerBush(r), s[0], s[1], { rot: r() * TAU, s: range(r, 0.6, 1), dy: -0.15, sway: 9 }); }
  for (let i = 0; i < grass; i++) { const s = spot(0.88); if (s && groundH(...s) > 1.5) P.put(P.veg, I.grass(r), s[0], s[1], { rot: r() * TAU, s: range(r, 0.8, 1.4), dy: -0.05, sway: 9 }); }
  for (let i = 0; i < rocks; i++) {
    const s = spot(1.15); if (!s) continue;
    const sc = range(r, 0.6, 2.2);
    P.put(P.rock, [part(jitterVerts(new THREE.DodecahedronGeometry(1, 0), 0.35, r() * 99), pick(r, ROCKS), mat([0, sc * 0.3, 0], [r(), r(), r()], [sc, sc * 0.7, sc]), 0.06, r)], s[0], s[1], { dy: -0.3 });
  }
}

// corals, weeds and sea fans on a reef around (cx, cz)
export function reefAround(P, r, cx, cz, rMin, rMax, tries, { minDepth = 1.6, maxDepth = 30, density = 1 } = {}) {
  for (let i = 0; i < tries; i++) {
    const a = r() * TAU, d = range(r, rMin, rMax), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const h = groundH(x, z);
    if (h > -minDepth || h < -maxDepth) continue;
    if (r() > (reefAmount(x, z) * 0.9 + 0.08) * density) continue;
    const roll = r();
    if (roll < 0.52) P.put(P.solid, pickWeighted(r, CORAL_BUILDERS)(r), x, z, { rot: r() * TAU, dy: -0.1 });
    else if (roll < 0.82) P.put(P.sea, R.weed(r, h < -9), x, z, { rot: r() * TAU, dy: -0.1 });
    else if (roll < 0.92) P.put(P.sea, R.fan(r), x, z, { rot: r() * TAU, dy: -0.1 });
    else P.put(P.sea, R.anemone(r), x, z, { rot: r() * TAU, dy: -0.1 });
  }
}
export function seagrass(P, r, cx, cz, rad, n) {
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (groundH(x, z) > -1.5) continue;
    P.put(P.sea, R.grassTuft(r), x, z, { rot: r() * TAU, s: range(r, 0.8, 1.4) });
  }
}

// ---------- Turtle Cove ----------
export function turtleCove(r, isle = ISLES[0], id = 'cove') {
  const P = new Place(id, isle.x, isle.z, { always: true });
  dressIsland(P, isle, r, { palms: 14, bushes: 16, flowers: 26, grass: 170, rocks: 12 });
  if (groundH(isle.x - 6, isle.z - 10) > 1.6) P.put(P.rock, I.hut(), isle.x - 6, isle.z - 10, { rot: 2.4 });
  const W = P.water = new Place(`${id}-reef`, isle.x, isle.z);
  reefAround(W, r, isle.x, isle.z, isle.r * 1.1, isle.r * 2.9, 1000);
  const L = isle.lagoon;
  seagrass(W, r, L.x, L.z, L.r * 0.8, 220);
  // a family of turtles paddling round the cove
  const loops = [[L.x, L.z, 7, -2.6, 0.18], [isle.x + 52, isle.z - 10, 16, -4.5, -0.12], [isle.x - 20, isle.z + 50, 13, -4, 0.14]];
  for (const [x, z, rad, y, w] of loops) {
    const ch = createCharacter('turtle', { scale: range(r, 0.9, 1.3) });
    P.group.add(ch.mesh);
    const a0 = r() * TAU, p = { x: 0, y, z: 0, yaw: 0, pitch: 0 };
    P.animate.push((dt, t) => {
      const a = a0 + t * w;
      p.x = x + Math.cos(a) * rad; p.z = z + Math.sin(a) * rad;
      p.y = Math.max(y + Math.sin(t * 0.4 + a0) * 0.6, groundH(p.x, p.z) + 1);
      p.yaw = Math.atan2(-Math.sin(a) * Math.sign(w), Math.cos(a) * Math.sign(w));
      ch.update(dt, p, 1.2);
    });
  }
  return P;
}

// ---------- Lighthouse Rock ----------
export function lighthouse(r, isle = ISLES[1], id = 'lighthouse') {
  const P = new Place(id, isle.x, isle.z, { always: true });
  // highest point of the rock
  let top = [isle.x, isle.z, -99];
  for (let x = isle.x - 10; x <= isle.x + 10; x++) for (let z = isle.z - 10; z <= isle.z + 10; z++) {
    const h = groundH(x, z); if (h > top[2]) top = [x, z, h];
  }
  const [lx, lz, ly] = top, tower = [];
  const H = 13, segs = 6;
  for (let i = 0; i < segs; i++) {
    const r0 = lerp(1.9, 1.25, i / segs), r1 = lerp(1.9, 1.25, (i + 1) / segs), h = H / segs;
    tower.push(part(new THREE.CylinderGeometry(r1, r0, h, 10), i % 2 ? '#e8463d' : '#fbfbf6', mat([0, i * h + h / 2, 0])));
  }
  tower.push(part(new THREE.CylinderGeometry(2.3, 2.3, 0.3, 12), '#3b3f46', mat([0, H + 0.15, 0])));              // gallery
  for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; tower.push(part(new THREE.BoxGeometry(0.08, 0.8, 0.08), '#3b3f46', mat([Math.cos(a) * 2.2, H + 0.7, Math.sin(a) * 2.2]))); }
  tower.push(part(new THREE.CylinderGeometry(1.0, 1.0, 1.7, 8), '#ffe9a6', mat([0, H + 1.15, 0])));               // lantern
  tower.push(part(new THREE.ConeGeometry(1.35, 1.3, 8), '#c8382f', mat([0, H + 2.65, 0])));                       // roof
  tower.push(part(new THREE.BoxGeometry(0.5, 1.1, 0.12), '#5a3a26', mat([0, 0.55, 1.62])));                       // door
  P.put(P.rock, tower, lx, lz, { y: ly - 0.3 });
  // keeper's hut next to it
  const hut = [part(new THREE.BoxGeometry(3.2, 2.2, 2.6), '#f3eee0', mat([0, 1.1, 0])), part(new THREE.ConeGeometry(2.6, 1.3, 4), '#c8382f', mat([0, 2.85, 0], [0, Math.PI / 4, 0], [1.2, 1, 1]))];
  P.put(P.rock, hut, lx - 4.5, lz + 2.5, { rot: 0.4, dy: -0.2 });
  // the light: a soft glow and a slow sweeping beam
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff2b3', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  glow.position.set(lx, ly + H + 1.15, lz);
  const beamGeo = new THREE.ConeGeometry(3.2, 40, 10, 1, true);
  beamGeo.translate(0, -20, 0); beamGeo.rotateZ(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#fff4c4', transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  beam.position.copy(glow.position);
  P.group.add(glow, beam);
  P.animate.push((dt, t) => { beam.rotation.y = t * 0.6; glow.material.opacity = 0.42 + Math.sin(t * 2) * 0.1; });
  // a few tough plants on the rock and a reef below
  for (let i = 0; i < 60; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * isle.r, x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    if (groundH(x, z) > 2 && Math.hypot(x - lx, z - lz) > 2.5) P.put(P.veg, r() < 0.8 ? I.grass(r) : I.bush(r), x, z, { rot: r() * TAU, s: range(r, 0.6, 1), dy: -0.1, sway: 9 });
  }
  reefAround(P.water = new Place(`${id}-reef`, isle.x, isle.z), r, isle.x, isle.z, isle.r * 1.1, isle.r * 2.8, 700);
  return P;
}

// ---------- Arch Rock ----------
export function archRock(r, a = ISLES[2], b = ISLES[3], arch = ARCH, id = 'arch') {
  const P = new Place(id, arch.x, arch.z, { always: true });
  const ya = groundH(a.x, a.z), yb = groundH(b.x, b.z);
  const parts = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const u = i / N, x = lerp(a.x, b.x, u), z = lerp(a.z, b.z, u) + Math.sin(u * 7) * 0.5;
    const base = lerp(ya, yb, u) - 1.5;
    const y = base + Math.sin(u * Math.PI) * (arch.top - base + 1.5);
    const s = lerp(3.2, 2.2, Math.sin(u * Math.PI));
    parts.push(part(jitterVerts(new THREE.DodecahedronGeometry(1, 0), 0.3, i * 7 + 1), pick(r, ROCKS), mat([x, y, z], [r(), r(), r()], [s * 1.1, s, s * 1.3]), 0.06, r));
  }
  // some smaller boulders and gulls' perches around the stacks
  for (let i = 0; i < 18; i++) {
    const isle = i % 2 ? a : b, ang = r() * TAU, d = range(r, 4, 12), x = isle.x + Math.cos(ang) * d, z = isle.z + Math.sin(ang) * d;
    const s = range(r, 0.8, 2.4);
    parts.push(part(jitterVerts(new THREE.DodecahedronGeometry(1, 0), 0.35, i + 50), pick(r, ROCKS), mat([x, groundH(x, z) + s * 0.2, z], [r(), r(), r()], [s, s * 0.8, s]), 0.06, r));
  }
  P.rock.push(...parts);
  for (const isle of [a, b]) {
    for (let i = 0; i < 25; i++) {
      const ang = r() * TAU, d = Math.sqrt(r()) * isle.r, x = isle.x + Math.cos(ang) * d, z = isle.z + Math.sin(ang) * d;
      if (groundH(x, z) > 3) P.put(P.veg, I.grass(r), x, z, { rot: r() * TAU, dy: -0.1, sway: 9 });
    }
  }
  reefAround(P.water = new Place(`${id}-reef`, arch.x, arch.z), r, arch.x, arch.z, 8, 40, 600);
  return P;
}

// ---------- The Blue Hole ----------
export function blueHole(r, pl = placeById('hole'), id = 'hole') {
  const P = new Place(id, pl.x, pl.z);
  reefAround(P, r, pl.x, pl.z, 24, 48, 1300, { maxDepth: 20 });
  // down in the dark: glowing anemones and a giant clam
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU, d = range(r, 2, 16), x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    P.put(P.sea, R.anemone(r), x, z, { rot: r() * TAU, s: range(r, 1, 1.6), dy: -0.1 });
  }
  P.put(P.rock, R.clam(r), pl.x + 3, pl.z - 2, { s: 3.2, dy: -0.3 });
  // a thin wall of sponges clinging to the walls
  for (let i = 0; i < 40; i++) {
    const a = r() * TAU, d = range(r, 18, 24), x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    P.put(P.solid, R.sponges(r), x, z, { rot: r() * TAU, s: range(r, 0.6, 1) });
  }
  return P;
}

// ---------- Old Shipwreck ----------
export function hullGeometry(L, W, D) {
  // a U-shaped hull lofted along z, open at the top; bow at +z
  const stations = 9, ring = 7, rings = [];
  for (let i = 0; i <= stations; i++) {
    const u = i / stations, z = (u - 0.5) * L;
    const w = W * Math.pow(Math.sin(Math.PI * clamp(u * 0.95 + 0.04, 0, 1)), 0.55);
    const d = D * (0.75 + 0.25 * Math.sin(Math.PI * u));
    const pts = [];
    for (let k = 0; k <= ring; k++) {
      const a = Math.PI + k / ring * Math.PI;          // from deck edge (left), under, to deck edge (right)
      pts.push([Math.cos(a) * w, Math.sin(a) * d + D * 0.25 * (1 - Math.abs(Math.cos(a))) * 0, z]);
    }
    rings.push(pts);
  }
  const pos = [];
  for (let i = 0; i < stations; i++) for (let k = 0; k < ring; k++) {
    const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k], d = rings[i + 1][k + 1];
    pos.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
export function shipwreck(r, pl = placeById('wreck'), id = 'wreck') {
  const P = new Place(id, pl.x, pl.z);
  const ship = [];
  const wood = (x, y, z, f) => (f % 9 === 0 ? '#4f7a4a' : WOOD[f % WOOD.length]);   // with patches of algae
  ship.push(part(hullGeometry(20, 3.4, 3.4), wood, null, 0.1, r));
  // deck planks with gaps, ribs showing through
  for (let z = -8; z < 7; z += 1.1) if (r() < 0.7) ship.push(part(new THREE.BoxGeometry(6.2 * (1 - Math.abs(z) / 13), 0.12, 0.9), pick(r, WOOD), mat([0, 0.15, z], [0, 0, range(r, -0.06, 0.06)])));
  for (let z = -7; z < 8; z += 2.2) ship.push(part(new THREE.TorusGeometry(3.1 * (1 - Math.abs(z) / 14), 0.13, 4, 8, Math.PI), '#3e2b1f', mat([0, 0.1, z], [0, 0, Math.PI])));
  // cabin at the stern, broken mast stump and the bowsprit
  ship.push(part(new THREE.BoxGeometry(4.2, 2, 3.2), pick(r, WOOD), mat([0, 1.1, -7.2])));
  ship.push(part(new THREE.BoxGeometry(4.6, 0.2, 3.6), '#3e2b1f', mat([0, 2.15, -7.2], [0.1, 0, 0])));
  ship.push(part(new THREE.CylinderGeometry(0.28, 0.34, 5, 6), '#5a3e2a', mat([0, 2.6, 1.5], [0.12, 0, 0.18])));
  ship.push(part(new THREE.CylinderGeometry(0.12, 0.22, 6, 5), '#5a3e2a', mat([0, 1.6, 11.2], [1.15, 0, 0])));
  const y0 = groundH(pl.x, pl.z) + 1.3;
  P.put(P.rock2, ship, pl.x, pl.z, { y: y0, rot: 0.6, tilt: [0.08, 0.38] });
  // the fallen main mast with its yard, lying on the sand
  const mast = [part(new THREE.CylinderGeometry(0.25, 0.3, 14, 6), '#5a3e2a', mat([0, 0, 0], [0, 0, Math.PI / 2])),
    part(new THREE.CylinderGeometry(0.14, 0.14, 7, 5), '#5a3e2a', mat([2, 0.1, 0], [Math.PI / 2, 0, 0])),
    part(new THREE.PlaneGeometry(5, 4, 2, 2), '#e8dcc0', mat([1.5, 0.3, 0.5], [-Math.PI / 2 + 0.2, 0, 0.3]))];
  P.put(P.rock2, mast, pl.x + 9, pl.z - 5, { rot: 1.9, dy: 0.25 });
  // cargo spilled around: crates, barrels and an anchor
  for (let i = 0; i < 12; i++) {
    const a = r() * TAU, d = range(r, 6, 16), x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    const crate = r() < 0.5;
    const g = crate ? part(new THREE.BoxGeometry(1, 1, 1), (cx, cy, cz, f) => (f % 4 ? '#8a6a45' : '#6f5236'), mat([0, 0.4, 0], [r(), r() * 3, r() * 0.4]), 0.08, r)
      : part(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 8), (cx, cy) => (Math.abs(cy) > 0.3 ? '#3b3b3b' : '#7a5a3a'), mat([0, 0.4, 0], [Math.PI / 2 * (r() < 0.6 ? 1 : 0), r() * 3, 0]));
    P.put(P.rock, [g], x, z, { s: range(r, 0.8, 1.3) });
  }
  const anchor = [part(new THREE.BoxGeometry(0.3, 3, 0.3), '#4a4f55', mat([0, 1.5, 0])), part(new THREE.TorusGeometry(1.2, 0.15, 4, 10, Math.PI), '#4a4f55', mat([0, 0.4, 0], [0, 0, Math.PI])), part(new THREE.TorusGeometry(0.35, 0.08, 4, 8), '#4a4f55', mat([0, 3.2, 0]))];
  P.put(P.rock, anchor, pl.x - 11, pl.z + 6, { tilt: [0.3, 1.2], rot: 0.5 });
  // life has moved in
  reefAround(P, r, pl.x, pl.z, 2, 30, 500, { maxDepth: 40, density: 2.5 });
  return P;
}

// ---------- Sunken Ruins ----------
function column(r, h, broken) {
  const parts = [part(new THREE.BoxGeometry(1.6, 0.4, 1.6), pick(r, STONE), mat([0, 0.2, 0]))];
  const segs = Math.max(1, Math.round(h / 1.4));
  for (let i = 0; i < segs; i++) {
    const g = new THREE.CylinderGeometry(0.55, 0.6, h / segs, 8);
    parts.push(part(g, (cx, cy, cz, f) => (f % 7 === 0 ? '#7fa36b' : pick(r, STONE)), mat([range(r, -0.04, 0.04), 0.4 + (i + 0.5) * h / segs, 0], [0, i * 0.3, 0]), 0.05, r));
  }
  if (!broken) parts.push(part(new THREE.BoxGeometry(1.5, 0.45, 1.5), pick(r, STONE), mat([0, 0.4 + h + 0.22, 0])));
  return parts;
}
export function sunkenRuins(r, pl = placeById('ruins'), id = 'ruins') {
  const P = new Place(id, pl.x, pl.z);
  const y = groundH(pl.x, pl.z);
  // a tiled floor with missing stones
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    if (Math.hypot(i, j) > 5.3 || r() < 0.18) continue;
    P.put(P.rock, [part(new THREE.BoxGeometry(2.3, 0.4, 2.3), pick(r, STONE), mat([0, 0, 0], [range(r, -0.05, 0.05), 0, range(r, -0.05, 0.05)]), 0.05, r)], pl.x + i * 2.4, pl.z + j * 2.4, { y: y + 0.1 });
  }
  // a ring of columns, some broken, one fallen
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * TAU, x = pl.x + Math.cos(a) * 11, z = pl.z + Math.sin(a) * 11;
    if (k === 3) { P.put(P.rock, column(r, 6, true), x + 1, z + 3, { y: y + 0.8, tilt: [Math.PI / 2, 0], rot: a }); continue; }
    const broken = r() < 0.45;
    P.put(P.rock, column(r, broken ? range(r, 1.5, 4) : 6.5, broken), x, z, { y: y + 0.25 });
  }
  // the gateway, facing the open sea
  const gate = [...column(r, 7.5, true).map((g) => g.applyMatrix4(mat([-3, 0, 0]))), ...column(r, 7.5, true).map((g) => g.applyMatrix4(mat([3, 0, 0]))),
    part(new THREE.BoxGeometry(8.4, 1.1, 1.6), pick(r, STONE), mat([0, 8.5, 0]))];
  P.put(P.rock, gate, pl.x + 20, pl.z - 4, { y: groundH(pl.x + 20, pl.z - 4) - 0.2, rot: Math.PI / 2 - 0.2 });
  // steps up to a pedestal with a big stone head
  for (let s = 0; s < 3; s++) P.put(P.rock, [part(new THREE.BoxGeometry(6 - s * 1.5, 0.5, 6 - s * 1.5), pick(r, STONE), mat([0, 0.25 + s * 0.5, 0]))], pl.x, pl.z, { y: y + 0.2 });
  const head = [
    part(jitterVerts(new THREE.IcosahedronGeometry(1.6, 1), 0.08, 3), '#c9b58a', mat([0, 1.9, 0], [0, 0, 0], [1, 1.25, 1])),
    part(new THREE.BoxGeometry(0.5, 0.9, 0.6), '#bfa97c', mat([0, 1.9, 1.5])),                          // nose
    part(new THREE.BoxGeometry(1.5, 0.2, 0.3), '#8f7d58', mat([0, 1.2, 1.35])),                         // mouth
    part(new THREE.BoxGeometry(0.5, 0.25, 0.3), '#8f7d58', mat([-0.6, 2.5, 1.35])), part(new THREE.BoxGeometry(0.5, 0.25, 0.3), '#8f7d58', mat([0.6, 2.5, 1.35])),
    part(new THREE.BoxGeometry(3.6, 0.5, 3), '#7fa36b', mat([0, 3.6, -0.2], [0.1, 0, 0])),               // mossy brow
  ];
  P.put(P.rock, head, pl.x, pl.z, { y: y + 1.6, rot: -0.6, tilt: [0.12, 0.08] });
  // scattered blocks
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU, d = range(r, 8, 26), x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    P.put(P.rock, [part(new THREE.BoxGeometry(range(r, 0.8, 2), range(r, 0.6, 1.2), range(r, 0.8, 1.6)), pick(r, STONE), mat([0, 0.3, 0], [range(r, -0.3, 0.3), r() * 3, range(r, -0.3, 0.3)]), 0.05, r)], x, z);
  }
  reefAround(P, r, pl.x, pl.z, 6, 40, 700, { maxDepth: 30, density: 1.6 });
  return P;
}

// ---------- Kelp Forest ----------
export function kelpForest(r, pl = placeById('kelp'), id = 'kelp') {
  const P = new Place(id, pl.x, pl.z);
  for (let i = 0; i < 190; i++) {
    const a = r() * TAU, d = Math.pow(r(), 0.7) * 58, x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    const h = groundH(x, z);
    if (h > -8) continue;
    P.put(P.sea, R.kelp(r, -h - range(r, 0.6, 4)), x, z, { dy: -0.1 });
  }
  for (let i = 0; i < 40; i++) {
    const a = r() * TAU, d = r() * 60, x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    if (r() < 0.5) P.put(P.rock, R.rock(r), x, z, { rot: r() * TAU, dy: -0.2 });
    else P.put(P.sea, R.weed(r, false), x, z, { rot: r() * TAU });
  }
  return P;
}

// ---------- the open sea floor between places ----------
export function openSea(r, { n = 2200, from = 230, to = 560, avoid = null } = {}) {
  const cells = new Map();
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = range(r, from, to), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = groundH(x, z);
    if (h > -6 || avoid?.(x, z)) continue;
    const key = `${Math.round(x / 200)},${Math.round(z / 200)}`;
    if (!cells.has(key)) cells.set(key, new Place(`sea-${key}`, Math.round(x / 200) * 200, Math.round(z / 200) * 200, { far: 300 }));
    const P = cells.get(key), roll = r();
    if (roll < 0.35) P.put(P.rock, R.rock(r), x, z, { rot: r() * TAU, dy: -0.2 });
    else if (roll < 0.6) P.put(P.sea, R.weed(r, r() < 0.4), x, z, { rot: r() * TAU });
    else if (roll < 0.7) P.put(P.solid, R.starfish(r), x, z, { rot: r() * TAU });
    else if (roll < 0.78) P.put(P.solid, R.sponges(r), x, z, { rot: r() * TAU });
    else P.put(P.sea, R.grassTuft(r), x, z, { rot: r() * TAU, s: range(r, 1, 1.6) });
  }
  return [...cells.values()];
}

export function createPlaces() {
  const r = rng(2024);
  return finishPlaces([turtleCove(r), lighthouse(r), archRock(r), blueHole(r), shipwreck(r), sunkenRuins(r), kelpForest(r), ...openSea(r)]);
}

// Merge each place's parts into a few meshes; far-away underwater places are hidden.
export function finishPlaces(places) {
  // islands are seen from afar; the reefs around them only when you're near
  for (const P of [...places]) if (P.water) places.push(P.water);
  const solid = makeMaterial(), solid2 = makeMaterial({ side: THREE.DoubleSide });
  const sea = makeMaterial({ sway: 0.55, swaySpeed: 1.2, side: THREE.DoubleSide });
  const veg = makeMaterial({ sway: 0.18, swaySpeed: 1.1, side: THREE.DoubleSide });
  const group = new THREE.Group();
  group.name = 'places';
  // rocks and structures are solid (for the map that's active while they're built)
  const tris = [];
  for (const P of places) trianglesOf([...P.rock, ...P.rock2], tris);
  setColliders(mapInfo().id, tris);
  for (const P of places) {
    P.solid.push(...P.rock); P.solid2.push(...P.rock2);
    for (const [list, m] of [[P.solid, solid], [P.solid2, solid2], [P.sea, sea], [P.veg, veg]]) {
      if (!list.length) continue;
      if (m === sea || m === veg) for (const g of list) if (!g.attributes.aSway) addFloatAttr(g, 'aSway', () => 0);
      const mesh = new THREE.Mesh(merge(list), m);
      mesh.matrixAutoUpdate = false;
      P.group.add(mesh);
    }
    P.solid = P.sea = P.veg = P.solid2 = P.rock = P.rock2 = null;
    group.add(P.group);
  }
  return {
    group, places,
    update(dt, t, camera) {
      const cx = camera.position.x, cz = camera.position.z;
      for (const P of places) {
        const near = P.always || Math.hypot(P.x - cx, P.z - cz) < P.far;
        P.group.visible = near;
        if (near) for (const fn of P.animate) fn(dt, t);
      }
    },
  };
}
