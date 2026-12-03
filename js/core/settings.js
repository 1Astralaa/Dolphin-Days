// Player settings, saved in the browser (localStorage) so they survive reloads.
const KEY = 'dolphin-days-settings-v1';

export const SCHEMES = ['kbm', 'gamepad', 'touch'];

// First launch: touch screen on phones/tablets, mouse & keyboard elsewhere.
function defaultScheme() {
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return coarse ? 'touch' : 'kbm';
}

const DEFAULTS = { scheme: null, invertY: false, mouseSens: 1, seenVersion: null };

export function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode etc. */ }
  const s = { ...DEFAULTS, ...saved };
  if (!SCHEMES.includes(s.scheme)) s.scheme = defaultScheme();
  s.mouseSens = Math.min(3, Math.max(0.25, Number(s.mouseSens) || 1));
  return s;
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
