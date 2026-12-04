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
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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
  // sound: nothing starts before the player interacts (browser rule); the first click starts the title music
  check(!(await dd(page, () => !!window.__dd.sound.ctx)), 'no audio before the first click');
  await page.mouse.click(10, 300);
  await page.waitForFunction(() => window.__dd.sound.ctx?.state === 'running' && window.__dd.sound.menuDeck.playing, null, { timeout: 8000 }).catch(() => {});
  check(await dd(page, () => window.__dd.sound.menuDeck.playing && /menu-/.test(window.__dd.sound.menuDeck.cur.url)), 'title music plays after the first click');
  await page.click('#settingsBtn');
  check(await page.isVisible('#musicDown') && !(await page.isVisible('#playBtn')), 'Settings opens its own screen');
  await page.click('#musicDown'); await page.click('#sfxUp');
  check(await dd(page, () => { const s = JSON.parse(localStorage.getItem('dolphin-days-settings-v1')); return s.musicVol === 5 && s.sfxVol === 9; }), 'music and sound volume can be changed and are saved');
  await page.click('#musicUp'); await page.click('#sfxDown');
  await page.click('#settingsBack');
  check(await page.isVisible('#playBtn') && !(await page.isVisible('#musicDown')), 'Settings Back returns to the title');
  // achievements: separate sets, each in its own tab
  await page.click('#achBtn');
  check(await dd(page, () => document.querySelectorAll('#achTabs button').length) === 4, 'achievements are split into 4 sets');
  await page.click('#achTabs [data-set="tricks"]');
  check(/First Leap/.test(await page.textContent('#achList')) && !/Explorer/.test(await page.textContent('#achList')), 'the Tricks tab only shows trick achievements');
  await page.click('#achTabs [data-set="story"]');
  check(await page.locator('#achList .ach').count() === 3 && /Happily Ever After/.test(await page.textContent('#achList')), 'the Story tab lists the story achievements');
  await shot('01b-achievements');
  await page.click('#achBack');
  await page.click('#creditsBtn');
  check(/Kevin MacLeod/.test(await page.textContent('#creditsList')) && /Attribution 4\.0/.test(await page.textContent('#creditsList')), 'credits show the music licence');
  await page.click('#creditsBack');
  check(await dd(page, () => window.__dd.settings.scheme) === 'kbm', 'desktop defaults to Mouse & Keyboard');
  check(await dd(page, () => !!document.querySelector('[data-scheme="kbm"].on')), 'title screen shows the selected scheme');

  // "What's new" changelog
  check(await page.isVisible('#newsBadge'), 'NEW badge shows on the What\'s new button');
  check((await page.textContent('#version')).startsWith('v0.'), `menu shows the game version (${await page.textContent('#version')})`);
  await page.click('#newsBtn');
  await wait(300);
  const entries = await page.locator('#newsList .news-item').count();
  check(entries >= 3 && await page.isVisible('#newsBack') && !(await page.isVisible('#playBtn')), `changelog opens with a list of ${entries} updates to pick from`);
  await shot('01b-whats-new');
  await page.click('#newsList .news-item >> nth=1');
  check(await page.locator('#newsList .entry li').count() >= 2 && await page.locator('#newsList .news-item').count() === 0, 'picking an update shows what changed in it');
  await shot('01b-whats-new-entry');
  await page.click('#newsBack');
  check(await page.locator('#newsList .news-item').count() === entries, 'Back returns to the list of updates');
  await page.click('#newsBack');
  check(await page.isVisible('#playBtn') && !(await page.isVisible('#newsBadge')), 'Back returns to the menu and the NEW badge is cleared');

  await page.click('#playBtn');
  check(await page.isVisible('#freeBtn') && await page.isVisible('#chalBtn'), 'Play opens the mode picker');
  await shot('01c-modes');
  await page.click('#freeBtn');
  await wait(2000);
  check(await dd(page, () => window.__dd.state) === 'playing', 'Play starts the game');
  check(await dd(page, () => { const s = window.__dd.sound; return s.gameDeck.playing && /game-/.test(s.gameDeck.cur.url) && s.gameDeck.gain.gain.value > 0.5 && s.menuDeck.gain.gain.value < 0.5; }),
    'game music fades in and the title music fades out');
  await shot('02-swim-underwater');

  // mouse steering: simulate captured-mouse movement (pointer lock can't engage headless)
  const look = await dd(page, async () => {
    const d = window.__dd, k = d.input.kbm; k.locked = true; document.body.classList.add('locked');
    const yaw0 = d.ctrl.yaw;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    // move the mouse right 400 px over 0.8 s
    await new Promise((r) => { let n = 0; const id = setInterval(() => { document.dispatchEvent(new MouseEvent('mousemove', { movementX: 25, movementY: 0 })); if (++n >= 16) { clearInterval(id); r(); } }, 50); });
    const aimTurn = wrap(yaw0 - k.aim.yaw);
    await new Promise((r) => setTimeout(r, 150));
    const camLag = Math.abs(wrap(d.follow.yaw - k.aim.yaw));
    // stop moving: the dolphin finishes turning to face where the camera looks, and stops turning
    for (let i = 0; i < 40 && (Math.abs(wrap(d.ctrl.yaw - k.aim.yaw)) > 0.03 || Math.abs(d.ctrl.yawRate) > 0.05); i++) await new Promise((r) => setTimeout(r, 100));
    return { aimTurn, camLag, turned: wrap(yaw0 - d.ctrl.yaw), off: Math.abs(wrap(d.ctrl.yaw - k.aim.yaw)), rateAfter: d.ctrl.yawRate };
  });
  check(look.aimTurn > 0.8 && look.camLag < 0.05, `moving the mouse right turns the view right, 1:1 (${look.aimTurn.toFixed(2)} rad, camera ${look.camLag.toFixed(3)} rad behind)`);
  check(look.turned > 0.8 && look.off < 0.03 && Math.abs(look.rateAfter) < 0.05, `the dolphin turns to face where the camera looks, then holds steady (turned ${look.turned.toFixed(2)} rad, off by ${look.off.toFixed(3)})`);

  // W swims forward, releasing drifts to a stop (poll: headless frame rates vary a lot)
  const until = (fn, ms) => page.waitForFunction(fn, null, { timeout: ms, polling: 100 }).then(() => true, () => false);
  await page.keyboard.down('KeyW');
  const fwdOk = await until(() => window.__dd.ctrl.speed > 5, 8000);
  const fwd = await dd(page, () => window.__dd.ctrl.speed);
  await page.keyboard.up('KeyW');
  const driftOk = await until(() => window.__dd.ctrl.speed < 2.5, 10000);
  const drift = await dd(page, () => window.__dd.ctrl.speed);
  check(fwdOk && driftOk, `W swims forward (${fwd.toFixed(1)} m/s), releasing slows down (${drift.toFixed(1)} m/s)`);
  // D swims sideways
  await dd(page, () => { const c = window.__dd.ctrl; window.__side = { x: c.pos.x, z: c.pos.z, yaw: c.yaw }; });
  await page.keyboard.down('KeyD');
  const sideFn = () => { const c = window.__dd.ctrl, o = window.__side; return (c.pos.x - o.x) * -Math.cos(o.yaw) + (c.pos.z - o.z) * Math.sin(o.yaw); };
  await until(`(${sideFn})() > 1.5`, 8000);
  const side = await dd(page, sideFn);
  await page.keyboard.up('KeyD');
  check(side > 1.5, `D swims sideways to the right (${side.toFixed(1)} m)`);
  await shot('03-mouse-steering');

  // nudge the mouse up and swim to the surface
  await dd(page, () => { window.__up = setInterval(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: -4 })), 50); });
  await page.keyboard.down('KeyW');
  const surfaced = await until(() => window.__dd.ctrl.atSurface, 15000); // (it may hop out a moment later)
  await dd(page, () => clearInterval(window.__up));
  await page.keyboard.up('KeyW');
  check(surfaced, 'mouse up + W swims to the surface');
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
  await page.waitForFunction(() => window.__dd.ach.isUnlocked('leap'), null, { timeout: 8000 }).catch(() => {});
  check(await dd(page, () => window.__dd.ach.isUnlocked('leap')), 'the first jump unlocks "First Leap"');
  check(await page.isVisible('#achPop') && /First Leap/.test(await page.textContent('#achPop')), 'an achievement pop-up appears');

  // Esc opens the pause menu; change scheme there; resume
  await dd(page, () => { window.__dd.input.kbm.locked = false; document.body.classList.remove('locked'); });
  await page.keyboard.press('Escape');
  await wait(400);
  check(await dd(page, () => window.__dd.state) === 'paused' && await page.isVisible('#resumeBtn'), 'Esc opens the pause menu');
  const frozen = await dd(page, async () => { const z = window.__dd.ctrl.pos.z; await new Promise((r) => setTimeout(r, 400)); return Math.abs(window.__dd.ctrl.pos.z - z) < 1e-6; });
  check(frozen, 'the dolphin stops while paused');
  await page.click('#pauseSettingsBtn');
  await page.click('[data-scheme="gamepad"]');
  await wait(300);
  await shot('06-pause-menu-controller');
  check(await dd(page, () => window.__dd.input.scheme === 'gamepad' && JSON.parse(localStorage.getItem('dolphin-days-settings-v1')).scheme === 'gamepad'), 'scheme can be changed in the pause menu and is saved');
  await page.click('[data-scheme="kbm"]');
  await page.click('#invertBtn');
  check(await dd(page, () => window.__dd.settings.invertY), 'invert up/down option toggles');
  await page.click('#invertBtn');
  await page.click('#settingsBack');
  check(await page.isVisible('#resumeBtn'), 'Settings Back returns to the pause menu');
  check(await page.isVisible('#newsBtn'), 'What\'s new is also in the pause menu');
  await page.click('#resumeBtn');
  await wait(300);
  check(await dd(page, () => window.__dd.state) === 'playing', 'Resume returns to the game');

  // reload: the saved scheme is remembered
  await page.reload();
  await page.waitForFunction(() => window.__dd);
  check(await dd(page, () => window.__dd.settings.scheme) === 'kbm', 'saved scheme is remembered after reload');

  // free swim map: places, golden shells, the map screen
  await page.click('#playBtn'); await page.click('#freeBtn');
  await wait(500);
  check(/Golden shells 0 \/ 40/.test(await page.textContent('#hudShells')), 'free swim shows the golden shell count');
  await dd(page, () => { const d = window.__dd, s = d.explore; void s; const p = { x: 240, z: 250 }; d.ctrl.pos.x = p.x; d.ctrl.pos.z = p.z; d.ctrl.pos.y = -6; d.follow.first = true; });
  await wait(800);
  check(await dd(page, () => window.__dd.explore.found.has('hole')), 'swimming to the Blue Hole discovers it');
  await dd(page, async () => {
    const { SHELLS } = await import('./js/modes/explore.js');
    const d = window.__dd, s = SHELLS[16]; d.ctrl.pos.x = s.x; d.ctrl.pos.y = s.y; d.ctrl.pos.z = s.z; d.debug.paused = true;
  });
  await wait(500);
  check(await dd(page, () => window.__dd.explore.shellCount === 1) && /1 \/ 40/.test(await page.textContent('#hudShells')), 'touching a golden shell collects it');
  await dd(page, () => { window.__dd.debug.paused = false; });
  await page.keyboard.press('KeyM');
  await wait(400);
  check(await page.isVisible('#mapCanvas') && /2 \/ 8 places found/.test(await page.textContent('#mapInfo')), `M opens the map (${await page.textContent('#mapInfo')})`);
  await shot('20-map');
  await page.click('#mapBack');
  check(await page.isVisible('#resumeBtn'), 'Back from the map returns to the pause menu');
  await page.click('#mainMenuBtn');
  await page.reload();
  await page.waitForFunction(() => window.__dd);
  check(await dd(page, () => window.__dd.explore.shellCount === 1 && window.__dd.explore.found.has('hole')), 'found places and shells are saved');

  // dolphin close-ups (simulation frozen, camera placed by hand)
  await page.click('#playBtn'); await page.click('#freeBtn');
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
  await press(0);  // A = Play -> mode picker, focus on Free Swim
  check(await dd(page, () => document.activeElement && document.activeElement.id === 'freeBtn'), 'controller focus moves to the mode picker');
  await press(0);  // A = Free Swim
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
  // (boosting upwards may already have launched it: wait until it's back in the water)
  await page.waitForFunction(() => window.__dd.ctrl.mode === 'swim' && window.__dd.ctrl.depth < 5, null, { timeout: 15000 }).catch(() => {});
  await press(0);
  let air = false;
  for (let i = 0; i < 100 && !air; i++) { await wait(50); air = await dd(page, () => window.__dd.ctrl.mode === 'air'); }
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
  await page.tap('#playBtn'); await page.tap('#freeBtn');
  await page.waitForTimeout(800);
  check(await page.isVisible('#jumpBtn') && await page.isVisible('#menuBtn'), 'touch buttons and menu button are shown');
  // fps counter sits beside the menu button, not under it
  const boxes = await dd(page, () => ['#fps', '#menuBtn'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  check(boxes[0].r <= boxes[1].l && boxes[0].r > boxes[1].l - 30 && boxes[0].b > boxes[1].t && boxes[0].t < boxes[1].b,
    `fps counter sits just left of the menu button (fps right ${boxes[0].r.toFixed(0)}, button left ${boxes[1].l.toFixed(0)})`);
  // home screen icon: the web app manifest and every icon it lists load
  const app = await dd(page, async () => {
    const href = document.querySelector('link[rel="manifest"]').href;
    const m = await (await fetch(href)).json();
    const icons = [...m.icons.map((i) => new URL(i.src, href).href), document.querySelector('link[rel="apple-touch-icon"]').href];
    const ok = await Promise.all(icons.map(async (u) => { const r = await fetch(u); const b = await createImageBitmap(await r.blob()); return r.ok && b.width >= 180; }));
    return { name: m.name, display: m.display, maskable: m.icons.some((i) => i.purpose === 'maskable'), ok: ok.every(Boolean), n: icons.length };
  });
  check(app.name === 'Dolphin Days' && app.maskable && app.ok, `home screen icon: manifest "${app.name}" (${app.display}) with ${app.n} icons that load`);
  const drag = await dd(page, async () => {
    const el = document.getElementById('touch');
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    ev('pointerdown', 150, 260); ev('pointermove', 200, 215);
    await new Promise((r) => setTimeout(r, 400));
    return { ...window.__dd.input.out };
  });
  check(drag.x > 0.3 && drag.y > 0.3, `touch joystick steers (x=${drag.x.toFixed(2)}, y=${drag.y.toFixed(2)})`);
  check(drag.spin > 0.9, `a diagonal thumb still gives a full-speed spin in the air (spin=${drag.spin?.toFixed(2)})`);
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
  await page.tap('#mainMenuBtn');
  await page.waitForTimeout(300);
  check(await dd(page, () => window.__dd.state) === 'title' && await page.isVisible('#playBtn') && !(await page.isVisible('#jumpBtn')),
    'Main menu button returns to the title screen');
  await page.tap('#playBtn'); await page.tap('#freeBtn');
  await page.waitForTimeout(300);
  check(await dd(page, () => window.__dd.state) === 'playing' && await page.isVisible('#jumpBtn'), 'Play works again after returning to the main menu');
  await page.tap('#menuBtn');
  await page.waitForTimeout(300);
  await page.tap('#pauseSettingsBtn');
  await page.tap('[data-scheme="kbm"]');
  await page.tap('#settingsBack');
  await page.tap('#resumeBtn');
  await page.waitForTimeout(300);
  check(!(await page.isVisible('#jumpBtn')), 'switching away from Touch hides the touch buttons');
  await ctx.close();
}

// ============ 4. challenges ============
{
  const { ctx, page } = await openPage({ viewport: { width: 1000, height: 560 } });
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
  await page.click('#playBtn');
  await page.click('#chalBtn');
  const n = await page.locator('#chalList button.chal').count();
  check(n === 6, `challenge list shows ${n} challenges`);
  await shot('12-challenge-list');
  await page.locator('#chalList button.chal').first().click();
  await wait(400);
  check(await dd(page, () => window.__dd.state === 'playing' && window.__dd.run?.state === 'countdown'), 'picking a challenge starts it with a countdown');
  await shot('13-countdown');
  const start = await dd(page, () => ({ ...window.__dd.ctrl.pos }));
  await page.waitForFunction(() => window.__dd.run?.state === 'running', null, { timeout: 20000 });
  const moved = await dd(page, (s) => Math.hypot(window.__dd.ctrl.pos.x - s.x, window.__dd.ctrl.pos.z - s.z), start);
  check(moved < 4, `the dolphin waits at the start line during the countdown (moved ${moved.toFixed(1)} m)`);
  await wait(1200);
  await shot('14-rings');
  // swim through every ring (simulation frozen, dolphin placed either side of each ring)
  await dd(page, () => { window.__dd.debug.paused = true; });
  const rings = await dd(page, () => window.__dd.run.rings.length);
  for (let i = 0; i < rings; i++) {
    for (const side of [-1.2, 1.2]) {
      await dd(page, ([i, side]) => { const g = window.__dd.run.rings[i], p = window.__dd.ctrl.pos; p.x = g.x + g.n.x * side; p.y = g.y + g.n.y * side; p.z = g.z + g.n.z * side; }, [i, side]);
      // wait for the game to draw a frame or two
      await dd(page, () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
  }
  check(await dd(page, () => window.__dd.run.state === 'done'), `swimming through all ${rings} rings finishes the challenge`);
  await page.waitForFunction(() => window.__dd.state === 'results', null, { timeout: 20000 }).catch(() => {});
  check(await page.isVisible('#retryBtn') && /Gold/.test(await page.textContent('#resMedal')), `results screen shows a medal (${await page.textContent('#resMedal')})`);
  await shot('15-results');
  check(await dd(page, () => JSON.parse(localStorage.getItem('dolphin-days-progress-v1'))['reef-rings']?.medal === 0), 'the medal is saved');
  await dd(page, () => { window.__dd.debug.paused = false; });

  // a race against the rivals
  await page.click('#resListBtn');
  check(await page.isVisible('#chalList') && /Best/.test(await page.textContent('#chalList')), 'challenge list shows the saved best');
  await page.locator('#chalList button.chal', { hasText: 'Reef Cup' }).click();
  await page.waitForFunction(() => window.__dd.run?.state === 'running', null, { timeout: 20000 });
  await dd(page, () => { window.__dd.input.kbm.keys?.add?.('KeyW'); });
  await wait(2500);
  const race = await dd(page, () => ({ n: window.__dd.run.rivals.length, moved: window.__dd.run.rivals.every((r) => r.s > 3), tags: [...document.querySelectorAll('.rivalTag')].filter((t) => t.style.display !== 'none').length }));
  check(race.n === 3 && race.moved, 'rivals race along the course');
  check(race.tags >= 1, `rival name tags are shown (${race.tags} visible)`);
  await shot('16-race');
  // look back at the pack
  await dd(page, () => { const d = window.__dd; d.debug.paused = true; d.debug.freeCam = true; d.debug.freezeRun = true; const r = d.run.rivals[1].pos; d.camera.position.set(r.x + 2.2, r.y + 0.7, r.z + 3); d.camera.lookAt(r.x, r.y, r.z); });
  await wait(500);
  await shot('17-rivals');
  await dd(page, () => { const d = window.__dd; const r = d.run.rivals[2].pos; d.camera.position.set(r.x + 2.5, r.y + 0.6, r.z + 3.5); d.camera.lookAt(r.x, r.y, r.z); });
  await wait(300);
  await shot('18-zip');
  await dd(page, () => { const d = window.__dd; const r = d.run.rivals[0].pos; d.camera.position.set(r.x + 2.5, r.y + 0.8, r.z + 3); d.camera.lookAt(r.x, r.y, r.z); });
  await wait(300);
  await shot('19-shelly');
  await dd(page, () => { window.__dd.debug.paused = false; window.__dd.debug.freeCam = false; window.__dd.debug.freezeRun = false; });
  await page.keyboard.press('Escape');
  await wait(300);
  check(await dd(page, () => window.__dd.state) === 'paused', 'Esc pauses a challenge');
  await page.click('#restartBtn');
  await wait(300);
  check(await dd(page, () => window.__dd.run?.state === 'countdown' && window.__dd.run.def.id === 'reef-cup'), 'Restart restarts the challenge');
  await page.keyboard.press('Escape'); await wait(300);
  await page.click('#mainMenuBtn');
  check(await dd(page, () => window.__dd.state === 'title' && !window.__dd.run && document.querySelectorAll('.rivalTag').length === 0), 'Main menu leaves the challenge');
  await ctx.close();
}

// ============ 5. story ============
{
  const { ctx, page } = await openPage({ viewport: { width: 1000, height: 560 } });
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
  const talkThrough = async () => { for (let i = 0; i < 12 && await dd(page, () => !!window.__dd.story?.dialog); i++) { await wait(380); await page.keyboard.press('Enter'); } };
  await page.click('#playBtn');
  await page.click('#storyBtn');
  check(await page.locator('#storyList button.chal').count() === 4 && await page.locator('#storyList button:disabled').count() === 3, 'story shows 4 chapters, later ones locked');
  await page.locator('#storyList button.chal').first().click();
  await wait(600);
  check(await page.isVisible('#talk') && /young dolphin/.test(await page.textContent('#talk .text')), 'chapter 1 opens with the story being told');
  check(await dd(page, () => window.__dd.world.map === 'story' && Math.abs(window.__dd.ctrl.pos.z - 84) < 5), 'the story plays on its own map, Coral Atoll');
  await talkThrough();
  check(/sea turtle/.test(await page.textContent('#storyObj')) && await dd(page, () => window.__dd.storyView.beam.visible), 'then an objective and a beam show where to go');
  check(await dd(page, () => window.__dd.guide.active) && await page.isVisible('#guide'), 'and the camera flies over to show the way');
  await wait(1800);
  await shot('20b-story-guide');
  await page.waitForFunction(() => !window.__dd.guide.active, null, { timeout: 8000 }).catch(() => {});
  check(await dd(page, () => { const c = window.__dd.ctrl, t = window.__dd.story.target; return !window.__dd.guide.active && Math.abs(Math.atan2(Math.sin(c.yaw - Math.atan2(t.x - c.pos.x, t.z - c.pos.z)), Math.cos(c.yaw - Math.atan2(t.x - c.pos.x, t.z - c.pos.z)))) < 0.3; }), 'afterwards the dolphin faces the way to go');
  await dd(page, () => { const c = window.__dd.ctrl, t = window.__dd.story.step.to; c.pos.x = t.x + 5; c.pos.z = t.z + 5; c.pos.y = -4; c.yaw = Math.atan2(-5, -5); window.__dd.follow.first = true; window.__dd.input.resetMouse(); });
  await page.waitForFunction(() => !!window.__dd.story.dialog, null, { timeout: 10000 }).catch(() => {});
  check(/Shelly/.test(await page.textContent('#talk .who')), 'reaching the turtle starts a conversation with Shelly');
  check(await dd(page, () => document.querySelectorAll('.rivalTag').length) >= 1, 'characters have name tags');
  await shot('21-story-shelly');
  await talkThrough();
  check(await page.isVisible('#namePrompt') && await dd(page, () => window.__dd.state) === 'playing', 'Shelly asks for a name (without pausing the game)');
  await shot('22-story-name');
  await page.fill('#nameInput', 'Bubbles');
  await page.click('#nameOk');
  await wait(500);
  check(/Bubbles!/.test(await page.textContent('#talk .text')) && await dd(page, () => JSON.parse(localStorage.getItem('dolphin-days-story-v1')).name) === 'Bubbles', 'the chosen name is used and saved');
  await talkThrough();
  check(/jump/i.test(await page.textContent('#storyObj')) && await dd(page, () => window.__dd.storyView.hoops.filter((h) => h.visible).length === 3), 'next: jump through three hoops');
  await dd(page, () => { const c = window.__dd.ctrl; c.pos.x = -14; c.pos.y = -3; c.pos.z = 64; c.yaw = Math.PI; window.__dd.follow.first = true; window.__dd.input.resetMouse(); });
  await wait(700);
  await shot('22b-story-hoops');
  await dd(page, () => window.__dd.story.next());   // (the autopilot in tests/story.test.mjs plays the real thing)
  await talkThrough();
  check(/current/i.test(await page.textContent('#storyObj')), 'then: ride the current');
  // ride the Lagoon Loop: it carries you along
  const rode = await dd(page, async () => {
    window.__dd.guide.stop();
    const c = window.__dd.ctrl, cur = window.__dd.story.flow({ x: 0, y: -3.2, z: 70 });
    c.pos.x = 0; c.pos.y = -3.2; c.pos.z = 70; c.yaw = Math.atan2(cur.x, cur.z); c.pitch = 0; window.__dd.follow.first = true; window.__dd.input.resetMouse();
    const x0 = c.pos.x, t0 = c.t;
    // one second of game time (a slow headless browser may run fewer frames)
    for (let i = 0; i < 200 && c.t - t0 < 1; i++) await new Promise((r) => setTimeout(r, 50));
    return Math.abs(c.pos.x - x0) / Math.max(c.t - t0, 0.01);
  });
  check(rode > 8, `the current carries you along, even without swimming (${rode.toFixed(0)} m/s)`);
  await shot('22c-story-current');
  check(await dd(page, () => window.__dd.story.sparkles.count) > 0 && await page.isVisible('#hudSparkles'), 'sparkles are collected on the way');
  await dd(page, () => window.__dd.story.next());
  await page.waitForFunction(() => window.__dd.story?.index === 1, null, { timeout: 10000 }).catch(() => {});
  check(await dd(page, () => window.__dd.story?.index === 1 && window.__dd.storySave.chapter === 1) && /Chapter 2/.test(await page.textContent('#storyChap')), 'chapter 2 follows straight on, and progress is saved');
  check(await dd(page, () => window.__dd.ach.isUnlocked('story1')), 'finishing chapter 1 unlocks "A Name of Your Own"');
  // the ending
  await dd(page, () => window.__dd.startStory(3));
  await dd(page, () => { const s = window.__dd.story; let n = 0; while (s.state !== 'done' && n++ < 100) { if (s.dialog) s.advance(); else if (s.prompt) s.setName('Bubbles'); else s.next(); } });
  await page.waitForFunction(() => document.getElementById('menu').dataset.view === 'storyEnd' && !document.getElementById('menu').classList.contains('hidden'), null, { timeout: 20000 }).catch(() => {});
  check(/Bubbles found a name/.test(await page.textContent('#storyEndText')), 'finishing the story shows The End');
  check(await dd(page, () => window.__dd.ach.isUnlocked('story3') && window.__dd.storySave.done), 'the finished story is saved and unlocks "Happily Ever After"');
  await shot('23-story-end');
  await page.click('#endMenuBtn');
  check(await dd(page, () => window.__dd.state === 'title' && !window.__dd.story && document.querySelectorAll('.rivalTag').length === 0 && window.__dd.world.map === 'main'), 'Main menu leaves the story (and its map)');
  await page.click('#playBtn');
  check(/Complete/.test(await page.textContent('#storyProgress')), 'the Story card shows it is complete');
  await ctx.close();
}

// ============ 6. open world ============
{
  const { ctx, page } = await openPage({ viewport: { width: 1280, height: 720 } });
  const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
  await page.click('#playBtn');
  await page.click('#openBtn');
  await page.waitForFunction(() => window.__dd.story?.open && window.__dd.state === 'playing', null, { timeout: 60000 }).catch(() => {});
  check(await dd(page, () => window.__dd.world.map === 'open' && window.__dd.story?.open), 'Open World makes a new ocean and starts in it');
  const first = await dd(page, () => window.__dd.story.world.places.map((p) => p.name).join());
  check(await dd(page, () => !!window.__dd.story.dialog) && await page.isVisible('#talk'), 'a welcome message');
  await page.waitForTimeout(800);
  await shot('24-open-start');
  await dd(page, () => { while (window.__dd.story.dialog) window.__dd.story.advance(); });
  check(/Explore! 1 \/ \d+ places/.test(await page.textContent('#storyObj')), 'the objective counts places, shells and friends');
  // swim up to a friend: they ask for help, and the camera shows the way
  await dd(page, () => { const s = window.__dd.story, n = Object.values(s.npcs).find((m) => m.friend.quest.kind !== 'race') || Object.values(s.npcs)[0], c = window.__dd.ctrl; c.pos.x = n.pos.x + 4; c.pos.y = n.pos.y; c.pos.z = n.pos.z; c.yaw = -Math.PI / 2; window.__dd.follow.first = true; });
  await page.waitForFunction(() => !!window.__dd.story.dialog, null, { timeout: 10000 }).catch(() => {});
  check(await dd(page, () => !!window.__dd.story.dialog && typeof window.__dd.story.dialog.who === 'object'), 'a friend with a "!" asks for help');
  await shot('25-open-friend');
  await dd(page, () => { while (window.__dd.story.dialog) window.__dd.story.advance(); });
  check(await dd(page, () => !!window.__dd.story.quest && !!window.__dd.story.target), 'their quest starts, with somewhere to go');
  await page.waitForTimeout(1500);
  check(await dd(page, () => window.__dd.guide.active), 'the camera flies over to show the way');
  await shot('26-open-guide');
  await dd(page, () => window.__dd.guide.stop());
  // a golden shell
  await dd(page, () => { const sh = window.__dd.story.world.shells[0], c = window.__dd.ctrl; c.pos.x = sh.x; c.pos.y = sh.y; c.pos.z = sh.z; });
  await page.waitForFunction(() => window.__dd.story.got.size > 0, null, { timeout: 10000 }).catch(() => {});
  check(await dd(page, () => window.__dd.story.got.size === 1), 'golden shells can be collected');
  // the map shows this ocean
  await dd(page, () => { window.__dd.pause(); window.__dd.menu.openMap(); });
  await page.waitForTimeout(600);
  check(/friends helped/.test(await page.textContent('#menu')), 'the map shows this ocean');
  await shot('27-open-map');
  // Restart: another brand new ocean
  await dd(page, () => window.__dd.menu.cb.onRestart());
  await page.waitForTimeout(500);
  check(await dd(page, (f) => window.__dd.story?.open && window.__dd.story.world.places.map((p) => p.name).join() !== f, first), 'Restart makes a brand new ocean');
  await dd(page, () => { window.__dd.pause(); });
  await dd(page, () => window.__dd.menu.cb.onMainMenu());
  check(await dd(page, () => window.__dd.state === 'title' && !window.__dd.story && window.__dd.world.map === 'main'), 'Main menu leaves the open world');
  await ctx.close();
}

await browser.close();
const real = errors.filter((e) => !/GPU stall|Automatic fallback|swiftshader|WebGL-|ReadPixels/i.test(e));
if (real.length) { console.error('\nProblems:\n' + real.join('\n')); process.exit(1); }
console.log('\nOK - all checks passed, no console errors. Screenshots in', out);
