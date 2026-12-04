// The map screen: a top-down chart of the islands and reefs (north = up), the places you have found
// (and "?" where something is still waiting to be found), and where you are.
import { groundH, PLACES, MAP_RADIUS } from '../world/heights.js';

const RES = 220;
let base = null;
function baseImage() {
  if (base) return base;
  base = document.createElement('canvas');
  base.width = base.height = RES;
  const ctx = base.getContext('2d');
  const img = ctx.createImageData(RES, RES);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = (i + 0.5) / RES * 2 * MAP_RADIUS - MAP_RADIUS, z = (j + 0.5) / RES * 2 * MAP_RADIUS - MAP_RADIUS;
    const h = groundH(x, z);
    let c;
    if (h > 2.2) c = mix([113, 196, 76], [74, 150, 60], (h - 2.2) / 8);
    else if (h > 0) c = [246, 228, 180];
    else if (h > -3) c = mix([150, 245, 228], [70, 215, 215], -h / 3);
    else if (h > -12) c = mix([70, 215, 215], [25, 150, 200], (-h - 3) / 9);
    else c = mix([25, 150, 200], [10, 70, 135], (-h - 12) / 30);
    const k = (j * RES + i) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return base;
}

export function drawMap(canvas, { explore, pos, yaw, shellTotal }) {
  const size = canvas.clientWidth || 360;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const S = size, toX = (x) => (x + MAP_RADIUS) / (2 * MAP_RADIUS) * S, toY = (z) => (z + MAP_RADIUS) / (2 * MAP_RADIUS) * S;
  ctx.imageSmoothingEnabled = true;
  ctx.save();
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(baseImage(), 0, 0, S, S);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2); ctx.stroke();

  // places
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.max(10, S * 0.032)}px system-ui, sans-serif`;
  for (const p of PLACES) {
    const x = toX(p.x), y = toY(p.z), known = explore.found.has(p.id);
    ctx.fillStyle = known ? '#ffd36e' : 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = 'rgba(5,40,60,0.85)'; ctx.lineWidth = 3;
    if (known) {
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
      const ty = y + (p.id === 'palm' ? S * 0.11 : -8);
      ctx.strokeText(p.name, x, ty); ctx.fillText(p.name, x, ty);
    } else {
      ctx.font = `900 ${Math.max(14, S * 0.05)}px system-ui, sans-serif`;
      ctx.strokeText('?', x, y + 5); ctx.fillText('?', x, y + 5);
      ctx.font = `800 ${Math.max(10, S * 0.032)}px system-ui, sans-serif`;
    }
  }
  // you are here: an arrow pointing the way the dolphin faces (yaw 0 = +z = down the map)
  const x = toX(Math.max(-MAP_RADIUS, Math.min(MAP_RADIUS, pos.x))), y = toY(Math.max(-MAP_RADIUS, Math.min(MAP_RADIUS, pos.z)));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-yaw + Math.PI);
  ctx.fillStyle = '#ff5f7e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  return `${explore.placeCount} / ${PLACES.length} places found  ·  ${explore.shellCount} / ${shellTotal} golden shells`;
}
