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

// ---------------- sea floor + island ----------------
// One continuous height field: deep sandy sea floor, a shallow reef shelf around the island,
// a lagoon slope, a beach ring and a green hill in the middle. The island sits at the origin.
const IR = WORLD.islandRadius;

// Normalised distance from the island: 1.0 is the coastline (irregular, not a circle).
export function islandT(x, z) {
  const a = Math.atan2(z, x);
  const r = IR * (1 + 0.16 * Math.sin(a * 3 + 1.0) + 0.09 * Math.sin(a * 5 - 2.0) + 0.05 * Math.sin(a * 9 + 0.5));
  return Math.hypot(x, z) / r;
}

export function groundH(x, z) {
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

// Is this spot part of the reef shelf (good place for coral)?
export function reefAmount(x, z) {
  const t = islandT(x, z);
  return smoothstep(3.0, 2.3, t) * smoothstep(1.02, 1.35, t);
}
