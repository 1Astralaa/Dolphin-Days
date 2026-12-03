// The ocean surface: animated low-poly waves, colour by water depth (turquoise shallows ->
// deep blue), shoreline foam, sun glints, fresnel sky reflection, and a separate look from
// below (bright "Snell's window" overhead, mirror-like teal at grazing angles).
import * as THREE from '../../lib/three.module.min.js';
import { groundH, WAVE_GLSL } from './heights.js';
import { SHARED } from './materials.js';

const SEGS = 120, DENSE = 240, FAR = 2400;
function remap(u) {
  const a = Math.abs(u), s = Math.sign(u);
  return s * (a < 0.85 ? (a / 0.85) * DENSE : DENSE + ((a - 0.85) / 0.15) ** 2 * (FAR - DENSE));
}

const vertexShader = /* glsl */`
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
attribute float aDepth;
varying vec3 vWorld;
varying float vDepth;
${WAVE_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float fade = 1.0 - smoothstep(160.0, 420.0, length(wp.xz - cameraPosition.xz));
  wp.y += waveH(wp.xz, uTime) * fade;
  vWorld = wp.xyz;
  vDepth = aDepth;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uShallow, uMid, uDeep, uSky, uSun, uUnder, uWindow, uSunDir;
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  vec3 V = normalize(cameraPosition - vWorld);
  float d = -vDepth;                              // water depth under this point
  vec3 col; float alpha;
  if (gl_FrontFacing) {                           // seen from above
    vec3 base = mix(uShallow, uMid, smoothstep(0.6, 7.0, d));
    base = mix(base, uDeep, smoothstep(7.0, 17.0, d));
    float diff = max(dot(n, uSunDir), 0.0);
    float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
    float spec = pow(max(dot(reflect(-V, n), uSunDir), 0.0), 90.0);
    col = base * (0.72 + 0.4 * diff);
    col = mix(col, uSky, fres * 0.55);
    col += uSun * spec * 1.4;
    float foam = smoothstep(1.3, 0.15, d) * (0.65 + 0.35 * sin(uTime * 2.2 + vWorld.x * 0.6 + vWorld.z * 0.45));
    col = mix(col, vec3(1.0), clamp(foam, 0.0, 1.0) * 0.85);
    alpha = mix(0.45, 0.86, smoothstep(0.4, 11.0, d));
    alpha = max(max(alpha, fres), foam * 0.9);
  } else {                                        // seen from below
    float c = abs(dot(n, V));
    col = mix(uUnder, uWindow, smoothstep(0.55, 0.8, c));
    col += vec3(1.0, 0.97, 0.85) * pow(max(dot(-V, uSunDir), 0.0), 30.0) * 1.2;
    alpha = 0.95;
  }
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createWater() {
  const N = SEGS + 1;
  const pos = new Float32Array(N * N * 3), depth = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = remap(i / SEGS * 2 - 1), z = remap(j / SEGS * 2 - 1);
    pos[k * 3] = x; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = z;
    depth[k] = Math.max(-30, Math.min(2, groundH(x, z)));
  }
  const idx = [];
  for (let j = 0; j < SEGS; j++) for (let i = 0; i < SEGS; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();

  const C = (h) => new THREE.Color(h);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uShallow: { value: C('#6ff5e4') }, uMid: { value: C('#19c6d1') }, uDeep: { value: C('#0b78b8') },
    uSky: { value: C('#d6f6ff') }, uSun: { value: C('#fff6dc') },
    uUnder: { value: C('#0f8fb0') }, uWindow: { value: C('#c8fbff') },
  }]);
  uniforms.uTime = SHARED.uTime;          // shared object, so it animates with everything else
  uniforms.uSunDir = SHARED.uSunDir;
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'water';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}
