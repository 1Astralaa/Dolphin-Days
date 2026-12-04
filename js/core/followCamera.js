// Third-person orbit camera. Instead of smoothing its position (which makes it cut across the
// dolphin on fast turns), it smooths ANGLES around a softly-following pivot, so it always swings
// round the dolphin at a steady distance.
//  - mouse aim: the camera heading follows the mouse almost instantly (mouse-look), the dolphin
//    turns to catch up.
//  - stick / touch: the camera eases in behind the dolphin's heading.
// It also lags vertically during jumps (so they feel big), widens FOV with speed, never clips into
// the sea floor / island and never sits exactly on the water line.
import * as THREE from '../../lib/three.module.min.js';
import { CAMERA as C } from '../config.js';
import { damp, dampAngle, clamp } from './utils.js';
import { groundH, waveH } from '../world/heights.js';

export class FollowCamera {
  constructor(camera) {
    this.camera = camera;
    this.pivot = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.dist = C.distance; this.y = 0;
    this.shake = 0;
    this.fov = C.fov;
    this.first = true;
    this.below = false;
  }

  addShake(amount) { this.shake = Math.min(1, this.shake + amount); }

  // view: optional { yaw, pitch } (mouse aim)
  update(dt, d, t, view = null) {
    const inAir = d.mode === 'air';
    const targetYaw = view ? view.yaw : d.yaw;
    const targetPitch = view ? view.pitch * C.aimPitchFollow : inAir ? 0 : d.pitch * 0.5;
    const targetDist = C.distance + Math.max(0, d.speed) * C.distanceSpeed;

    if (this.first) {
      this.yaw = targetYaw; this.pitch = targetPitch; this.dist = targetDist;
      this.pivot.set(d.pos.x, d.pos.y, d.pos.z);
    }
    // angles: fast with the mouse, gentle "settle in behind" with a stick
    this.yaw = dampAngle(this.yaw, targetYaw, view ? C.aimYawResponse : C.yawResponse, dt);
    this.pitch = damp(this.pitch, targetPitch, view ? C.aimYawResponse : C.pitchResponse, dt);
    this.dist = damp(this.dist, targetDist, 2.5, dt);
    // pivot: follows the dolphin softly (absorbs bobbing; extra vertical lag in the air)
    this.pivot.x = damp(this.pivot.x, d.pos.x, C.pivotResponse, dt);
    this.pivot.z = damp(this.pivot.z, d.pos.z, C.pivotResponse, dt);
    this.pivot.y = damp(this.pivot.y, d.pos.y, inAir ? C.airYResponse : C.pivotResponse, dt);

    const cp = Math.cos(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = Math.cos(this.yaw) * cp;
    const p = this.pos.set(this.pivot.x - dx * this.dist, this.pivot.y - dy * this.dist + C.height, this.pivot.z - dz * this.dist);

    // stay clearly above or below the water (never straddling it):
    // shallow -> watch from above through the clear water; deeper -> follow underwater
    const s = waveH(p.x, p.z, t);
    const dolphinBelow = !inAir && d.depth > (this.below ? C.height + 0.3 : C.height + 0.8);
    this.below = dolphinBelow;
    let wantY = dolphinBelow ? Math.min(p.y, s - 0.6) : Math.max(p.y, s + 0.8);
    wantY = Math.max(wantY, groundH(p.x, p.z) + 0.8);
    // the surface/floor limits can jump; ease into them so the view never snaps
    this.y = this.first ? wantY : damp(this.y, wantY, 9, dt);
    p.y = Math.max(this.y, groundH(p.x, p.z) + 0.5);
    const sc = waveH(p.x, p.z, t);
    if (Math.abs(p.y - sc) < 0.15) p.y = sc + (dolphinBelow ? -0.15 : 0.15);
    this.first = false;

    // look just ahead of the dolphin along the view direction
    const ahead = inAir ? 1 : 2.2;
    this.look.set(this.pivot.x + dx * ahead, this.pivot.y + dy * ahead + 0.45, this.pivot.z + dz * ahead);

    const cam = this.camera;
    cam.position.copy(p);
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
