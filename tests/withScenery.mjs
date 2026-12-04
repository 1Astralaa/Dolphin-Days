// Preload for the Node tests: build both maps' scenery so rocks and structures are solid, then
// run the usual tests against it (npm run test:solid). Checks the autopilots can still get
// everywhere with collisions on.
import { useMap } from '../js/world/heights.js';
import { createPlaces } from '../js/world/places.js';
import { createStoryWorld } from '../js/world/storyWorld.js';

useMap('main');
createPlaces();
useMap('story');
createStoryWorld();
useMap('main');
