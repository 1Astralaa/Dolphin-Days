// Smooth third-person chase camera. Follows behind the dolphin with springy lag, tilts with
// dives, lags vertically during jumps (so they feel big), widens FOV with speed, never clips
// into the sea floor/island and avoids sitting exactly on the water line.
import * as THREE from '../../lib/three.module.min.js';
import { CAMERA as C } from '../config.js';
import { damp, clamp } from './utils.js';
import { groundH, waveH } from '../world/heights.js';

export class FollowCamera {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.want = new THREE.Vector3();
    this.shake = 0;
    this.fov = C.fov;
    this.first = true;
    this.below = false;
  }

  addShake(amount) { this.shake = Math.min(1, this.shake + amount); }

  // view: optional { yaw, pitch } (mouse aim). The camera then looks where the mouse points,
  // instantly, while the dolphin turns to catch up.
  update(dt, d, t, view = null) {
    const inAir = d.mode === 'air';
    const yaw = view ? view.yaw : d.yaw;
    // look direction: heading plus part of the dive angle
    const cp = view ? view.pitch * 0.55 : inAir ? 0 : d.pitch * 0.5;
    const dirX = Math.sin(yaw) * Math.cos(cp), dirY = Math.sin(cp), dirZ = Math.cos(yaw) * Math.cos(cp);
    const resp = view ? C.aimResponse : C.posResponse;
    const dist = C.distance + Math.max(0, d.speed) * C.distanceSpeed;

    const want = this.want.set(d.pos.x - dirX * dist, d.pos.y - dirY * dist + C.height, d.pos.z - dirZ * dist);

    // keep the camera clearly above or below the water surface (never straddling it)
    const s = waveH(want.x, want.z, t);
    // shallow: watch from above, looking down through the clear water; deeper: follow underwater
    const dolphinBelow = !inAir && d.depth > (this.below ? C.height + 0.3 : C.height + 0.8);
    this.below = dolphinBelow;
    if (dolphinBelow) want.y = Math.min(want.y, s - 0.6);
    else want.y = Math.max(want.y, s + 0.8);

    if (this.first) { this.pos.copy(want); this.look.set(d.pos.x, d.pos.y, d.pos.z); this.first = false; }

    this.pos.x = damp(this.pos.x, want.x, resp, dt);
    this.pos.z = damp(this.pos.z, want.z, resp, dt);
    this.pos.y = damp(this.pos.y, want.y, inAir ? C.airYResponse : resp, dt);

    // collisions with the ground
    const g = groundH(this.pos.x, this.pos.z) + 0.8;
    if (this.pos.y < g) this.pos.y = g;
    // never exactly on the surface line (looks broken): nudge to the dolphin's side
    const sc = waveH(this.pos.x, this.pos.z, t);
    if (Math.abs(this.pos.y - sc) < 0.15) this.pos.y = sc + (dolphinBelow ? -0.15 : 0.15);

    // look a bit ahead of the dolphin
    const f = view
      ? { x: Math.sin(view.yaw) * Math.cos(view.pitch), y: Math.sin(view.pitch), z: Math.cos(view.yaw) * Math.cos(view.pitch) }
      : d.forward();
    const ahead = inAir ? 1 : 2.5;
    const lr = view ? C.aimResponse * 2 : C.lookResponse;
    this.look.x = damp(this.look.x, d.pos.x + f.x * ahead, lr, dt);
    this.look.y = damp(this.look.y, d.pos.y + f.y * ahead + 0.45, lr, dt);
    this.look.z = damp(this.look.z, d.pos.z + f.z * ahead, lr, dt);

    const cam = this.camera;
    cam.position.copy(this.pos);
    if (this.shake > 0) {
      const k = this.shake * 0.25;
      cam.position.x += (Math.random() - 0.5) * k; cam.position.y += (Math.random() - 0.5) * k;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    cam.lookAt(this.look);

    const fovTarget = C.fov + clamp(d.speed - 7, 0, 14) * C.fovSpeed;
    this.fov = damp(this.fov, fovTarget, 3, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
