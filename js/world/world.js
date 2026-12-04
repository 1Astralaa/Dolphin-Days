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
import { useMap } from './heights.js';
import { createStoryWorld } from './storyWorld.js';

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
  const main = new THREE.Group();
  main.name = 'archipelago';
  main.add(createTerrain(), createIsland(), reef.group, life.group, places.group);
  scene.add(sky.group, main, water);
  let story = null, map = 'main';
  const atmosphere = createAtmosphere(scene, { sky, hemi, sun });

  return {
    atmosphere, life, places,
    get map() { return map; },
    // 'main' (Free Swim / Challenges) or 'story' (Coral Atoll, built the first time it's needed)
    setMap(id) {
      if (id === map) return;
      map = id;
      useMap(id);
      if (id === 'story' && !story) { story = createStoryWorld(); scene.add(story.group); }
      main.visible = id === 'main';
      if (story) story.group.visible = id === 'story';
      water.userData.useMap();
    },
    update(dt, t, camera, dolphinPos) {
      SHARED.uTime.value = t;
      sky.update(camera);
      water.userData.follow(camera);
      if (map === 'main') {
        places.update(dt, t, camera);
        reef.update(dt, t, dolphinPos);
        life.update(dt, t);
      } else story.update(dt, t, camera, dolphinPos);
      atmosphere.update(dt, t, camera);
    },
  };
}
