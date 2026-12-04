// Height functions shared by rendering and gameplay.
// Pure JS (no three.js) so the dolphin physics can be tested in Node.

import { smoothstep, fbm, noise2 } from '../core/utils.js';
import { WORLD } from '../config.js';

// ---------------- ocean waves ----------------
// Keep WAVE_GLSL identical to waveH so the dolphin rides the same surface you see.
export function waveH(x, z, t) {
  return 0.16 * Math.sin(x * 0.16 + t * 1.1)
    + 0.12 * Math.sin(z * 0.21 - t * 1.3)
    + 0.07 * Math.sin((x + z) * 0.37 + t * 1.9);
}
export const WAVE_GLSL = /* glsl */`
float waveH(vec2 p, float t) {
  return 0.16 * sin(p.x * 0.16 + t * 1.1)
       + 0.12 * sin(p.y * 0.21 - t * 1.3)
       + 0.07 * sin((p.x + p.y) * 0.37 + t * 1.9);
}`;

// ---------------- sea floor + islands ----------------
// One continuous height field. The home island ("Palm Island") sits at the origin: deep sandy sea
// floor, a shallow reef shelf around it, a lagoon slope, a beach ring and a green hill. Further out
// are the other places of the map (see PLACES): more islands, the Blue Hole, a shipwreck, sunken
// ruins and a kelp forest, with rolling dunes on the open sea floor between them.
const IR = WORLD.islandRadius;

// Normalised distance from the home island: 1.0 is the coastline (irregular, not a circle).
export function islandT(x, z) {
  const a = Math.atan2(z, x);
  const r = IR * (1 + 0.16 * Math.sin(a * 3 + 1.0) + 0.09 * Math.sin(a * 5 - 2.0) + 0.05 * Math.sin(a * 9 + 0.5));
  return Math.hypot(x, z) / r;
}

// The home island, exactly as it has always been (the challenge courses are built around it).
function homeH(x, z) {
  const t = islandT(x, z);
  let h = -17;
  h += 10.5 * smoothstep(3.1, 1.75, t);           // rise onto the reef shelf (about -6.5 m)
  h += 6.8 * smoothstep(1.55, 0.97, t);           // lagoon slope up to the beach
  h += 1.4 * smoothstep(1.0, 0.72, t);            // dry beach
  const hill = smoothstep(0.78, 0.0, t);
  h += 10 * hill * hill;                           // central hill
  // detail: sand ripples / dunes in the water, lumpy ground on land
  const land = smoothstep(1.0, 0.8, t);
  h += (1 - land) * (1.3 * fbm(x * 0.035, z * 0.035, 3) + 0.25 * noise2(x * 0.3, z * 0.3));
  h += land * 1.6 * fbm(x * 0.06 + 40, z * 0.06, 2) * smoothstep(0.85, 0.4, t);
  return h;
}

// ---------- the map ----------
// Named places. `r` is how close you need to swim to discover it.
export const PLACES = [
  { id: 'palm', name: 'Palm Island', x: 0, z: 0, r: 95 },
  { id: 'cove', name: 'Turtle Cove', x: 330, z: -150, r: 70 },
  { id: 'lighthouse', name: 'Lighthouse Rock', x: -300, z: -250, r: 60 },
  { id: 'arch', name: 'Arch Rock', x: -400, z: 60, r: 55 },
  { id: 'hole', name: 'The Blue Hole', x: 240, z: 250, r: 48 },
  { id: 'wreck', name: 'Old Shipwreck', x: -250, z: 230, r: 45 },
  { id: 'ruins', name: 'Sunken Ruins', x: 380, z: 140, r: 55 },
  { id: 'kelp', name: 'Kelp Forest', x: 40, z: -390, r: 60 },
];
export const placeById = (id) => PLACES.find((p) => p.id === id);
export const MAP_RADIUS = 600;      // the area shown on the map

// Smaller islands: centre, coast radius, coastline wobble, hill height, rocky cliffs or sandy.
// Turtle Cove has a lagoon bitten out of one side; Arch Rock is two rock stacks (the arch itself
// is a model on top).
export const ISLES = [
  { id: 'cove', x: 330, z: -150, r: 30, ph: [0.4, 2.1, -1.2], hill: 6, lagoon: { x: 346, z: -134, r: 17 } },
  { id: 'lighthouse', x: -300, z: -250, r: 15, ph: [1.7, 0.3, 2.4], hill: 9, rocky: true },
  { id: 'arch-a', x: -411, z: 60, r: 6.5, ph: [0.9, -0.6, 1.3], hill: 9, rocky: true },
  { id: 'arch-b', x: -389, z: 60, r: 6.5, ph: [2.2, 1.4, -0.2], hill: 9, rocky: true },
];
export const ARCH = { x: -400, z: 60, span: 22, top: 11.5 };

export function isleT(I, x, z) {
  const dx = x - I.x, dz = z - I.z, a = Math.atan2(dz, dx);
  const r = I.r * (1 + 0.15 * Math.sin(a * 3 + I.ph[0]) + 0.08 * Math.sin(a * 5 + I.ph[1]) + 0.05 * Math.sin(a * 8 + I.ph[2]));
  return Math.hypot(dx, dz) / r;
}
export function isleH(I, x, z) {
  const t = isleT(I, x, z);
  if (t > 3) return -40;
  let h = -17;
  if (I.rocky) {
    h += 10 * smoothstep(2.6, 1.5, t);             // a rocky shelf
    h += 8 * smoothstep(1.4, 0.95, t);             // up to the waterline
    const top = smoothstep(1.0, 0.25, t);
    h += I.hill * Math.pow(top, 0.7);              // steep cliffs
    h += top * 1.4 * fbm(x * 0.12, z * 0.12, 2);
  } else {
    h += 10.5 * smoothstep(2.7, 1.6, t);
    h += 6.8 * smoothstep(1.5, 0.97, t);
    h += 1.4 * smoothstep(1.0, 0.72, t);
    const hill = smoothstep(0.75, 0.0, t);
    h += I.hill * hill * hill;
    h += smoothstep(1.0, 0.8, t) * 1.2 * fbm(x * 0.07 + 9, z * 0.07, 2) * smoothstep(0.85, 0.4, t);
  }
  if (I.lagoon) {                                  // a sheltered, sandy lagoon
    const d = Math.hypot(x - I.lagoon.x, z - I.lagoon.z);
    const k = smoothstep(I.lagoon.r, I.lagoon.r * 0.55, d);
    h = h + (Math.min(h, -3.2 - 1.5 * smoothstep(I.lagoon.r * 0.6, 0, d)) - h) * k;
  }
  return h;
}

// smooth maximum: blends two heights with a rounded crease instead of a sharp one
export function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

function mainGroundH(x, z) {
  let h = homeH(x, z);
  // the open sea floor beyond the home reef: broad dunes and dips
  const d0 = Math.hypot(x, z);
  if (d0 > 180) {
    const far = smoothstep(180, 260, d0);
    h += far * (5.5 * fbm(x * 0.0055 + 7, z * 0.0055 - 3, 3) - 2.5);
    // past the edge of the map the sea gets deep
    h -= smoothstep(560, 700, d0) * 10;
  }
  for (const I of ISLES) {
    const dx = x - I.x, dz = z - I.z;
    if (dx * dx + dz * dz < (I.r * 3.4) ** 2) h = smax(h, isleH(I, x, z), 2);
  }
  // the Blue Hole: a ring of reef around a deep, dark pit
  {
    const P = PLACES[4], d = Math.hypot(x - P.x, z - P.z);
    if (d < 70) {
      h = smax(h, -17 + 9.5 * Math.exp(-(((d - 34) / 7.5) ** 2)), 2);
      h += (-50 + 2 * noise2(x * 0.2, z * 0.2) - h) * smoothstep(27, 17, d);
    }
  }
  // flat, sandy beds for the shipwreck, ruins and kelp forest
  for (const [P, y, R] of [[PLACES[5], -21, 45], [PLACES[6], -13, 52], [PLACES[7], -20, 65]]) {
    const d = Math.hypot(x - P.x, z - P.z);
    if (d < R) h += (y + 0.6 * fbm(x * 0.05, z * 0.05, 2) - h) * smoothstep(R, R * 0.6, d);
  }
  return h;
}

// Is this spot part of a reef shelf (good place for coral)?
function mainReefAmount(x, z) {
  const t = islandT(x, z);
  let a = smoothstep(3.0, 2.3, t) * smoothstep(1.02, 1.35, t);
  if (Math.hypot(x, z) < 200) return a;
  for (const I of ISLES) {
    const ti = isleT(I, x, z);
    if (ti < 3) a = Math.max(a, smoothstep(2.6, 1.9, ti) * smoothstep(1.05, 1.35, ti));
  }
  const P = PLACES[4], d = Math.hypot(x - P.x, z - P.z);
  a = Math.max(a, Math.exp(-(((d - 33) / 6) ** 2)));
  return a;
}

// ---------- which map is in play ----------
// Free Swim and Challenges use the archipelago above; Story mode has its own, smaller map (see
// storyMap.js). Everything that asks about the sea floor goes through groundH(), so physics, sea
// life and scenery all follow whichever map is active.
const MAPS = { main: { id: 'main', ground: mainGroundH, reef: mainReefAmount, limit: 560, extent: 640 } };
let active = MAPS.main;
export function registerMap(m) { MAPS[m.id] = m; }
export function useMap(id) { if (MAPS[id]) active = MAPS[id]; return active; }
export function mapInfo(id) { return id ? MAPS[id] : active; }
export function groundH(x, z) { return active.ground(x, z); }
export function reefAmount(x, z) { return active.reef(x, z); }
// past this distance from the middle the dolphin is gently turned back
export function mapLimit() { return active.limit; }
