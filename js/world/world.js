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
import { createOpenWorld } from './openWorld.js';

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
  let story = null, open = null, map = 'main';
  const atmosphere = createAtmosphere(scene, { sky, hemi, sun });

  return {
    atmosphere, life, places,
    get map() { return map; },
    // 'main' (Free Swim / Challenges), 'story' (Coral Atoll, built the first time it's needed) or
    // 'open' with a world from generateOpenWorld (the last one is thrown away when a new one comes)
    setMap(id, openMap) {
      if (id === map && (id !== 'open' || !openMap || open?.world === openMap)) return;
      map = id;
      useMap(id);
      if (id === 'story' && !story) { story = createStoryWorld(); scene.add(story.group); }
      if (id === 'open' && openMap && open?.world !== openMap) {
        open?.dispose();
        open = createOpenWorld(openMap);
        scene.add(open.group);
      }
      main.visible = id === 'main';
      if (story) story.group.visible = id === 'story';
      if (open) open.group.visible = id === 'open';
      water.userData.useMap();
    },
    // free the last Open World (on leaving it)
    dropOpen() { if (open && map !== 'open') { open.dispose(); open = null; } },
    update(dt, t, camera, dolphinPos) {
      SHARED.uTime.value = t;
      sky.update(camera);
      water.userData.follow(camera);
      if (map === 'main') {
        places.update(dt, t, camera);
        reef.update(dt, t, dolphinPos);
        life.update(dt, t);
      } else if (map === 'story') story.update(dt, t, camera, dolphinPos);
      else open?.update(dt, t, camera, dolphinPos);
      atmosphere.update(dt, t, camera);
    },
  };
}
