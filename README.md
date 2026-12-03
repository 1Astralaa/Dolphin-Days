# Dolphin Days

A colourful low-poly 3D game where you play a dolphin in a tropical ocean. You swim over a coral reef, ride the waves and leap out of the water beside a palm-covered island.

This is the **first playable prototype**. It runs in any modern browser, on desktop and on phones.

## Run it

The game is plain HTML, CSS and JavaScript ES modules. There is no build step and nothing to install.
ES modules must be served over HTTP, so double-clicking `index.html` will not work. Start any static server in the project folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

To try it on your phone, open `http://<your-computer's-IP>:8000` while the phone is on the same Wi-Fi.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Steer left / right | A / D or ← / → | Drag the left thumb anywhere on the left half of the screen |
| Swim up / dive | W / S or ↑ / ↓ | Drag up / down |
| Boost (accelerate) | Shift (or K) | Hold **Boost** |
| Jump | Space (or J) | **Jump**, when within about 7 m of the surface |
| Spin | Steer while in the air | Steer while in the air |

Tips: swim upwards fast (boost and push up) to leap from deep water. At the surface the dolphin rides the waves.

## Project layout

```
index.html           page, HUD, touch controls, title screen
css/style.css        all UI styling
lib/                 vendored three.js r160 (MIT): the only dependency
js/
  main.js            bootstrap, main loop, adaptive resolution
  config.js          ALL gameplay tuning (speeds, turning, jump, camera)
  core/
    utils.js         math, seeded random, noise (no three.js, so it runs in Node)
    geometry.js      procedural modelling: build parts, colour faces, merge into one mesh
    input.js         keyboard + floating touch joystick + buttons -> {x, y, boost, jump}
    followCamera.js  smooth third-person chase camera
  dolphin/
    model.js         procedural low-poly dolphin + GPU swim animation (vertex shader)
    controller.js    movement: swim, turn, boost, dive, surface, breach, air, spins
  world/
    heights.js       sea floor / island height function and wave function (shared by physics + rendering)
    materials.js     shared flat-shaded material with caustics, depth tint and sway
    terrain.js       sea floor + island mesh
    water.js         ocean surface shader (depth colours, foam, glints, view from below)
    sky.js           gradient sky dome + low-poly clouds
    island.js        palms, bushes, rocks, beach hut, jetty
    reef.js          corals, sponges, sea fans, anemones, seaweed, starfish, fish schools
    atmosphere.js    above/below-water switch: fog, light shafts, floating particles
    world.js         puts the environment together
  fx/splash.js       spray, foam rings and bubbles (fixed-size pools)
  ui/hud.js          depth / speed readout and jump toasts
tests/
  sim.test.mjs       headless gameplay + model tests (Node)
  smoke.mjs          browser test: loads the game, plays, checks for errors, takes screenshots
```

The approach follows the reference project [FPV-Drone](https://github.com/zZero111/FPV-Drone):

- three.js is vendored, with no bundler.
- Models are built procedurally in code.
- A seeded random generator gives the same world on every launch.
- The terrain is a single height function used by both physics and rendering.
- An input class merges touch and keyboard into one normalised output.

## Performance (mobile first)

- Low-poly, flat-shaded Lambert materials with vertex colours. There are no image textures to download.
- Static scenery is merged into a few large meshes, giving about 45 draw calls in total.
- Fish and particles use instancing. Particle pools are fixed size, so nothing is allocated during play.
- Swim, seaweed and palm animation runs in vertex shaders.
- Rendering resolution adapts automatically: it drops when the frame rate falls below 45 fps and rises again when there is headroom.
- Antialiasing is off on touch devices (their high pixel density hides aliasing).

## Tests

```bash
npm test          # gameplay + model tests in Node (no browser needed)
npm run smoke     # browser smoke test with Playwright; screenshots go to tests/screens/
```

## Tuning the feel

Every number that affects how the dolphin moves is in `js/config.js`, with comments. For example:

- `cruiseSpeed` and `boostSpeed`: how fast the dolphin swims
- `turnRate`: how sharply it turns
- `leapSpeed`, `leapPitch` and `gravity`: how high and long jumps are
- `CAMERA.distance` and `CAMERA.height`: how the camera follows

## Next steps (ideas)

- Sound: waves, splashes, dolphin clicks and music
- Collectibles (rings, shells) and a simple goal loop
- Sea life to interact with: turtles, rays, other dolphins
- Settings: invert Y, control size and graphics quality
- Package for Google Play with [Capacitor](https://capacitorjs.com/docs/android): wrap the web app as an Android app, add an icon and splash screen, and lock to landscape
