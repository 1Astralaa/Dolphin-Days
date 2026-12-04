// Free Swim goals: discover the named places of the map and collect the 40 golden shells hidden
// around it (on reefs, in the wreck, down the Blue Hole, and a few in the air that need a jump).
// Pure logic (no three.js), so it can be tested in Node. Progress is saved in the browser.
import { groundH, PLACES, placeById, ISLES } from '../world/heights.js';
import { rng, range, TAU } from '../core/utils.js';

const KEY = 'dolphin-days-explore-v1';
export const SHELL_RADIUS = 2.4;            // how close the dolphin needs to get

// Where the shells are. [x, z, height above the floor] or [x, z, null, height above the sea].
function shellSpots() {
  const S = [];
  const floor = (x, z, up = 1.2) => S.push({ x, z, y: groundH(x, z) + up });
  const air = (x, z, y) => S.push({ x, z, y, air: true });
  const at = (id) => placeById(id);
  // Palm Island: around the reef, under the jetty, and one to jump for
  floor(-19, 61, 1.1); floor(62, 38); floor(-72, -18); floor(28, -84); floor(95, -30); air(40, 128, 3.2);
  // Turtle Cove: in the lagoon and on its reef
  const L = ISLES[0].lagoon;
  floor(L.x, L.z, 1); floor(L.x + 6, L.z - 5, 1); floor(382, -172); floor(300, -200);
  // Lighthouse Rock
  floor(-268, -246); floor(-322, -284); air(-270, -215, 3.4);
  // Arch Rock: one right under the arch (jump through it!) and two below
  air(-400, 60, 3.6); floor(-400, 48); floor(-400, 74);
  // The Blue Hole: at the very bottom, and on the rim
  { const p = at('hole'); floor(p.x, p.z, 1.2); floor(p.x + 7, p.z - 5, 1.2); floor(p.x + 34, p.z, 1); floor(p.x - 24, p.z + 24, 1); }
  // Old Shipwreck: aboard, by the anchor, by the mast
  { const p = at('wreck'); S.push({ x: p.x, z: p.z, y: groundH(p.x, p.z) + 3.2 }); floor(p.x - 11, p.z + 8); floor(p.x + 9, p.z - 9); floor(p.x - 4, p.z - 14); }
  // Sunken Ruins: under the gateway, among the columns
  { const p = at('ruins'); floor(p.x + 20, p.z - 4, 2.5); floor(p.x + 11, p.z, 1.2); floor(p.x - 8, p.z + 8, 1.2); floor(p.x, p.z - 12, 1.2); }
  // Kelp Forest
  { const p = at('kelp'); floor(p.x, p.z); floor(p.x + 25, p.z + 12); floor(p.x - 30, p.z - 10); floor(p.x + 5, p.z - 35, 8); }
  // the open sea: a few far from everything
  const r = rng(77);
  while (S.length < 40) {
    const a = r() * TAU, d = range(r, 240, 520), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (groundH(x, z) > -8 || PLACES.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 40)) continue;
    floor(x, z, 1.2);
  }
  return S;
}
export const SHELLS = shellSpots();

export function loadExplore() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode etc. */ }
  return { found: Array.isArray(s.found) ? s.found : ['palm'], shells: Array.isArray(s.shells) ? s.shells : [] };
}
export function saveExplore(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export class Explore {
  constructor(save = { found: ['palm'], shells: [] }) {
    this.save = save;
    if (!save.found.includes('palm')) save.found.push('palm');
    this.found = new Set(save.found);
    this.got = new Set(save.shells);
    this.events = [];
  }
  get shellCount() { return this.got.size; }
  get placeCount() { return this.found.size; }
  has(i) { return this.got.has(i); }

  // Call every frame while free swimming. Returns events: discover / shell / allShells.
  update(pos) {
    const E = this.events; E.length = 0;
    for (const p of PLACES) {
      if (this.found.has(p.id)) continue;
      if (Math.hypot(pos.x - p.x, pos.z - p.z) < p.r) {
        this.found.add(p.id);
        E.push({ type: 'discover', place: p, count: this.found.size, total: PLACES.length });
      }
    }
    for (let i = 0; i < SHELLS.length; i++) {
      if (this.got.has(i)) continue;
      const s = SHELLS[i], dx = pos.x - s.x, dy = pos.y - s.y, dz = pos.z - s.z;
      if (dx * dx + dy * dy + dz * dz < SHELL_RADIUS * SHELL_RADIUS) {
        this.got.add(i);
        E.push({ type: 'shell', i, x: s.x, y: s.y, z: s.z, count: this.got.size, total: SHELLS.length });
        if (this.got.size === SHELLS.length) E.push({ type: 'allShells' });
      }
    }
    if (E.length) { this.save.found = [...this.found]; this.save.shells = [...this.got]; saveExplore(this.save); }
    return E;
  }
}
