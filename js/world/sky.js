// Gradient sky dome with a soft sun, plus a few low-poly clouds.
import * as THREE from '../../lib/three.module.min.js';
import { SHARED, makeMaterial } from './materials.js';
import { part, merge, mat, jitterVerts } from '../core/geometry.js';
import { rng, range, TAU } from '../core/utils.js';

export function createSky() {
  const group = new THREE.Group();
  group.name = 'sky';

  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color('#2b8fe6') },
      uHorizon: { value: new THREE.Color('#c4f1ff') },
      uSunCol: { value: new THREE.Color('#fff4d6') },
      uSunDir: SHARED.uSunDir,
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uHorizon, uSunCol, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunCol * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.35);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 12), skyMat);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  group.add(dome);

  // clouds: clusters of squashed icosahedra, white on top and lightly blue underneath
  const r = rng(42), parts = [];
  for (let c = 0; c < 14; c++) {
    const a = range(r, 0, TAU), dist = range(r, 450, 800), y = range(r, 90, 170);
    const cx = Math.cos(a) * dist, cz = Math.sin(a) * dist;
    const n = 3 + Math.floor(r() * 4), size = range(r, 18, 34);
    for (let i = 0; i < n; i++) {
      const s = size * range(r, 0.6, 1.1);
      const g = jitterVerts(new THREE.IcosahedronGeometry(1, 1), 0.25, c * 10 + i);
      parts.push(part(g, (x, yy) => (yy < y - s * 0.15 ? '#dbeefa' : '#ffffff'),
        mat([cx + (i - n / 2) * size * 0.75, y + range(r, -4, 6), cz + range(r, -10, 10)], [0, a, 0], [s, s * 0.55, s * 0.8])));
    }
  }
  const cloudMat = makeMaterial({ underwater: false, emissive: '#6a7f8a' });
  cloudMat.fog = false;
  const clouds = new THREE.Mesh(merge(parts), cloudMat);
  clouds.name = 'clouds';
  group.add(clouds);

  return {
    group,
    update(camera) { group.position.copy(camera.position); group.position.y = 0; },
  };
}
