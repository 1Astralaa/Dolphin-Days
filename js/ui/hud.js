// Minimal HUD: depth / speed readout, boost hint and a toast for jumps and spins.
export class Hud {
  constructor(el) {
    this.el = el;
    this.depth = el.querySelector('#hudDepth');
    this.speed = el.querySelector('#hudSpeed');
    this.toast = el.querySelector('#toast');
    this.fps = el.querySelector('#fps');
    this.toastTimer = 0;
    this.lastText = '';
  }

  show(text, big = false) {
    this.toast.textContent = text;
    this.toast.classList.toggle('big', big);
    this.toast.classList.remove('show');
    void this.toast.offsetWidth; // restart the CSS animation
    this.toast.classList.add('show');
    this.toastTimer = 1.6;
  }

  onEvents(events) {
    for (const e of events) {
      if (e.type !== 'splash' || e.airTime < 0.45) continue;
      const parts = [];
      if (e.spins >= 1) parts.push(e.spins === 1 ? 'Spin!' : `${e.spins}x Spin!`);
      if (e.height > 5) parts.push('Huge air!');
      else if (e.height > 2.5) parts.push('Nice jump!');
      parts.push(`${e.height.toFixed(1)} m`);
      this.show(parts.join('  '), e.spins >= 1 || e.height > 5);
    }
  }

  update(dt, d, fps) {
    const text = d.mode === 'air' ? `Air ${Math.max(0, d.pos.y).toFixed(1)} m` : d.depth > 0.6 ? `Depth ${d.depth.toFixed(1)} m` : 'Surface';
    if (text !== this.lastText) { this.depth.textContent = text; this.lastText = text; }
    this.speed.style.width = `${Math.min(100, Math.abs(d.speed) / 20 * 100)}%`;
    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) this.toast.classList.remove('show'); }
    if (fps !== undefined) this.fps.textContent = `${fps} fps`;
  }
}
