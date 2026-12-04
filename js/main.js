// Dolphin Days: bootstrap and main loop.
import * as THREE from '../lib/three.module.min.js';
import { createWorld } from './world/world.js';
import { createDolphin } from './dolphin/model.js';
import { DolphinController } from './dolphin/controller.js';
import { FollowCamera } from './core/followCamera.js';
import { Input } from './input/input.js';
import { WaterFX } from './fx/splash.js';
import { Hud } from './ui/hud.js';
import { Menu } from './ui/menu.js';
import { loadSettings } from './core/settings.js';
import { VERSION } from './version.js';
import { GAME_VERSION } from './changelog.js';
import { Sound } from './audio/sound.js';
import { waveH, ARCH } from './world/heights.js';
import { Achievements, loadAchievements } from './modes/achievements.js';
import { ChallengeRun, challengeById, loadProgress, saveResult } from './modes/challenges.js';
import { ChallengeView } from './modes/challengeView.js';
import { Explore, loadExplore, SHELLS } from './modes/explore.js';
import { ShellsView } from './modes/exploreView.js';
import { StoryRun, CHAPTERS, loadStory, saveStory } from './modes/story.js';
import { CURRENTS } from './modes/storyFeatures.js';
import { ATOLL } from './world/storyMap.js';
import { StoryView } from './modes/storyView.js';
import { Guide } from './core/guide.js';
import { generateOpenWorld, newSeed } from './world/openMap.js';
import { OpenRun } from './modes/openRun.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const params = new URLSearchParams(location.search);

// ---------- renderer (mobile friendly: capped pixel ratio, adapted at runtime) ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
const MAX_PR = Math.min(devicePixelRatio || 1, isTouch ? 2 : 1.5);
let pixelRatio = Math.min(MAX_PR, isTouch ? 1.5 : 1.5);
renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2500);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- game objects ----------
const world = createWorld(scene);
const dolphin = createDolphin();
scene.add(dolphin.mesh);
const ctrl = new DolphinController();
const follow = new FollowCamera(camera);
const fx = new WaterFX(scene);
const hud = new Hud($('hud'));
const settings = loadSettings();
const input = new Input({
  canvas, settings,
  touchUi: { layer: $('touch'), stickBase: $('stickBase'), stickKnob: $('stickKnob'), boostBtn: $('boostBtn'), jumpBtn: $('jumpBtn') },
});

// ---------- adaptive resolution: keep the frame rate smooth on slower phones ----------
const perf = { frames: 0, time: 0, fps: 60 };
function adaptQuality(dt) {
  perf.frames++; perf.time += dt;
  if (perf.time < 2) return;
  perf.fps = Math.round(perf.frames / perf.time);
  perf.frames = 0; perf.time = 0;
  let next = pixelRatio;
  if (perf.fps < 45 && pixelRatio > 0.75) next = Math.max(0.75, pixelRatio - 0.25);
  else if (perf.fps > 58 && pixelRatio < MAX_PR) next = Math.min(MAX_PR, pixelRatio + 0.25);
  if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(pixelRatio); resize(); }
}

// ---------- challenges ----------
const progress = loadProgress();
const chalView = new ChallengeView(scene, {
  panel: $('chal'), main: $('chalMain'), sub: $('chalSub'), arrow: $('chalArrow'), dist: $('chalDist'),
  count: $('countdown'), tags: $('tags'), hint: $('jumpHint'),
});
let run = null, resultsTimer = 0;

// ---------- story ----------
const storySave = loadStory();
const storyView = new StoryView(scene, {
  panel: $('story'), chap: $('storyChap'), obj: $('storyObj'), arrow: $('storyArrow'), dist: $('storyDist'), tags: $('tags'),
  talk: $('talk'), face: document.querySelector('#talk .face'), who: document.querySelector('#talk .who'), text: document.querySelector('#talk .text'), more: document.querySelector('#talk .more'),
  prompt: $('namePrompt'), nameInput: $('nameInput'), ideas: $('nameIdeas'), nameOk: $('nameOk'), card: $('chapterCard'), sparkles: $('hudSparkles'),
});
let story = null, storyEndTimer = 0, talkShownAt = 0;   // (an Open World run is a story too: story.open)
let openShells = null;   // the golden shells of the current Open World
// tap / Space / A / Enter: show the whole line, or go on to the next one
function storyAdvance() {
  if (!story || !story.dialog || state !== 'playing') return;
  if (performance.now() - talkShownAt < 350) return;   // don't skip a line by accident (e.g. still pressing jump)
  if (storyView.typing) { storyView.finishTyping(); talkShownAt = performance.now() - 200; return; }
  story.advance();
}
storyView.onAdvance = storyAdvance;
storyView.onName = (name) => {
  if (!story) return;
  story.setName(name);
  saveStory(storySave);
  if (input.scheme === 'kbm') input.kbm.lock();   // the click on "That's me!" lets us capture the mouse again
};
addEventListener('keydown', (e) => { if (story && e.target?.tagName !== 'INPUT' && (e.code === 'Enter' || e.code === 'Space')) { guide.skip(); storyAdvance(); } });
addEventListener('pointerdown', () => guide.skip());
// "This way!": when a new goal appears far away, the camera flies over to show it, then the dolphin
// faces that way
const guide = new Guide({ root: $('guide') });
guide.onTurn = (g) => {
  ctrl.yaw = Math.atan2(g.x - ctrl.pos.x, g.z - ctrl.pos.z); ctrl.yawRate = 0;
  ctrl.pitch = Math.max(-0.6, Math.min(0.6, Math.atan2(g.y - ctrl.pos.y, Math.hypot(g.x - ctrl.pos.x, g.z - ctrl.pos.z))));
  follow.first = true; input.resetMouse();
};
function showTheWay() {
  const g = story && story.target;
  if (!g || story.dialog || story.prompt || ctrl.mode !== 'swim' || !settings.guide) return;
  if (Math.hypot(g.x - ctrl.pos.x, g.z - ctrl.pos.z) < 20) return;   // close by: no need
  guide.start(camera, ctrl.pos, g);
}
addEventListener('mousedown', (e) => { if (story && story.dialog && input.scheme === 'kbm' && input.kbm.locked && e.button === 0) storyAdvance(); });

// ---------- free swim: places to discover, golden shells to collect ----------
const explore = new Explore(loadExplore());
const shells = new ShellsView(scene);
shells.sync(explore);
const ach = new Achievements(loadAchievements());
const achCtx = () => ({ explore, progress });
const achQueue = [];
let achTimer = 0, achSaveTimer = 0;
// show unlocked achievements one at a time
function updateAchievements(dt) {
  if (state === 'playing' || state === 'results') for (const a of ach.check(achCtx())) achQueue.push(a);
  if ((achSaveTimer -= dt) <= 0) { achSaveTimer = 5; ach.persist(); }
  if (achTimer > 0 && (achTimer -= dt) <= 0) $('achPop').classList.remove('show');
  if (achTimer <= 0 && achQueue.length) {
    const a = achQueue.shift();
    const pop = $('achPop');
    pop.querySelector('.ic').textContent = a.icon;
    pop.querySelector('b').textContent = a.name;
    pop.classList.remove('show'); void pop.offsetWidth; pop.classList.add('show');
    sound.ui('achieve'); input.rumble(0.2);
    ach.persist(true);
    achTimer = 3.2;
  }
}
function updateShellHud() { $('hudShells').textContent = `Golden shells ${explore.shellCount} / ${SHELLS.length}`; }
updateShellHud();

// ---------- game state: 'title' -> 'playing' <-> 'paused'; challenges end in 'results' ----------
let state = 'title', time = 0, last = performance.now(), pausedAt = 0;
const idleInput = { x: 0, y: 0, boost: false, jump: false };
const holdInput = { x: 0, y: 0, boost: false, jump: false, throttle: 0 }; // waiting at the start line
const debug = { paused: false, freeCam: false, freezeRun: false };
const body = document.body;

const sound = new Sound(settings);
function enterPlay() {
  state = 'playing';
  sound.setMusic('game');
  menu.hide();
  $('hud').classList.remove('hidden');
  body.classList.add('playing');
  body.classList.remove('paused');
  if (input.scheme === 'kbm') input.kbm.lock(); // needs the click that got us here
}
// Title screen "Play": choose a mode
function start() {
  if (state !== 'title') return;
  menu.openModes();
}
function startFree() {
  if (state !== 'title') return;
  endChallenge();
  ctrl.reset(); follow.first = true; input.resetMouse();
  begin();
}
function startChallenge(id) {
  const def = challengeById(id);
  if (!def) return;
  if (state === 'paused' || state === 'results') leaveToTitle();
  endChallenge();
  run = new ChallengeRun(def, (Math.random() * 1e9) | 0);
  ctrl.reset();
  ctrl.pos.x = run.start.x; ctrl.pos.y = run.start.y; ctrl.pos.z = run.start.z; ctrl.yaw = run.start.yaw;
  ctrl.speed = 0;
  follow.first = true; input.resetMouse();
  chalView.start(run);
  sound.ui('tick');
  chalView.countdown('3');
  begin();
}
function endChallenge() { run = null; chalView.clear(); endStory(); }
function endStory() {
  story = null; storyView.clear(); storyEndTimer = 0; guide.finish(); world.setMap('main');
  world.dropOpen(); openShells?.dispose(); openShells = null;
}
// Open World: a brand new ocean every time
function startOpen(seed = newSeed()) {
  if (state === 'paused' || state === 'results') leaveToTitle();
  endChallenge();
  const W = generateOpenWorld(seed);
  world.setMap('open', W);
  story = new OpenRun(W, storySave);
  openShells?.dispose();
  openShells = new ShellsView(scene, W.shells);
  ctrl.reset();
  const st = W.spawn;
  ctrl.pos.x = st.x; ctrl.pos.y = st.y; ctrl.pos.z = st.z; ctrl.yaw = st.yaw;
  follow.first = true; input.resetMouse();
  storyView.start(story);
  storyView.endCard('A brand new ocean!');
  begin();
  handleStoryEvents(story.take());
}
function startStory(i) {
  if (!CHAPTERS[i]) return;
  if (state === 'paused' || state === 'results') leaveToTitle();
  endChallenge();
  world.setMap('story');   // Coral Atoll, the story's own map
  story = new StoryRun(i, storySave);
  ctrl.reset();
  const st = story.start;
  ctrl.pos.x = st.x; ctrl.pos.y = st.y; ctrl.pos.z = st.z; ctrl.yaw = st.yaw;
  follow.first = true; input.resetMouse();
  storyView.start(story);
  storyView.chapterCard(i);
  begin();
  handleStoryEvents(story.take());
}
// story events (from starting a step, or from update)
function handleStoryEvents(events) {
  for (const e of events) {
    if (e.type === 'say') { guide.finish(); storyView.say(e.who, e.text, story.name); talkShownAt = performance.now(); sound.ui('move'); }
    if (e.type === 'namePrompt') { input.kbm.unlock(); storyView.askName(storySave.name); }
    if (e.type === 'named') hud.show(`Hello, ${e.name}!`, true);
    if (e.type === 'objective') { storyView.hideTalk(); if (e.fresh) showTheWay(); }
    if (e.type === 'ring') { sound.ui('ring'); fx.bubbleBurst(e.x, Math.min(e.y, -0.5), e.z, 16); input.rumble(0.25); }
    if (e.type === 'pearl') { sound.ui('shell'); fx.bubbleBurst(e.x, Math.min(e.y, -0.3), e.z, 18); hud.show(`Pearl ${e.count} / ${e.total}`); input.rumble(0.25); }
    if (e.type === 'found') { sound.ui('shell'); fx.bubbleBurst(e.x, Math.min(e.y, -0.3), e.z, 14); hud.show(`Hatchling ${e.count} / ${e.total}`); input.rumble(0.25); }
    if (e.type === 'arch') sound.ui('trick');
    if (e.type === 'sparkle') {
      sound.sparkle(e.streak);
      if (e.streak >= 5 && e.streak % 5 === 0) hud.show(`${e.streak} sparkles in a row!`, e.streak >= 10);
    }
    if (e.type === 'ride') { sound.ui('go'); hud.show('Wheee!'); input.rumble(0.3); }
    if (e.type === 'copied') { sound.ui('trick'); hud.show(e.round === e.total ? 'Perfect copy!' : 'Copied it!', e.round === e.total); }
    if (e.type === 'tryAgain') hud.show(e.text);
    if (e.type === 'tag') { sound.ui('ring'); fx.bubbleBurst(e.x, Math.min(e.y, -0.5), e.z, 16); hud.show(`Tag! ${e.count} / ${e.total}`, e.count === e.total); input.rumble(0.3); }
    if (e.type === 'clam') {
      sound.ui('pop'); fx.bubbleBurst(e.x, e.y, e.z, 10);
      if (e.pearl) { sound.ui('shell'); hud.show(`A pearl! ${e.count} / ${e.total}`); input.rumble(0.25); } else hud.show('Empty... try another!');
    }
    if (e.type === 'knot') { sound.ui('ring'); fx.bubbleBurst(e.x, e.y, e.z, 14); hud.show(`Snip! ${e.count} / ${e.total}`); input.rumble(0.3); }
    if (e.type === 'freed') sound.ui('discover');
    if (e.type === 'gnashSpotted') { sound.ui('uhoh'); hud.show('Gnash spotted you!', true); follow.addShake(0.25); input.rumble(0.4); }
    if (e.type === 'gnashLost') { sound.ui('phew'); hud.show('Phew! He lost you.'); }
    if (e.type === 'gnashBump') { sound.ui('uhoh'); hud.show('Bump! A hatchling swam off!', true); follow.addShake(0.9); input.rumble(0.8); fx.bubbleBurst(e.x, e.y, e.z, 30); }
    if (e.type === 'npcSplash') fx.splash(e.x, e.z, 0.7, time);
    if (e.type === 'met') ach.max('storyFriends', ['shelly', 'rio', 'zip'].every((id) => storySave.met.includes(id)) ? 1 : 0);
    if (e.type === 'chapterDone') onChapterDone(e.index);
    // Open World
    if (e.type === 'discover') { hud.show(`Discovered: ${e.place.name}`, true); sound.ui('discover'); input.rumble(0.3); }
    if (e.type === 'shell') {
      hud.show(`Golden shell ${e.count} / ${e.total}`, e.count % 10 === 0);
      sound.ui('shell'); fx.bubbleBurst(e.x, Math.min(e.y, -0.3), e.z, 18); input.rumble(0.25);
    }
    if (e.type === 'quest') { sound.ui('go'); if (e.race) { hud.show('GO!', true); input.rumble(0.3); } }
    if (e.type === 'questItem') { sound.ui('shell'); fx.bubbleBurst(e.x, Math.min(e.y, -0.3), e.z, 18); hud.show(`Found the ${e.thing}!`); input.rumble(0.25); }
    if (e.type === 'questDone') { sound.ui('finish'); hud.show(`Friends helped: ${e.count} / ${e.total}`, true); ach.add('openQuests'); }
    if (e.type === 'raceLost') sound.ui('lose');
    if (e.type === 'allDone') { sound.ui('achieve'); hud.show('You did everything in this ocean! Restart for a brand new one.', true); }
  }
}
function onChapterDone(index) {
  storyView.hideTalk();
  storySave.chapter = Math.max(storySave.chapter, index + 1);
  if (index === 0) ach.max('storyStarted', 1);
  sound.ui('finish');
  const nextIndex = index + 1;
  if (nextIndex >= CHAPTERS.length) {
    storySave.done = true;
    ach.max('storyDone', 1);
    saveStory(storySave);
    storyView.endCard('The End');
    storyEndTimer = 3.2;
    return;
  }
  saveStory(storySave);
  // the next chapter follows straight on, from right here
  const nextRun = new StoryRun(nextIndex, storySave);
  storyView.continueWith(nextRun);
  story = nextRun;
  storyView.chapterCard(nextIndex);
  handleStoryEvents(story.take());
}
function begin() {
  enterPlay();
  if (input.scheme === 'touch') {
    // best effort: fullscreen + landscape on phones (ignored where unsupported)
    document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
}
function pause() {
  if (state !== 'playing') return;
  state = 'paused'; pausedAt = performance.now();
  body.classList.add('paused');
  sound.setPaused(true);
  input.kbm.unlock();
  menu.show('pause');
  ach.persist();
}
function resume() { if (state === 'paused') enterPlay(); }
function restart() {
  if (run) { const id = run.def.id; state = 'title'; startChallenge(id); return; }
  if (story && story.open) { state = 'title'; startOpen(); return; }
  if (story) { const i = story.index; state = 'title'; startStory(i); return; }
  ctrl.reset(); follow.first = true; input.resetMouse(); enterPlay();
}
function leaveToTitle() {
  state = 'title';
  endChallenge();
  ctrl.reset(); follow.first = true; input.resetMouse();
  input.kbm.unlock();
  $('hud').classList.add('hidden');
  body.classList.remove('playing', 'paused');
}
// back to the title screen (the dolphin starts fresh next time you press Play)
function toMainMenu() {
  if (state !== 'paused' && state !== 'results') return;
  leaveToTitle();
  sound.setMusic('menu');
  menu.show('title');
}
// the story is over
function showStoryEnd() {
  state = 'results';
  input.kbm.unlock();
  body.classList.remove('playing');
  $('hud').classList.add('hidden');
  storyView.clear();
  story = null;
  sound.setPaused(true);
  menu.showStoryEnd();
}
// a challenge is over: save the result and show it
function showResults() {
  state = 'results';
  input.kbm.unlock();
  body.classList.remove('playing');
  $('hud').classList.add('hidden');
  sound.setPaused(true);
  const r = run.result;
  const best = saveResult(progress, r);
  ach.add('challengesDone');
  menu.showResults(run.def, r, best);
}

// the map screen in Open World: this ocean's places (a "?" until found), currents and the goal
function openMapInfo() {
  const W = story.world;
  return {
    radius: 600, currents: story.currents, target: story.target,
    places: W.places.map((p) => ({ x: p.x, z: p.z, name: story.found.has(p.id) ? p.name : '?', unknown: !story.found.has(p.id) })),
    friends: Object.values(story.npcs).filter((n) => !n.friend.quest.done).map((n) => n.pos),
    info: `${story.found.size} / ${W.places.length} places  ·  ${story.got.size} / ${story.shellTotal} golden shells  ·  ${story.questsDone} / ${story.questTotal} friends helped`,
  };
}
const menu = new Menu($('menu'), {
  input, settings, sound, progress, onPlay: start, achievements: ach, achContext: achCtx,
  mapInfo: () => ({
    explore, pos: ctrl.pos, yaw: ctrl.yaw, shellTotal: SHELLS.length,
    story: story && story.open ? openMapInfo() : story && {
      radius: 230, currents: CURRENTS, target: story.target,
      places: Object.values(ATOLL).filter((p) => p.name !== 'Rio\'s Rock'),
      info: `Coral Atoll  ·  \u2728 ${story.sparkles.count} sparkles  ·  ride the dotted currents!`,
    },
  }), onResume: resume, onRestart: restart, onMainMenu: toMainMenu,
  onFreeSwim: startFree, onOpen: () => startOpen(), onChallenge: startChallenge, story: storySave, onStory: startStory,
  onStoryEndFree: () => { leaveToTitle(); startFree(); },
});
$('version').textContent = `v${GAME_VERSION}` + (VERSION === 'dev' ? ' (dev)' : ` · build ${VERSION}`);
$('menuBtn').addEventListener('click', pause);
input.kbm.onLockChange = (locked) => {
  body.classList.toggle('locked', locked);
  if (!locked && state === 'playing' && input.scheme === 'kbm' && !storyView.prompting) pause(); // (the name picker frees the mouse on purpose) // Esc releases the mouse -> menu
};
addEventListener('keydown', (e) => {
  if (e.target?.tagName === 'INPUT' && e.code !== 'Escape') return;   // typing a name
  if (e.code === 'Escape' && menu.visible && $('menu').dataset.view !== 'main') { sound.ui('back'); menu.back(); return; }
  if (e.code === 'KeyM' && state === 'playing') { pause(); menu.openMap(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'playing') pause();
    else if (state === 'paused' && performance.now() - pausedAt > 300) resume();
  } else if (state === 'title' && e.code === 'Enter') start();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------- main loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;

  input.poll();
  if (menu.visible) menu.update();
  else if (state === 'playing' && input.gamepad.pressed('START')) pause();

  const playing = state === 'playing';
  if (playing) input.follow(ctrl, dt);
  let inp = playing ? input.update(dt) : idleInput;
  if (run && playing && run.inputLocked) inp = holdInput;              // waiting for GO
  if (run && run.state === 'done') inp = idleInput;                     // race over: cruise along
  if (story && playing) {
    if (story.dialog && inp.jump) storyAdvance();                       // jump / A / the touch jump button continue a conversation
    if (guide.active && inp.jump) guide.skip();
    if (storyView.prompting) storyView.pollPad(input.gamepad);
    if (story.inputLocked || story.state === 'done' || guide.active) inp = holdInput;   // stay put while talking
    else if (ctrl.mode === 'swim') inp = { ...inp, flow: story.flow(ctrl.pos, ctrl.yaw) }; // currents carry you along
  }
  const events = debug.paused || state === 'paused' ? [] : ctrl.update(dt, inp, time);
  for (const e of events) {
    if (e.type === 'breach') { fx.splash(e.x, e.z, e.power * 0.6, time); input.rumble(e.power * 0.3); }
    if (e.type === 'blow') fx.blow(e.x, e.y, e.z);
    if (e.type === 'splash') ach.onSplash(e);
    if (e.type === 'splash') { fx.splash(e.x, e.z, e.power, time); fx.bubbleBurst(e.x, -1, e.z, 25); follow.addShake(e.power * 0.6); input.rumble(e.power * 0.8); }
    if (e.type === 'bump') { follow.addShake(0.3); input.rumble(0.4); }
    if (e.type === 'respawn') {
      // landed on the island: back into the sea where the jump started
      follow.first = true; input.resetMouse();
      const f = $('fade'); f.classList.remove('show'); void f.offsetWidth; f.classList.add('show');
      hud.show('Back to the sea!');
      fx.bubbleBurst(e.x, ctrl.pos.y, e.z, 20);
      input.rumble(0.5);
    }
  }
  if (run && state !== 'paused' && !debug.freezeRun) {
    const ce = run.update(dt, ctrl, events);
    chalView.onEvents(ce);
    for (const e of ce) {
      if (e.type === 'count') sound.ui('tick');
      if (e.type === 'go') { sound.ui('go'); input.rumble(0.3); }
      if (e.type === 'ring') { sound.ui('ring'); fx.bubbleBurst(e.x, Math.min(e.y, -0.5), e.z, 16); input.rumble(0.25); if (e.bonus) hud.show(`+${e.bonus.toFixed(1)} s`); }
      if (e.type === 'trick') { ach.max('maxCombo', e.combo || 1); sound.ui('trick'); hud.show(`+${e.points}${e.combo > 1 ? `  x${e.combo} combo!` : ''}`, e.combo > 1 || e.spins >= 2); }
      if (e.type === 'finish') {
        const r = e.result;
        sound.ui(r.medal >= 0 ? 'finish' : 'lose');
        hud.show(r.timeUp ? "Time's up!" : r.type === 'race' && r.place === 1 ? 'You win!' : 'Finish!', true);
        resultsTimer = 1.8;
      }
    }
    if (run.state === 'done' && state === 'playing' && (resultsTimer -= dt) <= 0) showResults();
  }
  if (story && state !== 'paused') {
    handleStoryEvents(story.update(dt, ctrl, events));
    if (storyEndTimer > 0 && state === 'playing' && (storyEndTimer -= dt) <= 0) showStoryEnd();
  }
  // achievement stats
  if (playing && !debug.paused) {
    if (ctrl.mode === 'swim') { ach.add('distance', ctrl.speed * dt); ach.max('maxDepth', -ctrl.pos.y); }
    else if (ctrl.pos.y > 1 && world.map === 'main' && Math.hypot(ctrl.pos.x - ARCH.x, ctrl.pos.z - ARCH.z) < 7) ach.max('arch', 1);
  }
  updateAchievements(dt);
  // free swim: discoveries and shells
  if (!run && !story && playing) {
    for (const e of explore.update(ctrl.pos)) {
      if (e.type === 'discover') { hud.show(`Discovered: ${e.place.name}`, true); sound.ui('discover'); input.rumble(0.3); }
      if (e.type === 'shell') {
        shells.sync(explore); updateShellHud();
        hud.show(`Golden shell ${e.count} / ${e.total}`, e.count % 10 === 0);
        sound.ui('shell'); fx.bubbleBurst(e.x, Math.min(e.y, -0.3), e.z, 18); input.rumble(0.25);
      }
      if (e.type === 'allShells') hud.show('You found every golden shell!', true);
    }
  }
  // the usual jump / spin toasts (in Trick Show the points take their place)
  if (!(run && run.def.type === 'tricks')) hud.onEvents(events);
  sound.onEvents(events, playing);

  dolphin.sync(ctrl);
  if (!debug.freeCam) follow.update(dt, ctrl, time, state === 'title' ? null : input.aim);
  if (guide.active) { if (state === 'paused') guide.stop(); else guide.apply(dt, camera); }
  world.update(dt, time, camera, ctrl.pos);
  if (run) chalView.update(dt, time, camera);
  if (story) storyView.update(dt, time, camera);
  shells.group.visible = !run && !story;
  $('hudShells').classList.toggle('hidden', !!run || !!story);
  if (!run && !story) shells.update(dt, time);
  if (openShells) {
    openShells.group.visible = !!(story && story.open);
    if (openShells.group.visible) { openShells.collected = story.got; openShells.update(dt, time); }
  }
  fx.update(dt, time, ctrl);
  sound.update(dt, ctrl, camera.position.y < waveH(camera.position.x, camera.position.z, time), playing);
  hud.update(dt, ctrl, perf.fps);
  adaptQuality(dt);
  renderer.render(scene, camera);
}

requestAnimationFrame(frame);
if (params.has('play')) startFree();
else if (params.get('challenge')) startChallenge(params.get('challenge'));
else if (params.has('story')) startStory(Number(params.get('story')) || 0);
else if (params.has('open')) startOpen(Number(params.get('open')) || newSeed());

// handles for automated tests / debugging in the console
window.__dd = {
  THREE, scene, camera, renderer, ctrl, input, follow, world, menu, debug, settings, sound, progress, chalView, explore, shells, ach, storyView, storySave, startStory, startOpen, guide, get story() { return story; },
  get run() { return run; }, startChallenge, startFree,
  get state() { return state; }, pause, resume, get fps() { return perf.fps; },
};
