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
import { createPlaces } from './places.js';

export function createWorld(scene) {
  const hemi = new THREE.HemisphereLight('#d8f4ff', '#3d8f8a', 1.9);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
  sun.position.copy(SHARED.uSunDir.value).multiplyScalar(100);
  scene.add(hemi, sun);

  const sky = createSky();
  const reef = createReef();
  const life = createSeaLife();
  const places = createPlaces();
  const water = createWater();
  scene.add(sky.group, createTerrain(), createIsland(), reef.group, life.group, places.group, water);
  const atmosphere = createAtmosphere(scene, { sky, hemi, sun });

  return {
    atmosphere, life, places,
    update(dt, t, camera, dolphinPos) {
      SHARED.uTime.value = t;
      sky.update(camera);
      water.userData.follow(camera);
      places.update(dt, t, camera);
      reef.update(dt, t, dolphinPos);
      life.update(dt, t);
      atmosphere.update(dt, t, camera);
    },
  };
}
