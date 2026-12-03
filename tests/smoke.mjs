// Browser smoke test: loads the game in headless Chromium and plays it with each control scheme
// (mouse & keyboard, a simulated controller, touch). Fails on any console error or broken control,
// and saves screenshots. Usage:
//   node tests/smoke.mjs [outDir] [baseUrl]
// Without baseUrl the files are served straight from disk (no web server needed): from the project
// folder, or from the folder in the DD_ROOT environment variable (e.g. a stamped build).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = path.resolve(process.env.DD_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const out = process.argv[2] || 'tests/screens';
const base = process.argv[3] || 'http://dolphin.local/';
fs.mkdirSync(out, { recursive: true });

const errors = [];
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) errors.push(msg); };

const browser = await chromium.launch();
async function openPage(contextOptions, initScript) {
  const ctx = await browser.newContext(contextOptions);
  if (!process.argv[3]) {
    await ctx.route('http://dolphin.local/**', (route) => {
      let rel = decodeURIComponent(new URL(route.request().url()).pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
      route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    });
  }
  if (initScript) await ctx.addInitScript(initScript);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.goto(base);
  await page.waitForFunction(() => window.__dd, null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  return { ctx, page };
}
const dd = (page, fn, arg) => page.evaluate(fn, arg);

// ============ 1. desktop: mouse & keyboard ============
{
  const { ctx, page } = await openPage({ viewport: { width: 1000, height: 560 } });
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });

  await shot('01-title');
  check(await dd(page, () => window.__dd.settings.scheme) === 'kbm', 'desktop defaults to Mouse & Keyboard');
  check(await dd(page, () => !!document.querySelector('[data-scheme="kbm"].on')), 'title screen shows the selected scheme');

  await page.click('#playBtn');
  await wait(2000);
  check(await dd(page, () => window.__dd.state) === 'playing', 'Play starts the game');
  await shot('02-swim-underwater');

  // mouse steering: simulate captured-mouse movement to the right (pointer lock can't engage headless)
  const mouseX = await dd(page, async () => {
    const k = window.__dd.input.kbm; k.locked = true; document.body.classList.add('locked');
    for (let i = 0; i < 4; i++) document.dispatchEvent(new MouseEvent('mousemove', { movementX: 30, movementY: -10 }));
    await new Promise((r) => setTimeout(r, 120));
    return { x: window.__dd.input.out.x, y: window.__dd.input.out.y };
  });
  check(mouseX.x > 0.2 && mouseX.y > 0.05, `mouse movement steers (x=${mouseX.x.toFixed(2)}, y=${mouseX.y.toFixed(2)})`);
  await shot('03-mouse-reticle');
  const recentred = await dd(page, async () => { await new Promise((r) => setTimeout(r, 1500)); return Math.abs(window.__dd.input.kbm.mx); });
  check(recentred < 0.2, `mouse stick eases back to centre (${recentred.toFixed(2)})`);
  await dd(page, () => { window.__dd.input.kbm.locked = false; document.body.classList.remove('locked'); });

  // rise to the surface and ride it
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 60; i++) { await wait(80); if (await dd(page, () => window.__dd.ctrl.atSurface)) break; }
  await page.keyboard.up('KeyW');
  check(await dd(page, () => window.__dd.ctrl.atSurface), 'keyboard W swims up to the surface');
  await wait(1000);
  await shot('04-surface');

  // jump with Space
  await page.keyboard.press('Space');
  let air = false;
  for (let i = 0; i < 40 && !air; i++) { await wait(50); air = await dd(page, () => window.__dd.ctrl.mode === 'air'); }
  check(air, 'Space jumps out of the water');
  await wait(250);
  await shot('05-jump');
  await wait(2500);

  // Esc opens the pause menu; change scheme there; resume
  await page.keyboard.press('Escape');
  await wait(400);
  check(await dd(page, () => window.__dd.state) === 'paused' && await page.isVisible('#resumeBtn'), 'Esc opens the pause menu');
  const frozen = await dd(page, async () => { const z = window.__dd.ctrl.pos.z; await new Promise((r) => setTimeout(r, 400)); return Math.abs(window.__dd.ctrl.pos.z - z) < 1e-6; });
  check(frozen, 'the dolphin stops while paused');
  await page.click('[data-scheme="gamepad"]');
  await wait(300);
  await shot('06-pause-menu-controller');
  check(await dd(page, () => window.__dd.input.scheme === 'gamepad' && JSON.parse(localStorage.getItem('dolphin-days-settings-v1')).scheme === 'gamepad'), 'scheme can be changed in the pause menu and is saved');
  await page.click('[data-scheme="kbm"]');
  await page.click('#invertBtn');
  check(await dd(page, () => window.__dd.settings.invertY), 'invert up/down option toggles');
  await page.click('#invertBtn');
  await page.click('#resumeBtn');
  await wait(300);
  check(await dd(page, () => window.__dd.state) === 'playing', 'Resume returns to the game');

  // reload: the saved scheme is remembered
  await page.reload();
  await page.waitForFunction(() => window.__dd);
  check(await dd(page, () => window.__dd.settings.scheme) === 'kbm', 'saved scheme is remembered after reload');

  // dolphin close-ups (simulation frozen, camera placed by hand)
  await page.click('#playBtn');
  const pose = (cam, look, phase) => dd(page, ([cam, look, phase]) => {
    const d = window.__dd; d.debug.paused = true; d.debug.freeCam = true;
    Object.assign(d.ctrl.pos, { x: 10, y: 3, z: 120 }); d.ctrl.yaw = 0; d.ctrl.pitch = 0; d.ctrl.roll = 0;
    d.ctrl.anim.phase = phase; d.ctrl.anim.amp = 0.16; d.ctrl.anim.turn = 0; d.ctrl.anim.arch = 0;
    d.camera.position.set(...cam); d.camera.lookAt(...look);
  }, [cam, look, phase]);
  await pose([13.6, 3.4, 120.3], [10, 3, 120.2], 0); await wait(600); await shot('07-dolphin-side');
  const stats = await dd(page, () => ({ calls: window.__dd.renderer.info.render.calls, tris: window.__dd.renderer.info.render.triangles, fps: window.__dd.fps }));
  console.log('render stats:', JSON.stringify(stats));
  await ctx.close();
}

// ============ 2. controller (simulated standard gamepad) ============
{
  const fakePad = () => {
    const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    window.__pad = pad;
    Object.defineProperty(Navigator.prototype, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  };
  const { ctx, page } = await openPage({ viewport: { width: 1000, height: 560 } }, fakePad);
  const wait = (ms) => page.waitForTimeout(ms);
  const press = async (i) => {
    await dd(page, (i) => { window.__pad.buttons[i].pressed = true; window.__pad.buttons[i].value = 1; }, i);
    await wait(150);
    await dd(page, (i) => { window.__pad.buttons[i].pressed = false; window.__pad.buttons[i].value = 0; }, i);
    await wait(150);
  };
  await press(0); // A in the menu: switches to Controller and focuses Play
  check(await dd(page, () => window.__dd.input.scheme) === 'gamepad', 'pressing a controller button in the menu selects Controller');
  check(await dd(page, () => document.activeElement && document.activeElement.id === 'playBtn'), 'controller focus lands on Play');
  check((await page.textContent('#padStatus')).includes('Xbox'), 'menu shows the connected controller');
  await page.screenshot({ path: `${out}/08-controller-menu.png` });
  await press(13); // D-pad down moves focus
  check(await dd(page, () => document.activeElement && document.activeElement.id !== 'playBtn'), 'D-pad moves the menu focus');
  await press(12); // back up to Play
  await press(0);  // A = Play
  await wait(300);
  check(await dd(page, () => window.__dd.state) === 'playing', 'A on Play starts the game');

  await dd(page, () => { window.__pad.axes[0] = 1; window.__pad.axes[1] = -1; });
  await wait(250);
  const st = await dd(page, () => ({ ...window.__dd.input.out }));
  check(st.x > 0.5 && st.y > 0.5, `left stick steers (x=${st.x.toFixed(2)}, y=${st.y.toFixed(2)})`);
  await dd(page, () => { window.__pad.axes[0] = 0; window.__pad.axes[1] = 0; window.__pad.buttons[7].value = 1; window.__pad.buttons[7].pressed = true; });
  await wait(1500);
  check(await dd(page, () => window.__dd.ctrl.speed) > 12, 'right trigger boosts');
  await dd(page, () => { window.__pad.buttons[7].value = 0; window.__pad.buttons[7].pressed = false; });
  await press(0);
  let air = false;
  for (let i = 0; i < 30 && !air; i++) { await wait(50); air = await dd(page, () => window.__dd.ctrl.mode === 'air'); }
  check(air, 'A jumps');
  await wait(2500);
  await press(9); // Start = menu
  check(await dd(page, () => window.__dd.state) === 'paused', 'Start opens the pause menu');
  await press(1); // B = back to the game
  check(await dd(page, () => window.__dd.state) === 'playing', 'B closes the pause menu');
  await ctx.close();
}

// ============ 3. phone (landscape, touch) ============
{
  const { ctx, page } = await openPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await page.screenshot({ path: `${out}/09-mobile-title.png` });
  check(await dd(page, () => window.__dd.settings.scheme) === 'touch', 'phones default to Touch screen');
  await page.tap('#playBtn');
  await page.waitForTimeout(800);
  check(await page.isVisible('#jumpBtn') && await page.isVisible('#menuBtn'), 'touch buttons and menu button are shown');
  const drag = await dd(page, async () => {
    const el = document.getElementById('touch');
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    ev('pointerdown', 150, 260); ev('pointermove', 200, 215);
    await new Promise((r) => setTimeout(r, 400));
    return { ...window.__dd.input.out };
  });
  check(drag.x > 0.3 && drag.y > 0.3, `touch joystick steers (x=${drag.x.toFixed(2)}, y=${drag.y.toFixed(2)})`);
  await page.screenshot({ path: `${out}/10-mobile-joystick.png` });
  await dd(page, () => document.getElementById('touch').dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true })));
  const speed = await dd(page, async () => {
    const b = document.getElementById('boostBtn');
    b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, pointerType: 'touch', bubbles: true }));
    await new Promise((r) => setTimeout(r, 1500));
    const s = window.__dd.ctrl.speed;
    b.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, pointerType: 'touch', bubbles: true }));
    return s;
  });
  check(speed > 10, `Boost button speeds up (${speed.toFixed(1)} m/s)`);
  await page.tap('#menuBtn');
  await page.waitForTimeout(300);
  check(await dd(page, () => window.__dd.state) === 'paused', 'menu button pauses');
  await page.screenshot({ path: `${out}/11-mobile-pause.png` });
  await page.tap('[data-scheme="kbm"]');
  await page.tap('#resumeBtn');
  await page.waitForTimeout(300);
  check(!(await page.isVisible('#jumpBtn')), 'switching away from Touch hides the touch buttons');
  await ctx.close();
}

await browser.close();
const real = errors.filter((e) => !/GPU stall|Automatic fallback|swiftshader|WebGL-|ReadPixels/i.test(e));
if (real.length) { console.error('\nProblems:\n' + real.join('\n')); process.exit(1); }
console.log('\nOK - all checks passed, no console errors. Screenshots in', out);
