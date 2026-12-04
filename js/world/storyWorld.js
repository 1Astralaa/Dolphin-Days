// Coral Atoll's scenery (Story mode's map): palms and huts on the little islands, coral all along
// the inside of the reef rim, the Home Reef, the Coral Garden, the Kelp Grove, Rio's Cave (a rocky
// tunnel to swim through), the Old Wreck outside the east pass and fish everywhere.
// Built the first time Story mode is played (with the story map active, so everything sits on
// the atoll's sea floor).
import * as THREE from '../../lib/three.module.min.js';
import { part, mat, jitterVerts } from '../core/geometry.js';
import { groundH } from './heights.js';
import { ATOLL, ATOLL_ISLES } from './storyMap.js';
import { createTerrain, atollDetail } from './terrain.js';
import { Place, dressIsland, reefAround, seagrass, hullGeometry, finishPlaces } from './places.js';
import { REEF_PARTS as R, createFish } from './reef.js';
import { ISLAND_PARTS as I } from './island.js';
import { rng, range, pick, TAU } from '../core/utils.js';

const ROCKS = ['#a19785', '#8e8576', '#b3a996', '#7d7469'];
const WOOD = ['#6b4a33', '#5c3f2b', '#74513a', '#4e3626'];
const rockPart = (r, x, y, z, s, seed) => part(jitterVerts(new THREE.DodecahedronGeometry(1, 0), 0.32, seed), pick(r, ROCKS), mat([x, y, z], [r(), r(), r()], [s * 1.15, s, s * 1.2]), 0.06, r);

// Coral spread over a big area goes into a grid of places, so far-off patches can be hidden.
class GridPlace {
  constructor(id, size, far) { this.id = id; this.size = size; this.far = far; this.cells = new Map(); this.solid = 'solid'; this.sea = 'sea'; this.veg = 'veg'; this.solid2 = 'solid2'; this.rock = 'rock'; this.rock2 = 'rock2'; }
  put(list, parts, x, z, o) {
    const k = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    if (!this.cells.has(k)) {
      const [i, j] = k.split(',').map(Number);
      this.cells.set(k, new Place(`${this.id}-${k}`, (i + 0.5) * this.size, (j + 0.5) * this.size, { far: this.far }));
    }
    const c = this.cells.get(k);
    c.put(c[list], parts, x, z, o);
  }
  get places() { return [...this.cells.values()]; }
}

// Rio's Cave: a rocky tunnel lying along `axis` (radians) — you swim straight through it
export const CAVE = { ...ATOLL.cave, axis: 0.5, len: 16, y: -5.6, rad: 4.2 };
function cave(r) {
  const P = new Place('cave', CAVE.x, CAVE.z, { far: 220 });
  const ax = Math.cos(CAVE.axis), az = Math.sin(CAVE.axis);   // along the tunnel
  const px = -az, pz = ax;                                     // across it
  const parts = [];
  for (let u = -CAVE.len / 2; u <= CAVE.len / 2; u += 1.6) {
    for (let k = 0; k <= 8; k++) {
      const ang = k / 8 * Math.PI;                             // over the top, side to side
      const side = Math.cos(ang) * CAVE.rad, up = Math.sin(ang) * CAVE.rad;
      const x = CAVE.x + ax * u + px * side, z = CAVE.z + az * u + pz * side;
      const s = range(r, 1.3, 1.9);
      parts.push(rockPart(r, x, CAVE.y + up + 0.4, z, s, u * 13 + k));
    }
    // walls down to the floor
    for (const sgn of [-1, 1]) {
      const x = CAVE.x + ax * u + px * sgn * (CAVE.rad + 0.3), z = CAVE.z + az * u + pz * sgn * (CAVE.rad + 0.3);
      parts.push(rockPart(r, x, (groundH(x, z) + CAVE.y) / 2, z, range(r, 1.6, 2.2), u * 7 + sgn));
    }
  }
  P.rock.push(...parts);
  // glowing anemones at both mouths and sponges on the walls
  for (const end of [-1, 1]) for (let i = 0; i < 7; i++) {
    const x = CAVE.x + ax * end * (CAVE.len / 2 + range(r, 0, 3)) + px * range(r, -4, 4), z = CAVE.z + az * end * (CAVE.len / 2 + range(r, 0, 3)) + pz * range(r, -4, 4);
    P.put(P.sea, R.anemone(r), x, z, { rot: r() * TAU, s: range(r, 1, 1.5), dy: -0.1 });
  }
  reefAround(P, r, CAVE.x, CAVE.z, 9, 22, 260, { density: 1.4 });
  return P;
}

function wreck(r) {
  const pl = ATOLL.wreck, P = new Place('wreck', pl.x, pl.z, { far: 260 });
  const ship = [];
  const wood = (x, y, z, f) => (f % 9 === 0 ? '#4f7a4a' : WOOD[f % WOOD.length]);
  ship.push(part(hullGeometry(18, 3.2, 3.2), wood, null, 0.1, r));
  for (let z = -7; z < 6; z += 1.1) if (r() < 0.7) ship.push(part(new THREE.BoxGeometry(5.8 * (1 - Math.abs(z) / 12), 0.12, 0.9), pick(r, WOOD), mat([0, 0.15, z])));
  ship.push(part(new THREE.BoxGeometry(3.8, 1.8, 3), pick(r, WOOD), mat([0, 1, -6.4])));
  ship.push(part(new THREE.CylinderGeometry(0.26, 0.32, 6, 6), '#5a3e2a', mat([0, 3, 1.5], [0.1, 0, 0.2])));
  P.put(P.rock2, ship, pl.x, pl.z, { y: groundH(pl.x, pl.z) + 1.2, rot: 2.2, tilt: [0.1, -0.35] });
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = range(r, 6, 14), x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    P.put(P.rock, [part(new THREE.BoxGeometry(1, 1, 1), (cx, cy, cz, f) => (f % 4 ? '#8a6a45' : '#6f5236'), mat([0, 0.4, 0], [r(), r() * 3, r() * 0.4]), 0.08, r)], x, z, { s: range(r, 0.8, 1.3) });
  }
  reefAround(P, r, pl.x, pl.z, 3, 26, 360, { maxDepth: 40, density: 2.5 });
  return P;
}

function kelpGrove(r) {
  const pl = ATOLL.kelp, P = new Place('kelp', pl.x, pl.z, { far: 220 });
  for (let i = 0; i < 120; i++) {
    const a = r() * TAU, d = Math.pow(r(), 0.7) * 24, x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    const h = groundH(x, z);
    if (h > -6) continue;
    P.put(P.sea, R.kelp(r, -h - range(r, 0.8, 3)), x, z, { dy: -0.1 });
  }
  for (let i = 0; i < 25; i++) {
    const a = r() * TAU, d = r() * 26, x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d;
    if (r() < 0.5) P.put(P.rock, R.rock(r), x, z, { rot: r() * TAU, dy: -0.2 });
    else P.put(P.sea, R.weed(r, true), x, z, { rot: r() * TAU });
  }
  return P;
}

function islands(r) {
  const out = [];
  for (const isle of ATOLL_ISLES) {
    const P = new Place(`isle-${isle.id}`, isle.x, isle.z, { always: true });
    if (isle.rocky) {
      for (let i = 0; i < 16; i++) {
        const a = r() * TAU, d = range(r, 2, isle.r * 1.3), x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
        P.rock.push(rockPart(r, x, groundH(x, z) + 0.4, z, range(r, 1, 2.6), i + isle.r));
      }
      for (let i = 0; i < 40; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * isle.r, x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
        if (groundH(x, z) > 2) P.put(P.veg, I.grass(r), x, z, { rot: r() * TAU, dy: -0.1, sway: 9 });
      }
    } else {
      const big = isle.id === 'palmkey';
      dressIsland(P, isle, r, { palms: big ? 12 : 4, bushes: big ? 12 : 4, flowers: big ? 18 : 6, grass: big ? 140 : 50, rocks: big ? 8 : 4 });
      if (big) P.put(P.rock, I.hut(), isle.x + 4, isle.z + 3, { rot: 0.4 });
    }
    out.push(P);
  }
  return out;
}

export function createStoryWorld() {
  const r = rng(77);
  const group = new THREE.Group();
  group.name = 'story-world';
  group.add(createTerrain({ TILE: 50, INNER: 250, FAR: 1000, BLOCK: 150, BIG: 250, detail: atollDetail }));

  const reef = new GridPlace('reef', 40, 110);
  reefAround(reef, r, 0, 0, 40, 112, 2600, { density: 1 });            // all round the inside of the rim
  reefAround(reef, r, ATOLL.home.x, ATOLL.home.z, 0, 26, 420, { density: 1.3 });
  const garden = new Place('garden', ATOLL.garden.x, ATOLL.garden.z, { far: 140 });
  reefAround(garden, r, ATOLL.garden.x, ATOLL.garden.z, 0, 30, 480, { density: 2 });
  const meadow = new GridPlace('meadow', 40, 100);
  for (let k = 0; k < 14; k++) { const a = r() * TAU, d = range(r, 10, 70); seagrass(meadow, r, Math.cos(a) * d, Math.sin(a) * d, range(r, 3, 7), 60); }
  const outside = new GridPlace('outside', 60, 130);
  for (let i = 0; i < 500; i++) {
    const a = r() * TAU, d = range(r, 120, 200), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (groundH(x, z) > -6) continue;
    if (r() < 0.5) outside.put(outside.rock, R.rock(r), x, z, { rot: r() * TAU, dy: -0.2, s: range(r, 1, 2) });
    else outside.put(outside.sea, R.weed(r, true), x, z, { rot: r() * TAU });
  }
  const places = finishPlaces([...islands(r), ...reef.places, garden, ...meadow.places, ...outside.places, cave(r), wreck(r), kelpGrove(r)]);
  group.add(places.group);

  const fish = createFish(r, { schools: 9, minD: 15, maxD: 95 });
  group.add(fish.mesh);
  return {
    group,
    update(dt, t, camera, dolphinPos) { places.update(dt, t, camera); fish.update(dt, t, dolphinPos); },
  };
}
