// Switches the scene's mood when the camera crosses the water surface: fog colour/density,
// background, light. Underwater it also shows sun shafts and drifting particles.
import * as THREE from '../../lib/three.module.min.js';
import { SHARED } from './materials.js';
import { waveH } from './heights.js';
import { damp, rng, range } from '../core/utils.js';

const ABOVE = { fog: new THREE.Color('#bfeefc'), density: 0.0016 };
const BELOW = { fog: new THREE.Color('#0d8fab'), density: 0.032 };

function shaftTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  // soften the sides
  const s = x.createLinearGradient(0, 0, 64, 0);
  s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.35, 'rgba(0,0,0,0)'); s.addColorStop(0.65, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = s; x.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createAtmosphere(scene, { sky, hemi, sun }) {
  const fog = new THREE.FogExp2(ABOVE.fog.getHex(), ABOVE.density);
  scene.fog = fog;
  scene.background = ABOVE.fog.clone();

  // --- sun shafts: a ring of tall additive planes around the camera, only visible underwater
  const shafts = new THREE.Group();
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTexture(), color: '#bff9ff', transparent: true, opacity: 0.0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const r = rng(5);
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(range(r, 2, 5), 26), shaftMat);
    m.geometry.translate(0, -13, 0);
    m.position.set(range(r, -22, 22), 0, range(r, -22, 22));
    m.rotation.set(0.25, range(r, 0, Math.PI), 0.12);
    m.userData.phase = r() * 10;
    shafts.add(m);
  }
  shafts.visible = false;
  scene.add(shafts);

  // --- drifting particles ("marine snow") in a box that wraps around the camera
  const COUNT = 350, BOX = 30;
  const pp = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT * 3; i++) pp[i] = (r() - 0.5) * BOX;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const motes = new THREE.Points(pg, new THREE.PointsMaterial({
    color: '#d8fbff', size: 0.07, transparent: true, opacity: 0.7, depthWrite: false, fog: true,
  }));
  motes.frustumCulled = false;
  motes.visible = false;
  scene.add(motes);

  let under = 0; // 0..1 blend
  const tmp = new THREE.Color();

  return {
    isUnder: false,
    update(dt, t, camera) {
      const surface = waveH(camera.position.x, camera.position.z, t);
      const isUnder = camera.position.y < surface;
      this.isUnder = isUnder;
      // switch fast so the transition feels like breaking the surface
      under = damp(under, isUnder ? 1 : 0, 14, dt);
      SHARED.uAbove.value = 1 - under;
      tmp.copy(ABOVE.fog).lerp(BELOW.fog, under);
      fog.color.copy(tmp);
      scene.background.copy(tmp);
      // deeper = darker
      const depth = Math.max(0, -camera.position.y);
      if (under > 0.5) fog.color.multiplyScalar(1 - Math.min(depth / 40, 0.5));
      scene.background.copy(fog.color);
      fog.density = ABOVE.density + (BELOW.density - ABOVE.density) * under;
      sky.group.visible = under < 0.95;
      hemi.intensity = 1.9 - under * 0.4;
      sun.intensity = 2.6 - under * 1.0;

      shafts.visible = motes.visible = under > 0.05;
      if (shafts.visible) {
        shaftMat.opacity = 0.16 * under * (1 - Math.min(depth / 30, 0.7));
        shafts.position.set(camera.position.x, surface, camera.position.z);
        for (const m of shafts.children) m.scale.x = 0.8 + 0.3 * Math.sin(t * 0.7 + m.userData.phase);
        // wrap particles around the camera, slowly drifting
        const p = pg.attributes.position.array, cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
        for (let i = 0; i < COUNT; i++) {
          const k = i * 3;
          p[k + 1] += dt * 0.15;
          p[k] = cx + ((((p[k] - cx) + BOX / 2) % BOX + BOX) % BOX) - BOX / 2;
          p[k + 1] = cy + ((((p[k + 1] - cy) + BOX / 2) % BOX + BOX) % BOX) - BOX / 2;
          p[k + 2] = cz + ((((p[k + 2] - cz) + BOX / 2) % BOX + BOX) % BOX) - BOX / 2;
        }
        pg.attributes.position.needsUpdate = true;
      }
    },
  };
}
