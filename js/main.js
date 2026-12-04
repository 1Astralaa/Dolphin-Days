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
import { waveH } from './world/heights.js';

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

// ---------- game state: 'title' -> 'playing' <-> 'paused' ----------
let state = 'title', time = 0, last = performance.now(), pausedAt = 0;
const idleInput = { x: 0, y: 0, boost: false, jump: false };
const debug = { paused: false, freeCam: false };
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
function start() {
  if (state !== 'title') return;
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
}
function resume() { if (state === 'paused') enterPlay(); }
function restart() { ctrl.reset(); follow.first = true; input.resetMouse(); enterPlay(); }
// back to the title screen (the dolphin starts fresh next time you press Play)
function toMainMenu() {
  if (state !== 'paused') return;
  state = 'title';
  ctrl.reset(); follow.first = true; input.resetMouse();
  input.kbm.unlock();
  $('hud').classList.add('hidden');
  body.classList.remove('playing', 'paused');
  sound.setMusic('menu');
  menu.show('title');
}

const menu = new Menu($('menu'), { input, settings, sound, onPlay: start, onResume: resume, onRestart: restart, onMainMenu: toMainMenu });
$('version').textContent = `v${GAME_VERSION}` + (VERSION === 'dev' ? ' (dev)' : ` · build ${VERSION}`);
$('menuBtn').addEventListener('click', pause);
input.kbm.onLockChange = (locked) => {
  body.classList.toggle('locked', locked);
  if (!locked && state === 'playing' && input.scheme === 'kbm') pause(); // Esc releases the mouse -> menu
};
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && menu.visible && $('menu').dataset.view !== 'main') { sound.ui('back'); menu.closeNews(); return; }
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
  const inp = playing ? input.update(dt) : idleInput;
  const events = debug.paused || state === 'paused' ? [] : ctrl.update(dt, inp, time);
  for (const e of events) {
    if (e.type === 'breach') { fx.splash(e.x, e.z, e.power * 0.6, time); input.rumble(e.power * 0.3); }
    if (e.type === 'blow') fx.blow(e.x, e.y, e.z);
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
  hud.onEvents(events);
  sound.onEvents(events, playing);

  dolphin.sync(ctrl);
  if (!debug.freeCam) follow.update(dt, ctrl, time);
  world.update(dt, time, camera, ctrl.pos);
  fx.update(dt, time, ctrl);
  sound.update(dt, ctrl, camera.position.y < waveH(camera.position.x, camera.position.z, time), playing);
  hud.update(dt, ctrl, perf.fps);
  adaptQuality(dt);
  renderer.render(scene, camera);
}

requestAnimationFrame(frame);
if (params.has('play')) start();

// handles for automated tests / debugging in the console
window.__dd = { THREE, scene, camera, renderer, ctrl, input, follow, world, menu, debug, settings, sound, get state() { return state; }, pause, resume, get fps() { return perf.fps; } };
