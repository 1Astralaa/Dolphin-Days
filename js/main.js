// Dolphin Days: bootstrap and main loop.
import * as THREE from '../lib/three.module.min.js';
import { createWorld } from './world/world.js';
import { createDolphin } from './dolphin/model.js';
import { DolphinController } from './dolphin/controller.js';
import { FollowCamera } from './core/followCamera.js';
import { Input } from './core/input.js';
import { WaterFX } from './fx/splash.js';
import { Hud } from './ui/hud.js';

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
const input = new Input({
  touchLayer: $('touch'), stickBase: $('stickBase'), stickKnob: $('stickKnob'),
  boostBtn: $('boostBtn'), jumpBtn: $('jumpBtn'),
});
document.body.classList.toggle('touch', isTouch);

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

// ---------- main loop ----------
let running = false, time = 0, last = performance.now();
const idleInput = { x: 0, y: 0, boost: false, jump: false };
const debug = { paused: false, freeCam: false };

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;

  const inp = running ? input.update(dt) : idleInput;
  const events = debug.paused ? [] : ctrl.update(dt, inp, time);
  for (const e of events) {
    if (e.type === 'breach') { fx.splash(e.x, e.z, e.power * 0.6, time); }
    if (e.type === 'splash') { fx.splash(e.x, e.z, e.power, time); fx.bubbleBurst(e.x, -1, e.z, 25); follow.addShake(e.power * 0.6); }
    if (e.type === 'bump') follow.addShake(0.5);
  }
  hud.onEvents(events);

  dolphin.sync(ctrl);
  if (!debug.freeCam) follow.update(dt, ctrl, time);
  world.update(dt, time, camera, ctrl.pos);
  fx.update(dt, time, ctrl);
  hud.update(dt, ctrl, perf.fps);
  adaptQuality(dt);
  renderer.render(scene, camera);
}

// ---------- start screen ----------
function start() {
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  document.body.classList.add('playing');
  running = true;
  if (isTouch) {
    // best effort: fullscreen + landscape on phones (ignored where unsupported)
    document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
}
$('playBtn').addEventListener('click', start);
addEventListener('keydown', (e) => { if (!running && (e.code === 'Enter' || e.code === 'Space')) start(); });
$('resetBtn').addEventListener('click', () => { ctrl.reset(); follow.first = true; });

requestAnimationFrame(frame);
if (params.has('play')) start();

// handles for automated tests / debugging in the console
window.__dd = { THREE, scene, camera, renderer, ctrl, input, follow, world, debug, get fps() { return perf.fps; } };
