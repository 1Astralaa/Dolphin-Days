// Dolphin movement: swimming, turning, boosting, diving, riding the surface, breaching,
// airborne arcs with spins, and re-entry. Pure logic with no rendering, so it can be tested in Node.
//
// Input: { x: -1..1 (right +), y: -1..1 (up +), boost: bool, jump: bool (pressed this frame) }
// Optional "aim" mode (mouse & keyboard): { aim: { yaw, pitch }, throttle: -1..1 } -> the dolphin
// turns towards the aimed direction, W/S (throttle) move forward/back and x (A/D) swims sideways.
// Frame: yaw 0 faces +Z; forward = (sin yaw cos pitch, sin pitch, cos yaw cos pitch).
import { DOLPHIN as C, WORLD } from '../config.js';
import { clamp, damp, dampAngle, lerp, wrapAngle, TAU } from '../core/utils.js';
import { groundH, waveH } from '../world/heights.js';

export class DolphinController {
  constructor() { this.reset(); }

  reset() {
    const s = WORLD.spawn;
    this.pos = { x: s.x, y: s.y, z: s.z };
    this.vel = { x: 0, y: 0, z: 0 };          // used while airborne
    this.yaw = s.yaw; this.pitch = 0; this.roll = 0;
    this.speed = C.cruiseSpeed;
    this.yawRate = 0; this.spinVel = 0;
    this.mode = 'swim';                         // 'swim' | 'air'
    this.atSurface = false;
    this.boosting = false;
    this.leapTimer = 0;
    this.air = { time: 0, maxY: 0, spin: 0 };
    this.anim = { phase: 0, amp: 0.08, turn: 0, arch: 0 };
    this.events = [];
    this.depth = 0;
    this.forced = false;   // true while the world (shore / boundary) is turning the dolphin
  }

  forward(out = {}) {
    const cp = Math.cos(this.pitch);
    out.x = Math.sin(this.yaw) * cp; out.y = Math.sin(this.pitch); out.z = Math.cos(this.yaw) * cp;
    return out;
  }

  update(dt, input, t) {
    this.events.length = 0;
    if (this.mode === 'swim') this.swim(dt, input, t); else this.fly(dt, input, t);
    this.depth = waveH(this.pos.x, this.pos.z, t) - this.pos.y;
    return this.events;
  }

  // ---------------- underwater / surface ----------------
  swim(dt, input, t) {
    const surf = waveH(this.pos.x, this.pos.z, t);

    // jump: only near the surface. Gives a burst of speed with the nose held up -> breach.
    if (input.jump && surf - this.pos.y < C.leapWindow) {
      this.leapTimer = C.leapTime;
      this.events.push({ type: 'leap' });
    }
    this.leapTimer = Math.max(0, this.leapTimer - dt);
    const leaping = this.leapTimer > 0;
    this.boosting = input.boost || leaping;

    // speed
    const aiming = !!input.aim;
    const throttle = aiming ? (input.throttle || 0) : 1;
    let target;
    if (leaping) target = C.leapSpeed;
    else if (input.boost && throttle >= 0) target = C.boostSpeed;
    else if (throttle > 0) target = C.cruiseSpeed * throttle;
    else if (throttle < 0) target = C.backSpeed * throttle;   // swim backwards
    else target = C.idleSpeed;                               // gentle drift when not moving
    const rate = aiming && !this.boosting
      ? (target > this.speed ? C.moveAccel : C.moveDrag)      // W / S: quick, easy starts and stops
      : target > this.speed ? (this.boosting ? C.boostAccel : C.accel) : C.drag;
    this.speed = damp(this.speed, target, rate, dt);
    if (leaping) this.speed = Math.max(this.speed, lerp(C.cruiseSpeed, C.leapSpeed, 0.75));

    // steering: tighter turns when slow, wider when fast
    const fast = clamp((this.speed - C.cruiseSpeed) / (C.boostSpeed - C.cruiseSpeed), 0, 1);
    let targetYawRate, pitchTarget, lean;
    if (aiming) {
      // turn towards where the mouse points, as fast as the dolphin can
      const err = wrapAngle(input.aim.yaw - this.yaw);
      const maxRate = lerp(C.aimTurnRate, C.turnRateFast * 1.4, fast);
      targetYawRate = clamp(err * C.aimTurnGain, -maxRate, maxRate);
      pitchTarget = clamp(input.aim.pitch, -C.pitchMax, C.pitchMax);
      // bank from the dolphin's actual (smoothed) turning, so small mouse wiggles don't wobble it
      lean = clamp(-this.yawRate / C.aimTurnRate, -1, 1) * 0.9 + input.x * 0.5;
    } else {
      targetYawRate = -input.x * lerp(C.turnRate, C.turnRateFast, fast);
      pitchTarget = input.y * C.pitchMax;
      lean = input.x;
    }
    this.yawRate = damp(this.yawRate, targetYawRate, aiming ? 10 : 8, dt);
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);

    if (leaping) pitchTarget = Math.max(pitchTarget, C.leapPitch);
    const prevPitch = this.pitch;
    this.pitch = damp(this.pitch, pitchTarget, leaping ? 7 : aiming ? C.aimPitchResponse : C.pitchResponse, dt);

    // bank into turns, settle any leftover spin from a jump
    this.roll = dampAngle(this.roll, clamp(lean, -1, 1) * C.bankMax * (0.45 + 0.55 * fast), 5, dt);

    // move
    const f = this.forward();
    let nx = this.pos.x + f.x * this.speed * dt;
    let ny = this.pos.y + f.y * this.speed * dt;
    let nz = this.pos.z + f.z * this.speed * dt;
    if (aiming && input.x) {
      // swim sideways (A / D): right = (-cos yaw, 0, sin yaw)
      const side = input.x * C.strafeSpeed * dt;
      nx += -Math.cos(this.yaw) * side; nz += Math.sin(this.yaw) * side;
    }
    this.forced = false;

    // shallow water / land: the dolphin can't swim there; slide along and turn away
    // (limit is relative to mean sea level, with room for the wave troughs, so the floor and
    // the surface constraints below can never overlap)
    const shallow = -(C.surfaceDepth + C.floorClearance + 0.5);
    const g = groundH(nx, nz);
    if (g > shallow) {
      const gx = groundH(nx + 1, nz) - groundH(nx - 1, nz), gz = groundH(nx, nz + 1) - groundH(nx, nz - 1);
      const away = Math.atan2(-gx, -gz); // downhill = towards deeper water
      this.yaw = dampAngle(this.yaw, away, 4, dt);
      this.speed = damp(this.speed, Math.min(this.speed, C.cruiseSpeed * 0.5), 3, dt);
      this.forced = true;
      nx = this.pos.x; nz = this.pos.z;
      const len = Math.hypot(gx, gz) || 1;
      nx -= gx / len * 2 * dt * 4; nz -= gz / len * 2 * dt * 4;
    }

    // sea floor
    const floor = groundH(nx, nz) + C.floorClearance;
    if (ny < floor) {
      ny = floor;
      if (this.pitch < 0) this.pitch = damp(this.pitch, 0.1, 10, dt);
    }

    // soft world boundary: turn back towards the island
    const dist = Math.hypot(nx, nz);
    if (dist > C.worldRadius) {
      this.yaw = dampAngle(this.yaw, Math.atan2(-nx, -nz), clamp((dist - C.worldRadius) / 15, 0.3, 4), dt);
      this.forced = true;
    }

    // surface: breach if moving up fast enough, otherwise ride just under the waves
    const surfN = waveH(nx, nz, t);
    const rideY = surfN - C.surfaceDepth;
    const vy = Math.sin(this.pitch) * this.speed;
    this.atSurface = false;
    if (ny > rideY) {
      if (vy > C.breachVy) {
        this.pos.x = nx; this.pos.y = ny; this.pos.z = nz;
        if (leaping) { // a jump always gives a full, consistent leap
          this.pitch = Math.max(this.pitch, C.leapPitch);
          this.speed = Math.max(this.speed, C.leapSpeed);
          this.forward(f);
        }
        this.launch(f);
        return this.animate(dt, input, prevPitch);
      }
      ny = Math.min(damp(this.pos.y, rideY, 12, dt), rideY); // ease up to the surface, follow it down exactly
      this.atSurface = true;
      if (this.pitch > 0) this.pitch = damp(this.pitch, 0, 6, dt);
    }

    this.pos.x = nx; this.pos.y = Math.max(ny, floor); this.pos.z = nz;
    this.animate(dt, input, prevPitch);
  }

  launch(f) {
    this.mode = 'air';
    this.vel.x = f.x * this.speed; this.vel.y = f.y * this.speed; this.vel.z = f.z * this.speed;
    this.spinVel = 0;
    this.air.time = 0; this.air.maxY = this.pos.y; this.air.spin = 0;
    this.leapTimer = 0;
    this.events.push({ type: 'breach', x: this.pos.x, y: 0, z: this.pos.z, power: Math.min(1, this.vel.y / 14) });
  }

  // ---------------- airborne ----------------
  fly(dt, input, t) {
    const v = this.vel;
    v.y -= C.gravity * dt;
    // a little steering in the air: rotate the horizontal velocity
    const turn = -input.x * C.airTurnRate * dt;
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const vx = v.x * cs + v.z * sn, vz = -v.x * sn + v.z * cs;
    v.x = vx; v.z = vz;
    this.pos.x += v.x * dt; this.pos.y += v.y * dt; this.pos.z += v.z * dt;

    const horiz = Math.hypot(v.x, v.z);
    this.yaw = Math.atan2(v.x, v.z);
    this.yawRate = turn / dt;
    const prevPitch = this.pitch;
    this.pitch = damp(this.pitch, Math.atan2(v.y, Math.max(horiz, 0.5)), 10, dt); // nose follows the arc

    // spins: steer in the air to barrel-roll
    this.spinVel = damp(this.spinVel, input.x * C.airSpinRate, 5, dt);
    const dRoll = this.spinVel * dt;
    this.roll += dRoll;
    this.air.spin += dRoll;
    if (Math.abs(input.x) < 0.1) this.roll = dampAngle(this.roll, 0, 2, dt);

    this.air.time += dt;
    this.air.maxY = Math.max(this.air.maxY, this.pos.y);

    // landed on the beach? bounce back towards the sea
    const g = groundH(this.pos.x, this.pos.z);
    if (g > -0.2 && this.pos.y < g + 0.35) {
      this.pos.y = g + 0.35;
      v.x *= -0.4; v.z *= -0.4; v.y = Math.max(Math.abs(v.y) * 0.3, 3);
      this.events.push({ type: 'bump' });
    }

    const surf = waveH(this.pos.x, this.pos.z, t);
    if (this.pos.y < surf && v.y < 0) this.enterWater();
    this.animate(dt, input, prevPitch);
  }

  enterWater() {
    const v = this.vel;
    const total = Math.hypot(v.x, v.y, v.z);
    this.mode = 'swim';
    this.speed = Math.max(C.cruiseSpeed, total * C.entrySpeedKeep);
    this.pitch = clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -1.2, 0);
    const spins = Math.round(Math.abs(this.air.spin) / TAU);
    this.roll = wrapAngle(this.roll);
    this.events.push({
      type: 'splash', x: this.pos.x, y: 0, z: this.pos.z,
      power: Math.min(1, Math.abs(v.y) / 14),
      airTime: this.air.time, height: Math.max(0, this.air.maxY), spins,
    });
  }

  // ---------------- animation values for the model ----------------
  animate(dt, input, prevPitch) {
    const a = this.anim;
    const inAir = this.mode === 'air';
    const effort = inAir ? 0.15 : 0.45 + 0.55 * clamp((this.speed - 3) / (C.boostSpeed - 3), 0, 1);
    a.phase += dt * (inAir ? 2.5 : 3.2 + this.speed * 0.6);
    a.amp = damp(a.amp, inAir ? 0.03 : 0.06 + 0.11 * effort, 4, dt);
    a.turn = damp(a.turn, inAir ? 0 : clamp(this.yawRate * 0.13, -0.35, 0.35), 6, dt);
    const pitchRate = (this.pitch - prevPitch) / Math.max(dt, 1e-4);
    a.arch = damp(a.arch, inAir ? -0.16 : clamp(-pitchRate * 0.08, -0.12, 0.12), 5, dt);
  }
}
