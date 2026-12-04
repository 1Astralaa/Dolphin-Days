// Open World's scenery: builds the 3D world for a map made by generateOpenWorld (openMap.js), with
// the same builders as Free Swim's places, put wherever this world's places ended up. Built with
// the open map active (so everything sits on its sea floor); dispose() frees it all again before
// the next world is made.
import * as THREE from '../../lib/three.module.min.js';
import { groundH } from './heights.js';
import { createTerrain } from './terrain.js';
import { Place, dressIsland, reefAround, seagrass, finishPlaces, turtleCove, lighthouse, archRock, blueHole, shipwreck, sunkenRuins, kelpForest, openSea } from './places.js';
import { createFish } from './reef.js';
import { ISLAND_PARTS as I } from './island.js';
import { rng, TAU, clamp } from '../core/utils.js';

// how finely to build each terrain tile (like Free Swim's, but any island can be anywhere)
const INNER = 600;
function detail(x0, z0, S) {
  if (Math.abs(x0 + S / 2) > INNER || Math.abs(z0 + S / 2) > INNER) return 4;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
    const h = groundH(x0 + i / 8 * S, z0 + j / 8 * S);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  if (hi > -1) return 32;                  // islands and beaches
  if (hi > -6) return 20;                  // shallow reefs
  if (hi - lo > 10) return 14;             // the blue hole, slopes
  return 8;                                // open sand
}

function island(r, P) {
  const isle = P.isle, big = !!P.start;
  const L = new Place(P.id, isle.x, isle.z, { always: true });
  const k = clamp(isle.r / 30, 0.5, 1.3);
  dressIsland(L, isle, r, { palms: Math.round(12 * k), bushes: Math.round(12 * k), flowers: Math.round(20 * k), grass: Math.round(150 * k), rocks: Math.round(9 * k) });
  if (big) {
    // a little hut on the highest ground
    let top = [isle.x, isle.z, -99];
    for (let i = 0; i < 60; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * isle.r * 0.6, x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d, h = groundH(x, z);
      if (h > top[2]) top = [x, z, h];
    }
    if (top[2] > 2) L.put(L.rock, I.hut(), top[0], top[1], { rot: r() * TAU });
  }
  const W = L.water = new Place(`${P.id}-reef`, isle.x, isle.z);
  reefAround(W, r, isle.x, isle.z, isle.r * 1.1, isle.r * 2.8, Math.round(900 * k));
  seagrass(W, r, isle.x, isle.z, isle.r * 2.6, 160);
  return L;
}

function garden(r, P) {
  const G = new Place(P.id, P.x, P.z, { far: 260 });
  reefAround(G, r, P.x, P.z, 0, 34, 900, { density: 2 });
  return G;
}

export function createOpenWorld(W) {
  const r = rng(W.seed ^ 0x5eed);
  const group = new THREE.Group();
  group.name = 'open-world';
  group.add(createTerrain({ detail }));

  const built = [];
  for (const P of W.places) {
    if (P.type === 'island') built.push(island(r, P));
    else if (P.type === 'cove') built.push(turtleCove(r, P.isle, P.id));
    else if (P.type === 'lighthouse') built.push(lighthouse(r, P.isle, P.id));
    else if (P.type === 'arch') built.push(archRock(r, P.arch.a, P.arch.b, P.arch, P.id));
    else if (P.type === 'hole') built.push(blueHole(r, P, P.id));
    else if (P.type === 'wreck') built.push(shipwreck(r, P, P.id));
    else if (P.type === 'ruins') built.push(sunkenRuins(r, P, P.id));
    else if (P.type === 'kelp') built.push(kelpForest(r, P, P.id));
    else if (P.type === 'garden') built.push(garden(r, P));
  }
  const near = (x, z) => W.places.some((p) => Math.hypot(p.x - x, p.z - z) < p.r * 0.8);
  const places = finishPlaces([...built, ...openSea(r, { n: 2600, from: 30, to: 560, avoid: near })]);
  group.add(places.group);

  const fish = createFish(r, { schools: 12, minD: 40, maxD: 470 });
  group.add(fish.mesh);
  return {
    group, world: W,
    update(dt, t, camera, dolphinPos) { places.update(dt, t, camera); fish.update(dt, t, dolphinPos); },
    // free the GPU memory (geometries and materials) of this world
    dispose() {
      group.removeFromParent();
      const mats = new Set();
      group.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [o.material].flat()) if (m) mats.add(m);
      });
      for (const m of mats) m.dispose();
    },
  };
}
