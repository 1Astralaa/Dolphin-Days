# Dolphin Days

### 🐬 [Play Dolphin Days in your browser](https://astralareal.github.io/Dolphin-Days/)

https://astralareal.github.io/Dolphin-Days/ · works on desktop and phones, nothing to install

A colourful low-poly 3D game where you play a dolphin in a tropical ocean. You swim over a coral reef, ride the waves and leap out of the water beside a palm-covered island.

This is the **first playable prototype**. It runs in any modern browser, on desktop and on phones.

## Play it in the browser (GitHub Pages)

The repository publishes itself as a website with GitHub Pages.

1. On GitHub, open the repository's **Settings → Pages**. Under **Build and deployment → Source**, choose **GitHub Actions**.
2. Put the game on a branch called `main`, for example by merging this branch into `main`.

Every push to `main` then runs the tests and publishes the game at `https://<your-username>.github.io/<repository-name>/`. You can also publish by hand: open the **Actions** tab, choose **Deploy to GitHub Pages**, then **Run workflow**.

The workflow is in `.github/workflows/pages.yml`. It copies the game files and stamps them with a version number (`tools/stamp.py`), so players' browsers always load the newest version instead of an old cached one. It also writes `version.json`; on load, the page checks it (uncached) and reloads itself once if a newer build is live. The version appears at the bottom of the menu.

### Add it to your home screen

On a phone, open the game in the browser and choose **Add to Home Screen** (iPhone: Share menu in Safari; Android: Chrome's ⋮ menu, which may say **Install app**). It gets the Dolphin Days icon and opens full screen in landscape. (Published builds put a version number on the icon addresses, because iPhones otherwise keep showing an old cached icon.) The icon is drawn in `assets/icons/icon.svg`; the PNG sizes and `manifest.webmanifest` (the file that describes the app to phones) are made from it.

## Run it locally

The game is plain HTML, CSS and JavaScript ES modules. There is no build step and nothing to install.
ES modules must be served over HTTP, so double-clicking `index.html` will not work. Start any static server in the project folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. To try it on a phone, open `http://<your-computer's-IP>:8000` while the phone is on the same Wi-Fi.

## Controls

Pick a control scheme on the title screen. You can change it at any time in the pause menu, and the choice is remembered. The pause menu also has **Resume**, **Restart** and **Main menu** (back to the title screen).

**Mouse & Keyboard** works like a third-person game: the mouse aims the camera, the keys move.

| Action | Mouse & Keyboard |
|---|---|
| Steer (turn, swim up / dive) | Move the mouse: the dolphin swims where you look |
| Swim forward / backward | W / S (or ↑ / ↓) |
| Swim sideways | A / D (or ← / →) |
| Boost | Shift or left click |
| Jump (near the surface) | Space or right click |
| Spin in the air | A / D while airborne |
| Menu / pause | Esc |

Click the game once to capture the mouse; Esc releases it and opens the menu. The mouse turns the camera directly (1:1, like any third-person game), and the dolphin smoothly turns to face where the camera looks: look left and it swims left, look down and it dives. Stop moving the mouse and it keeps swimming that way. With no key held, the dolphin drifts gently.

**Controller** and **Touch screen** steer with a stick, and the dolphin swims forward on its own:

| Action | Controller | Touch screen |
|---|---|---|
| Steer (left/right, up/down) | Left stick or D-pad | Drag your left thumb anywhere on the left side |
| Boost | RT, RB or X | Hold **Boost** |
| Jump (near the surface) | A | **Jump** |
| Spin | Steer while in the air | Steer while in the air |
| Menu / pause | Start (B closes it) | ☰ button |

- **Controller:** any standard pad (Xbox, PlayStation, Switch Pro and most USB or Bluetooth pads). Press any button on it in the menu and the Controller scheme is selected automatically. The menus work with the D-pad and A. Splashes rumble on pads that support it.
- **Options:** *Invert up/down* for every scheme, and *Mouse sensitivity* for Mouse & Keyboard.
- The game pauses itself when you switch tabs or apps.

## What's new (changelog)

Both the start screen and the pause menu have a **What's new** button listing every update. Tap an update to see what changed in it. A **NEW** badge shows until the player opens it.

To record an update, add an entry at the top of `js/changelog.js`:

```js
{ version: '0.4.0', date: '2026-12-10', title: 'Short headline', changes: ['First change', 'Second change'] },
```

Its version becomes the game version shown at the bottom of the menu.

## Game modes

Press **Play** to choose a mode:

- **Free Swim:** explore the archipelago at your own pace. Discover its 8 places (Palm Island, Turtle Cove, Lighthouse Rock, Arch Rock, the Blue Hole, the Old Shipwreck, the Sunken Ruins and the Kelp Forest) and collect 40 golden shells (a few float in the air and need a jump). Press **M** (or **Map** in the pause menu) for the map. Progress is saved in the browser.
- **Challenges:** six challenges, each with gold, silver and bronze medals. Your best results are saved in the browser.

| Challenge | What to do | Medals |
|---|---|---|
| Reef Rings | swim through 12 rings along the reef | by time |
| Island Lap | a full lap of 19 rings: deep dives, and pink rings in the air that need a jump | by time |
| Race Rio | race Rio the spinner dolphin | win for gold |
| Reef Cup | race Shelly the sea turtle, Rio and Zip the sailfish round the island | 1st, 2nd, 3rd |
| Trick Show | 60 seconds of jumps, spins and combos (jump again within 3 s of landing) | by score |
| Ring Rush | endless rings; each one adds a little less time to the clock | by rings |

- **Story:** a short story in four chapters (see below).
- **Open World:** a brand new ocean every time you play (see below).

### Open World

Every time you choose Open World (or press Restart in it), the game makes a new ocean from a random seed, about the size of Free Swim's archipelago. Nothing is saved: it really is brand new each time.

- **Places:** a start island, plus a lighthouse rock, an arch, a blue hole, a shipwreck, sunken ruins and a kelp forest, and three to five surprises (more islands, lagoons, coral gardens). Each gets a random name, and they are spread at least 115 m apart.
- **Things to do:** discover every place, collect 30 golden shells, collect sparkles, and ride two or three currents between places.
- **Quests:** about five animals have a **!** over their heads. Swim up to one and it asks for help: find something it lost, race it to a nearby place (hold boost to win), or take a present to another animal.
- The map (M) shows the ocean, with **?** for places not found yet and **!** for animals who need help.

How it works: `js/world/openMap.js` lays out the world and its sea floor (pure JS, tested in Node); `js/world/openWorld.js` builds the 3D scenery with the same builders as Free Swim's places; `js/modes/openRun.js` runs the game (it works like a Story chapter, so the story's conversation box, arrow and "This way!" camera all work with it). Add `?open=SEED` to the address to play a particular ocean.

### Story

A young dolphin wakes up in a lagoon with no name. In four short chapters (about 10 minutes in all) it meets the locals. The story has its own small map, **Coral Atoll**: a ring of little islands on a reef around a lagoon, about a fifth the size of Free Swim's archipelago, with two passes out to the open sea (the Old Wreck to the east, the deep Blue to the west).

| Chapter | What happens |
|---|---|
| 1. A Name of Your Own | Shelly the sea turtle asks your name (pick one or type your own; *Kai* by default), you jump through three hoops, then ride the Lagoon Loop current to Rio |
| 2. Rio | copy Rio's tricks (a leap, a spin, a double spin), race him through his cave, and catch a glimpse of Gnash the shark |
| 3. Zip | play tag with Zip the sailfish, open clams to find three pearls, until Gnash bursts in and scares the hatchlings out to the Blue |
| 4. Home Again | find the hatchlings by the drop-off and lead them home while Gnash chases you (if he bumps you, a hatchling swims off), then free Gnash from an old net at the wreck |

Travelling is part of the fun:

- **Currents**: glowing bubble streams that carry you along at speed (round the lagoon, out of the East Pass, in from the Blue), but only when you swim along with them: cross one or swim against it and nothing happens. They show on the map, and while you ride one the arrow follows it until it's time to get off.
- **Sparkle trails**: glowing plankton along the routes and in the currents; each one in a row chimes a note higher, and they come back after a while.
- **Gnash**: swims faster than you cruise but slower than you boost, gives up after a while, and can't find you in the Kelp Grove.

Characters talk in a conversation box: tap it, or press Space, Enter, A or the Jump button to continue. When a new goal is far away, the camera flies over to show it ("This way!"), then swoops back with the dolphin facing that way; tap or press Space to skip, or turn it off with **Show the way** in Settings. An objective at the top, a beam of light and an arrow show where to go. Each chapter leads straight into the next; progress and the name are saved, and finished chapters can be replayed from the Story menu. The story is in `js/modes/story.js` and `js/modes/storyFeatures.js` (both run in Node); `tests/story.test.mjs` checks every spot is open water, that the currents carry you, and has an autopilot play the whole story.

### Achievements

**Achievements** on the title screen lists 29 achievements in four separate sets, each in its own tab:

| Set | Examples |
|---|---|
| 🧭 Free Roam | discover places, collect golden shells, dive 40 m deep, jump through Arch Rock, swim 10 km |
| 🐬 Tricks | first leap, double and triple spins, big air, long hang time, 100 jumps |
| 🏅 Challenges | first gold, beat Rio, win the Reef Cup, a 3x trick combo, a medal (or gold) in every challenge |
| 📖 Story | finish chapter 1, meet Shelly, Rio and Zip, finish the story |

Unlocked achievements and the stats behind them are saved in the browser. They're defined in `js/modes/achievements.js`; `tests/achievements.test.mjs` checks them, including that the hardest trick goals can really be reached.

### Settings

Controls, invert up/down, music and sound volume are on the **Settings** screen (from the title screen or the pause menu).

The next ring is gold, with a beam of light above it. An arrow under the clock points to it when it's off screen. Challenges, courses, medal times and rival speeds are in `js/modes/challenges.js`. `tests/challenges.test.mjs` checks them with an autopilot that drives the real dolphin: every course can be finished, the autopilot earns gold and beats the rivals, and a slower swimmer doesn't.

## Sound and music

- **Music:** real, royalty-free tracks by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The licence only requires a credit, which is shown in the game's **Credits** page and in `assets/music/CREDITS.txt`.
- **Plays alongside your own music:** on phones the game doesn't stop Spotify or other apps. Music plays through Web Audio (an `<audio>` element would take over the phone's audio), and on iPhone the page asks for the "ambient" audio session. To fit in memory, each song is cut into 20-second pieces (1 s overlap) that load just before they're needed and are lined up to the exact sample. About 12 MB in total.
  - Title screen: "Island Meet and Greet"
  - In game (shuffled): "Moonlight Beach", "Tiki Bar Mixer", "Rainbows"
- **Sound effects** are generated in code (`js/audio/synth.js`), so there are no sound files to download.
- Browsers only allow sound after the player clicks, taps or presses a key, so audio starts on the first interaction.
- To change the music, cut the new song into 20-second pieces with 1 s of overlap (`00.mp3`, `01.mp3`, ...) in a folder under `assets/music/`, then update the lists at the top of `js/audio/sound.js` and the credits.

## Project layout

```
index.html           page, HUD, touch controls, title screen
css/style.css        all UI styling
lib/                 vendored three.js r160 (MIT): the only dependency
assets/music/        music tracks (Kevin MacLeod, CC BY 4.0; see CREDITS.txt there)
assets/icons/        app icon (icon.svg) and its PNG sizes for home screens and browser tabs
manifest.webmanifest app name, icon, full screen + landscape when added to a home screen
js/
  main.js            bootstrap, game states (title / playing / paused), main loop, adaptive resolution
  config.js          ALL gameplay tuning (speeds, turning, jump, camera)
  changelog.js       update history for the "What's new" screen (newest first)
  version.js         'dev' locally; replaced with a build number when published
  core/
    utils.js         math, seeded random, noise (no three.js, so it runs in Node)
    geometry.js      procedural modelling: build parts, colour faces, merge into one mesh
    settings.js      saved player settings (control scheme, invert, mouse sensitivity)
    followCamera.js  third-person orbit camera (smooths angles, not position)
  input/
    input.js         picks the active scheme; every scheme outputs {x, y, boost, jump}
    keyboardMouse.js mouse aim (pointer lock), W A S D move
    gamepad.js       Gamepad API: steering, buttons, menu navigation, rumble
    touch.js         floating joystick + Boost / Jump buttons
  dolphin/
    model.js         procedural low-poly dolphin + GPU swim animation (vertex shader)
    controller.js    movement: swim, turn, boost, dive, surface, breach, air, spins
  world/
    heights.js       the map's height function (islands, reefs, Blue Hole...) and wave function, shared by physics + rendering; PLACES lists the named places
    materials.js     shared flat-shaded material with caustics, depth tint and sway
    terrain.js       sea floor + islands as 100 m tiles, each as detailed as it needs to be
    water.js         ocean surface shader (depth colours, foam, glints, view from below)
    sky.js           gradient sky dome + low-poly clouds
    island.js        palms, bushes, rocks, beach hut, jetty
    reef.js          corals, sponges, tube corals, urchins, clams, kelp forests, seagrass meadows, fish schools
    sealife.js       turtles, manta rays, stingrays, jellyfish, beach crabs, seagulls (GPU-animated)
    characters.js    named animal characters (rival dolphins, Shelly the turtle, Zip the sailfish)
    atmosphere.js    above/below-water switch: fog, light shafts, floating particles
    places.js        Turtle Cove, Lighthouse Rock, Arch Rock, Blue Hole, shipwreck, ruins, kelp forest, open sea floor
    storyMap.js      Coral Atoll's shape (Story mode's own map; runs in Node)
    storyWorld.js    Coral Atoll's scenery: islands, coral, Rio's Cave, the Old Wreck, kelp, fish
    openMap.js       Open World: lays out a brand new ocean from a seed (places, names, sea floor, shells, currents, quests; runs in Node)
    openWorld.js     Open World's scenery, built with the same builders as Free Swim's places
    world.js         puts the environment together (and switches between the maps)
    collision.js     solid rocks and structures: a grid of their triangles, and pushing the dolphin out of them
  audio/sound.js     music (streamed, crossfaded, muffled underwater), ocean ambience, when sounds play
  audio/synth.js     sound effects made in code with Web Audio: splashes, swooshes, bubbles, whistles, clicks, menu notes
  fx/splash.js       spray, foam rings and bubbles (fixed-size pools)
  ui/hud.js          depth / speed readout and jump toasts
  ui/map.js          the map screen
  ui/menu.js         title screen, mode picker, challenge list, results, pause menu, settings, achievements
  modes/
    challenges.js    the challenges: courses, rules, rival racing, scoring, medals, saved bests (runs in Node)
    challengeView.js rings, light beam, rivals with name tags, challenge HUD and countdown
    explore.js       Free Swim goals: place discoveries and golden shells (runs in Node)
    exploreView.js   the golden shells
    achievements.js  achievement sets, goals, stats and unlocking (runs in Node)
    story.js         Story mode: chapters, mini-games, conversations, objectives, characters' movement, saving (runs in Node)
    storyFeatures.js Coral Atoll's currents, sparkle trails and Gnash the shark's chase (runs in Node)
    openRun.js       Open World: discoveries, shells, sparkles and the animals' quests (runs in Node)
    storyView.js     story (and Open World) characters, hoops, clams, net, currents, sparkles, conversation box, name picker
tools/stamp.py       version-stamps a copy of the site for publishing (cache-busting)
.github/workflows/   GitHub Pages publishing
tests/
  sim.test.mjs       headless gameplay + model tests (Node)
  achievements.test.mjs  achievement sets and unlocking (Node)
  story.test.mjs     story places, currents, sparkles, Gnash, and an autopilot that plays the whole story (Node)
  open.test.mjs      Open World: worlds differ by seed, everything is in open water, and every place, shell and quest can be done (Node)
  collision.test.mjs rocks and structures are solid: the dolphin slides along them (Node)
  withScenery.mjs    builds both maps' scenery so `npm run test:solid` reruns the autopilots with rocks solid
  challenges.test.mjs challenge courses, medals and rivals, checked with an autopilot (Node)
  smoke.mjs          browser test: plays with each control scheme (simulated controller too), checks for errors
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
npm test          # gameplay + model tests in Node (no browser needed), then again with the rocks solid
npm run test:solid  # just the autopilots, with both maps' scenery built so rocks and structures are solid
npm run smoke     # browser smoke test with Playwright; screenshots go to tests/screens/
```

## Tuning the feel

Every number that affects how the dolphin moves is in `js/config.js`, with comments. For example:

- `cruiseSpeed` and `boostSpeed`: how fast the dolphin swims
- `turnRate`: how sharply it turns
- `leapSpeed`, `leapPitch` and `gravity`: how high and long jumps are
- `CAMERA.distance` and `CAMERA.height`: how the camera follows
- `CAMERA.yawResponse`: how fast the camera swings round behind the dolphin
- `AIM_PER_PIXEL` in `js/input/keyboardMouse.js`: how far the view turns per pixel of mouse movement; `aimGain` / `aimTurnResponse` in `js/config.js`: how quickly the dolphin turns to face the aim
- `DOLPHIN.moveAccel`: how quickly the dolphin speeds up with W
- `DOLPHIN.rollSpring` and `DOLPHIN.rollDamping`: how the dolphin leans into turns (lower damping = more sway). The rest of its body motion (tail rhythm, head nod, glide) is in `animate()` in `js/dolphin/controller.js`

## Next steps (ideas)

- More sea life around the new places (mantas at the Blue Hole, fish at the wreck)
- Collectibles (shells) and more challenges
- Sea life to interact with (swim with turtles, a pod of wild dolphins)
- More settings: touch control size and graphics quality
- Package for Google Play with [Capacitor](https://capacitorjs.com/docs/android): wrap the web app as an Android app, add an icon and splash screen, and lock to landscape
