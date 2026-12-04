// The ocean surface: animated low-poly waves, colour by water depth (turquoise shallows ->
// deep blue), shoreline foam, sun glints, fresnel sky reflection, and a separate look from
// below (bright "Snell's window" overhead, mirror-like teal at grazing angles).
import * as THREE from '../../lib/three.module.min.js';
import { groundH, WAVE_GLSL, mapInfo } from './heights.js';
import { SHARED } from './materials.js';

const SEGS = 120, DENSE = 240, FAR = 2400;
const MAP_RES = 512;                      // depth map resolution (it covers the active map's extent)
const CELL = DENSE / (SEGS * 0.85 / 2);   // size of the fine grid squares (the mesh snaps to these)

// Water depth over the map as a texture, so the shallows, foam and deep colours are crisp
// wherever the dolphin swims (the mesh itself follows the camera).
function depthTexture(MAP) {
  const data = new Uint8Array(MAP_RES * MAP_RES * 4);
  for (let j = 0; j < MAP_RES; j++) for (let i = 0; i < MAP_RES; i++) {
    const x = (i + 0.5) / MAP_RES * MAP * 2 - MAP, z = (j + 0.5) / MAP_RES * MAP * 2 - MAP;
    const d = Math.min(60, Math.max(0, -groundH(x, z)));
    data[(j * MAP_RES + i) * 4] = Math.round(Math.sqrt(d / 60) * 255);
  }
  const t = new THREE.DataTexture(data, MAP_RES, MAP_RES, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
function remap(u) {
  const a = Math.abs(u), s = Math.sign(u);
  return s * (a < 0.85 ? (a / 0.85) * DENSE : DENSE + ((a - 0.85) / 0.15) ** 2 * (FAR - DENSE));
}

const vertexShader = /* glsl */`
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
varying vec3 vWorld;
${WAVE_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float fade = 1.0 - smoothstep(160.0, 420.0, length(wp.xz - cameraPosition.xz));
  wp.y += waveH(wp.xz, uTime) * fade;
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uShallow, uMid, uDeep, uAbyss, uSky, uSun, uUnder, uWindow, uSunDir;
uniform sampler2D uDepthMap;
uniform float uMapExtent;
varying vec3 vWorld;
// water depth under a point, from the depth map (stored as sqrt(depth / 60) for detail near shore)
float depthAt(vec2 p) {
  vec2 uv = (p + uMapExtent) / (2.0 * uMapExtent);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 40.0;
  float e = texture2D(uDepthMap, uv).r;
  return e * e * 60.0;
}
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  vec3 V = normalize(cameraPosition - vWorld);
  float d = depthAt(vWorld.xz);                   // water depth under this point
  vec3 col; float alpha;
  if (gl_FrontFacing) {                           // seen from above
    vec3 base = mix(uShallow, uMid, smoothstep(0.6, 7.0, d));
    base = mix(base, uDeep, smoothstep(7.0, 17.0, d));
    base = mix(base, uAbyss, smoothstep(22.0, 45.0, d));  // the Blue Hole and the open ocean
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
  const pos = new Float32Array(N * N * 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = remap(i / SEGS * 2 - 1), z = remap(j / SEGS * 2 - 1);
    pos[k * 3] = x; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = z;
  }
  const idx = [];
  for (let j = 0; j < SEGS; j++) for (let i = 0; i < SEGS; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();

  const C = (h) => new THREE.Color(h);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uShallow: { value: C('#6ff5e4') }, uMid: { value: C('#19c6d1') }, uDeep: { value: C('#0b78b8') }, uAbyss: { value: C('#063f86') },
    uDepthMap: { value: null },
    uMapExtent: { value: 640 },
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
  // keep the fine part of the grid under the camera, snapped to whole squares so it doesn't shimmer
  mesh.userData.follow = (camera) => {
    mesh.position.x = Math.round(camera.position.x / CELL) * CELL;
    mesh.position.z = Math.round(camera.position.z / CELL) * CELL;
  };
  // each map has its own depth texture, made the first time it's needed
  const maps = new Map();
  mesh.userData.useMap = () => {
    const m = mapInfo();
    // rebuilt when a map id gets a new world (Open World makes a fresh one each time)
    const old = maps.get(m.id);
    if (!old || old.map !== m) { old?.tex.dispose(); maps.set(m.id, { map: m, tex: depthTexture(m.extent) }); }
    mesh.material.uniforms.uDepthMap.value = maps.get(m.id).tex;
    mesh.material.uniforms.uMapExtent.value = m.extent;
  };
  mesh.userData.useMap();
  return mesh;
}
