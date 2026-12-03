// Browser smoke test: loads the game in headless Chromium, plays a little with the keyboard,
// fails on any console error and saves screenshots. Usage:
//   node tests/smoke.mjs [outDir] [baseUrl]
// Without baseUrl, the project files are served straight from disk (no web server needed).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };

const out = process.argv[2] || 'tests/screens';
const base = process.argv[3] || 'http://dolphin.local/';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const serve = async (target) => {
  if (process.argv[3]) return;
  await target.route('http://dolphin.local/**', (route) => {
    let rel = decodeURIComponent(new URL(route.request().url()).pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
};
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
await serve(page);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });

await page.goto(base);
await page.waitForFunction(() => window.__dd, null, { timeout: 30000 });
await wait(1500);
await shot('01-title');

await page.click('#playBtn');
await wait(2500);
await shot('02-swim-underwater');

// rise to the surface and ride it
await page.keyboard.down('KeyW');
for (let i = 0; i < 60; i++) { await wait(80); if (await page.evaluate(() => window.__dd.ctrl.atSurface)) break; }
await page.keyboard.up('KeyW');
await wait(1200);
await shot('03-surface');

// jump: capture mid-air
await page.keyboard.press('Space');
let air = false;
for (let i = 0; i < 40 && !air; i++) { await wait(50); air = await page.evaluate(() => window.__dd.ctrl.mode === 'air'); }
await wait(250);
await shot('04-jump');
console.log('reached air:', air);
await wait(2500);

// boost + dive
await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyS'); await wait(1600); await page.keyboard.up('KeyS');
await page.keyboard.down('KeyD'); await wait(1000); await page.keyboard.up('KeyD'); await page.keyboard.up('ShiftLeft');
await wait(800);
await shot('05-dive-reef');

// teleport near the island at the surface for a scenic view
await page.evaluate(() => { const c = window.__dd.ctrl; c.reset(); c.pos.x = 30; c.pos.z = 95; c.pos.y = -0.4; c.yaw = Math.PI * 1.1; window.__dd.follow.first = true; });
await wait(1500);
await shot('06-island');

// dolphin model close-ups (simulation paused, camera placed by hand)
const pose = (cam, look, yaw, pitch = 0, phase = 0) => page.evaluate(([cam, look, yaw, pitch, phase]) => {
  const d = window.__dd; d.debug.paused = true; d.debug.freeCam = true;
  Object.assign(d.ctrl.pos, { x: 10, y: 3, z: 120 }); d.ctrl.yaw = yaw; d.ctrl.pitch = pitch; d.ctrl.roll = 0;
  d.ctrl.anim.phase = phase; d.ctrl.anim.amp = 0.16; d.ctrl.anim.turn = 0; d.ctrl.anim.arch = 0;
  d.camera.position.set(...cam); d.camera.lookAt(...look);
}, [cam, look, yaw, pitch, phase]);
await pose([10 + 3.6, 3.4, 120.3], [10, 3, 120.2], 0, 0, 0); await wait(600); await shot('07-dolphin-side');
await pose([10 + 1.6, 4.6, 120 + 2.4], [10, 3, 120], 0, 0, 1.6); await wait(600); await shot('08-dolphin-front');
await page.evaluate(() => { const d = window.__dd; d.debug.paused = false; d.debug.freeCam = false; d.ctrl.reset(); d.follow.first = true; });

const state = await page.evaluate(() => { const c = window.__dd.ctrl; return { mode: c.mode, pos: c.pos, speed: c.speed, fps: window.__dd.fps, calls: window.__dd.renderer.info.render.calls, tris: window.__dd.renderer.info.render.triangles }; });
console.log('state:', JSON.stringify(state));

// ---- phone (landscape, touch): floating joystick + buttons ----
const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
await serve(phone);
const mp = await phone.newPage();
mp.on('console', (m) => { if (m.type() === 'error') errors.push(`mobile ${m.type()}: ${m.text()}`); });
mp.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
await mp.goto(base);
await mp.waitForFunction(() => window.__dd, null, { timeout: 30000 });
await mp.waitForTimeout(800);
await mp.screenshot({ path: `${out}/09-mobile-title.png` });
await mp.tap('#playBtn');
await mp.waitForTimeout(800);
// drag the joystick: thumb down at (150, 260), move right + up
const touchDrag = await mp.evaluate(async () => {
  const el = document.getElementById('touch');
  const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
  ev('pointerdown', 150, 260);
  ev('pointermove', 200, 215);
  await new Promise((r) => setTimeout(r, 400));
  const o = { ...window.__dd.input.out };
  return o;
});
console.log('joystick output while dragging right+up:', JSON.stringify(touchDrag));
await mp.screenshot({ path: `${out}/10-mobile-joystick.png` });
await mp.evaluate(() => document.getElementById('touch').dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true })));
const boostWorks = await mp.evaluate(async () => {
  const b = document.getElementById('boostBtn');
  b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, pointerType: 'touch', bubbles: true }));
  await new Promise((r) => setTimeout(r, 1500));
  const s = window.__dd.ctrl.speed;
  b.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, pointerType: 'touch', bubbles: true }));
  return s;
});
console.log('speed after holding Boost 1.5 s:', boostWorks.toFixed(1));
if (!(touchDrag.x > 0.3 && touchDrag.y > 0.3)) errors.push('joystick did not produce right+up input');
if (!(boostWorks > 10)) errors.push('boost button did not speed up the dolphin');
await phone.close();
await browser.close();

const real = errors.filter((e) => !/GPU stall|Automatic fallback|swiftshader|WebGL-|ReadPixels/i.test(e));
if (real.length) { console.error('Console errors:\n' + real.join('\n')); process.exit(1); }
console.log('OK - no console errors. Screenshots in', out);
