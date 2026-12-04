// The golden shells: one instanced mesh, slowly spinning and bobbing, with a soft glow so they
// catch your eye from a distance. Collected shells disappear.
import * as THREE from '../../lib/three.module.min.js';
import { part, merge } from '../core/geometry.js';
import { makeMaterial } from '../world/materials.js';
import { SHELLS } from './explore.js';
import { TAU } from '../core/utils.js';

function scallopGeometry() {
  // a fan of ridges from the hinge, standing upright (faces +z); both sides
  const pos = [], N = 9, R = 0.55;
  const rim = [];
  for (let k = 0; k <= N * 2; k++) {
    const a = -1.25 + k / (N * 2) * 2.5, rr = R * (k % 2 ? 0.93 : 1);
    rim.push([Math.sin(a) * rr, 0.08 + Math.cos(a) * rr, (k % 2 ? 0.05 : -0.02)]);
  }
  const hinge = [0, 0, 0.1];
  for (let k = 0; k < rim.length - 1; k++) {
    pos.push(...hinge, ...rim[k], ...rim[k + 1]);
    pos.push(...hinge, ...rim[k + 1], ...rim[k]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const shell = part(g, (x, y, z, f) => (f % 4 < 2 ? '#ffd34d' : '#ffb52e'));
  const ear = part(new THREE.BoxGeometry(0.28, 0.12, 0.06), '#ffc23a', null);
  return merge([shell, ear]);
}

export class ShellsView {
  // list: where the shells are (Free Swim's, or an Open World's)
  constructor(scene, list = SHELLS) {
    this.list = list;
    this.mesh = new THREE.InstancedMesh(scallopGeometry(), makeMaterial({ emissive: '#7a5200', key: 'shell' }), list.length);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // a soft halo behind each shell (always faces the camera)
    const halo = new THREE.SpriteMaterial({ map: haloTexture(), color: '#ffe9a0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 });
    this.halos = list.map(() => { const s = new THREE.Sprite(halo); s.scale.setScalar(3.2); return s; });
    this.group = new THREE.Group();
    this.group.add(this.mesh, ...this.halos);
    scene.add(this.group);
    this.o = new THREE.Object3D();
    this.collected = new Set();
  }
  sync(explore) { this.collected = new Set([...explore.got]); }
  dispose() {
    this.group.removeFromParent();
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.halos[0]?.material.dispose();
  }
  update(dt, t) {
    const o = this.o;
    this.list.forEach((s, i) => {
      const gone = this.collected.has(i);
      o.position.set(s.x, s.y + Math.sin(t * 1.6 + i) * 0.15, s.z);
      o.rotation.set(0, t * 1.2 + i, 0);
      o.scale.setScalar(gone ? 0 : 1.7);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      const h = this.halos[i];
      h.visible = !gone;
      h.position.copy(o.position);
      h.material.opacity = 0.55 + Math.sin(t * 3) * 0.15;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function haloTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.35, 'rgba(255,240,180,0.35)'); g.addColorStop(1, 'rgba(255,240,180,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export { TAU };
