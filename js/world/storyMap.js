// Story mode's own map: Coral Atoll. A ring of small islands on a reef rim around a sheltered
// lagoon, about a fifth the size of the Free Swim archipelago, so the story's places are close
// together. Two gaps in the rim ("passes") lead out to the open sea: east to an old wreck, west
// to the deep drop-off where Gnash the shark lives.
// Pure JS (no three.js), so it can be tested in Node. It registers itself as the 'story' map.
import { smoothstep, fbm, noise2, clamp } from '../core/utils.js';
import { registerMap, isleT, isleH, smax } from './heights.js';

const D = Math.PI / 180;
const RIM = 105;                       // radius of the reef rim
const PASSES = [{ a: 20 * D, w: 0.13 }, { a: 180 * D, w: 0.13 }];

// islands on the rim (angle in degrees: 0 = +x (east), 90 = +z (south), -90 = north)
const ISLE_DEFS = [
  { id: 'palmkey', deg: -90, r: 20, hill: 7, ph: [0.3, 1.9, -0.8] },
  { id: 'gull', deg: -45, r: 9, hill: 3, ph: [1.1, -0.4, 2.2] },
  { id: 'rio', deg: -6, r: 10, hill: 8, ph: [2.1, 0.6, -1.4], rocky: true },
  { id: 'sun', deg: 55, r: 10, hill: 4, ph: [-0.7, 1.3, 0.4] },
  { id: 'shell', deg: 128, r: 12, hill: 5, ph: [0.9, 2.6, -2.1] },
  { id: 'crag', deg: -142, r: 11, hill: 9, ph: [1.6, -1.1, 0.7], rocky: true },
];
const rimR = (a) => RIM + 6 * Math.sin(3 * a + 1) + 4 * Math.sin(5 * a - 0.7);
export const ATOLL_ISLES = ISLE_DEFS.map((d) => {
  const a = d.deg * D, R = rimR(a) - 4;
  return { ...d, x: Math.cos(a) * R, z: Math.sin(a) * R };
});

// places in the lagoon and around it
export const ATOLL = {
  home: { x: 0, z: 58, name: 'Home Reef' },
  palmkey: { x: ATOLL_ISLES[0].x, z: ATOLL_ISLES[0].z, name: 'Palm Key' },
  garden: { x: 48, z: -18, name: 'Coral Garden' },
  kelp: { x: -52, z: 4, name: 'Kelp Grove' },
  cave: { x: 30, z: 30, name: 'Rio\'s Cave' },
  rio: { x: ATOLL_ISLES[2].x, z: ATOLL_ISLES[2].z, name: 'Rio\'s Rock' },
  wreck: { x: 150, z: 58, name: 'The Old Wreck' },
  blue: { x: -158, z: -6, name: 'The Blue' },
};
export const ATOLL_LIMIT = 205;        // the dolphin is turned back past this

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function passAmount(a) {
  let p = 0;
  for (const P of PASSES) p = Math.max(p, Math.exp(-((wrap(a - P.a) / P.w) ** 2)));
  return p;
}

export function atollH(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  const R = rimR(a), d = r - R;
  const lagoon = -11 + 1.4 * fbm(x * 0.03 + 3, z * 0.03 - 1, 3) + 0.25 * noise2(x * 0.3, z * 0.3);
  const crest = -3.2 - 5 * passAmount(a) + 0.6 * noise2(x * 0.08, z * 0.08);
  const ocean = -44 + 2 * fbm(x * 0.02, z * 0.02, 2);
  let h;
  if (d < 0) h = lagoon + (crest - lagoon) * Math.pow(smoothstep(-30, 0, d), 1.6);
  else h = crest + (ocean - crest) * smoothstep(0, 48, d);

  // islands on the rim
  for (const I of ATOLL_ISLES) {
    const dx = x - I.x, dz = z - I.z;
    if (dx * dx + dz * dz < (I.r * 3) ** 2) h = smax(h, isleH(I, x, z), 2);
  }
  // Home Reef: a coral shelf rising out of the lagoon floor
  const hd = Math.hypot(x - ATOLL.home.x, z - ATOLL.home.z);
  if (hd < 60) h = smax(h, h + Math.max(0, -11 + 5.5 * Math.exp(-((hd / 22) ** 2)) - h) * smoothstep(60, 40, hd), 2);
  // the Coral Garden: a mound of coral heads
  const g = Math.hypot(x - ATOLL.garden.x, z - ATOLL.garden.z);
  if (g < 65) h = smax(h, h + Math.max(0, -11 + 4.5 * Math.exp(-((g / 26) ** 2)) + 1.2 * noise2(x * 0.15, z * 0.15) * smoothstep(30, 10, g) - h) * smoothstep(65, 45, g), 2);
  // Kelp Grove: a deeper, flat sandy hollow
  const k = Math.hypot(x - ATOLL.kelp.x, z - ATOLL.kelp.z);
  h += (-13.5 + 0.5 * fbm(x * 0.05, z * 0.05, 2) - h) * smoothstep(30, 18, k);
  // the wreck sits on a flat sandy ledge outside the east pass
  const w = Math.hypot(x - ATOLL.wreck.x, z - ATOLL.wreck.z);
  h += (-24 + 0.5 * fbm(x * 0.05, z * 0.05, 2) - h) * smoothstep(28, 14, w);
  // past the edge, the sea gets very deep
  h -= smoothstep(ATOLL_LIMIT, ATOLL_LIMIT + 80, r) * 8;
  return h;
}

export function atollReef(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x), d = r - rimR(a);
  let v = Math.exp(-(((d + 12) / 10) ** 2)) * (1 - passAmount(a) * 0.6);   // along the inside of the rim
  v = Math.max(v, Math.exp(-((Math.hypot(x - ATOLL.home.x, z - ATOLL.home.z) / 20) ** 2)));
  v = Math.max(v, Math.exp(-((Math.hypot(x - ATOLL.garden.x, z - ATOLL.garden.z) / 24) ** 2)));
  for (const I of ATOLL_ISLES) {
    const t = isleT(I, x, z);
    if (t < 3) v = Math.max(v, smoothstep(2.6, 1.9, t) * smoothstep(1.05, 1.35, t));
  }
  return clamp(v, 0, 1);
}

registerMap({ id: 'story', ground: atollH, reef: atollReef, limit: ATOLL_LIMIT, extent: 260 });
