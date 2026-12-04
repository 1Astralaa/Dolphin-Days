// Assembles the environment: lights, sky, sea floor + island, reef, ocean surface, atmosphere.
import * as THREE from '../../lib/three.module.min.js';
import { SHARED } from './materials.js';
import { createTerrain } from './terrain.js';
import { createWater } from './water.js';
import { createSky } from './sky.js';
import { createIsland } from './island.js';
import { createReef } from './reef.js';
import { createSeaLife } from './sealife.js';
import { createAtmosphere } from './atmosphere.js';

export function createWorld(scene) {
  const hemi = new THREE.HemisphereLight('#d8f4ff', '#3d8f8a', 1.9);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
  sun.position.copy(SHARED.uSunDir.value).multiplyScalar(100);
  scene.add(hemi, sun);

  const sky = createSky();
  const reef = createReef();
  const life = createSeaLife();
  scene.add(sky.group, createTerrain(), createIsland(), reef.group, life.group, createWater());
  const atmosphere = createAtmosphere(scene, { sky, hemi, sun });

  return {
    atmosphere, life,
    update(dt, t, camera, dolphinPos) {
      SHARED.uTime.value = t;
      sky.update(camera);
      reef.update(dt, t, dolphinPos);
      life.update(dt, t);
      atmosphere.update(dt, t, camera);
    },
  };
}
