// Shared materials. Everything uses flat-shaded MeshLambertMaterial with vertex colours (cheap on
// mobile, crisp low-poly look) plus small shader patches:
//  - underwater: animated caustics on surfaces below the waves, depth absorption, and a water
//    tint when looking at them from above the surface.
//  - sway: gentle current/wind motion for seaweed and palms (weight from the `aSway` attribute).
import * as THREE from '../../lib/three.module.min.js';

// Uniforms shared by every patched material (and the water). Update once per frame.
export const SHARED = {
  uTime: { value: 0 },
  uAbove: { value: 1 },                                   // 1 when the camera is above the water
  uWaterTint: { value: new THREE.Color('#1fb6c9') },      // colour of the water seen from above
  uAbsorb: { value: new THREE.Color('#5cb6d6') },          // deep water colour multiplier
  uSunDir: { value: new THREE.Vector3(0.45, 0.8, -0.4).normalize() },
};

const CAUSTIC_GLSL = /* glsl */`
float causticPattern(vec2 p, float t) {
  vec2 q = p * 0.32;
  float a = sin(q.x * 1.7 + t * 0.9 + sin(q.y * 1.3 + t * 0.7) * 1.6);
  float b = sin(q.y * 1.9 - t * 0.8 + sin(q.x * 1.1 - t * 0.6) * 1.6);
  float c = sin((q.x - q.y) * 1.3 + t * 1.1 + sin(q.x * 0.7) * 1.2);
  float v = (a + b + c) / 3.0;
  return pow(1.0 - abs(v), 7.0);
}`;

// Options: underwater (caustics/tint), sway (amplitude, needs aSway attribute), side, emissive,
// uniforms + vertexPatch: extra GLSL run on `transformed` (object space) after begin_vertex,
// attributes: names of extra float attributes the patch reads (e.g. a per-instance animation phase).
export function makeMaterial({ underwater = true, sway = 0, swaySpeed = 1.4, side = THREE.FrontSide, emissive, uniforms = null, vertexPatch = '', attributes = [], key = '' } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side });
  if (emissive) m.emissive = new THREE.Color(emissive);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SHARED, uniforms || {});
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    vs = vs.replace('#include <common>', `#include <common>
uniform float uTime;
varying vec3 vWPos;
${sway ? 'attribute float aSway;' : ''}
${attributes.map((a) => `attribute float ${a};`).join('\n')}
${uniforms ? Object.keys(uniforms).map((k) => `uniform float ${k};`).join('\n') : ''}`);
    if (vertexPatch) vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
${vertexPatch}`);
    if (sway) {
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 base = position;
  #ifdef USE_INSTANCING
  base = (instanceMatrix * vec4(position, 1.0)).xyz;
  #endif
  base = (modelMatrix * vec4(base, 1.0)).xyz;
  float ph = base.x * 0.21 + base.z * 0.27;
  float w = aSway * aSway * ${sway.toFixed(3)};
  transformed.x += sin(uTime * ${swaySpeed.toFixed(3)} + ph) * w;
  transformed.z += cos(uTime * ${(swaySpeed * 0.8).toFixed(3)} + ph * 1.3) * w * 0.7;
}`);
    }
    vs = vs.replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  vWPos = (modelMatrix * wp).xyz;
}`);
    fs = fs.replace('#include <common>', `#include <common>
uniform float uTime;
uniform float uAbove;
uniform vec3 uWaterTint;
uniform vec3 uAbsorb;
varying vec3 vWPos;
${CAUSTIC_GLSL}`);
    if (underwater) {
      fs = fs.replace('#include <opaque_fragment>', `
{
  float uw = smoothstep(0.25, -0.35, vWPos.y);          // 0 above water, 1 below
  float depth = max(-vWPos.y, 0.0);
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float facing = max(dot(normal, upV), 0.0);
  float caus = causticPattern(vWPos.xz, uTime) + 0.6 * causticPattern(vWPos.xz * 1.7 + 3.1, uTime * 1.3);
  outgoingLight += uw * caus * facing * 0.55 * (1.0 - smoothstep(2.0, 26.0, depth)) * vec3(0.85, 1.0, 1.0);
  outgoingLight = mix(outgoingLight, outgoingLight * uAbsorb * 1.5, uw * 0.6 * smoothstep(0.0, 24.0, depth));
  outgoingLight = mix(outgoingLight, uWaterTint, uAbove * uw * clamp(0.18 + depth * 0.05, 0.0, 0.85));
}
#include <opaque_fragment>`);
    }
    shader.vertexShader = vs;
    shader.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => `dd-${underwater}-${sway}-${swaySpeed}-${key}`;
  return m;
}
