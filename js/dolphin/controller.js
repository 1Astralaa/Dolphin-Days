// Dolphin movement: swimming, turning, boosting, diving, riding the surface, breaching,
// airborne arcs with spins, and re-entry. Pure logic with no rendering, so it can be tested in Node.
//
// Input: { x: -1..1 (right +), y: -1..1 (up +), boost: bool, jump: bool (pressed this frame) }
// Optional (touch): { spin: -1..1 } replaces x for spinning in the air.
// Optional (mouse & keyboard): { throttle: -1..1 } W/S forward / back (no key = drift; without it
// the dolphin always cruises), { strafe: -1..1 } A/D swim sideways (and spin in the air),
// { aimYaw, aimPitch } (radians): mouse aim; the dolphin steers towards it instead of using x / y.
// Frame: yaw 0 faces +Z; forward = (sin yaw cos pitch, sin pitch, cos yaw cos pitch).
import { DOLPHIN as C, WORLD } from '../config.js';
import { clamp, damp, dampAngle, lerp, wrapAngle, range, TAU } from '../core/utils.js';
import { groundH, waveH, mapLimit } from '../world/heights.js';
import { collideSphere } from '../world/collision.js';

const BODY_R = 0.7, NOSE_R = 0.35, NOSE = 0.95;   // the dolphin's body and nose, for bumping into rocks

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
    this.air = { time: 0, maxY: 0, spin: 0, bumps: 0 };
    this.anim = { phase: 0, amp: 0.08, turn: 0, arch: 0, demand: 0.5, kicking: true, bout: 1 };
    // purely visual body motion on top of the steering (head nods, lead into turns, ...).
    // The camera and physics ignore it, so it never affects control.
    this.look = { yaw: 0, pitch: 0, roll: 0, heave: 0 };
    this.rollVel = 0;
    this.target = C.cruiseSpeed; this.strafe = 0; this.t = 0;
    this.underTime = 0; this.breathTimer = 4;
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
    this.t = t;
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
    const keys = input.throttle !== undefined;
    const throttle = keys ? input.throttle : 1;
    let target;
    if (leaping) target = C.leapSpeed;
    else if (input.boost && throttle >= 0) target = C.boostSpeed;
    else if (throttle > 0) target = C.cruiseSpeed * throttle;
    else if (throttle < 0) target = C.backSpeed * throttle;   // swim backwards
    else target = C.idleSpeed;                               // gentle drift when not moving
    const rate = keys && !this.boosting
      ? (target > this.speed ? C.moveAccel : C.moveDrag)      // W / S: quick, easy starts and stops
      : target > this.speed ? (this.boosting ? C.boostAccel : C.accel) : C.drag;
    this.speed = damp(this.speed, target, rate, dt);
    this.target = target;
    this.strafe = input.strafe || 0;
    if (leaping) this.speed = Math.max(this.speed, lerp(C.cruiseSpeed, C.leapSpeed, 0.75));

    // steering: tighter turns when slow, wider when fast
    const fast = clamp((this.speed - C.cruiseSpeed) / (C.boostSpeed - C.cruiseSpeed), 0, 1);
    const maxRate = lerp(C.turnRate, C.turnRateFast, fast);
    const aiming = input.aimYaw !== undefined;
    let targetYawRate, pitchTarget, steer;
    if (aiming) {
      // mouse aim: turn towards where the camera looks (eases in as it lines up, no overshoot)
      targetYawRate = clamp(wrapAngle(input.aimYaw - this.yaw) * C.aimGain, -maxRate * 1.25, maxRate * 1.25);
      pitchTarget = clamp(input.aimPitch, -C.pitchMax, C.pitchMax);
      steer = clamp(-targetYawRate / maxRate, -1, 1);
    } else {
      targetYawRate = -input.x * maxRate;
      pitchTarget = input.y * C.pitchMax;
      steer = input.x;
    }
    const lean = steer + this.strafe * 0.5;
    this.yawRate = damp(this.yawRate, targetYawRate, aiming ? C.aimTurnResponse : 8, dt);
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);

    if (leaping) pitchTarget = Math.max(pitchTarget, C.leapPitch);
    const prevPitch = this.pitch;
    this.pitch = damp(this.pitch, pitchTarget, leaping ? 7 : aiming ? C.aimPitchResponse : C.pitchResponse, dt);

    // bank into turns (a soft spring: leans in, overshoots a touch and settles, like a real body),
    // and settle any leftover spin from a jump
    const rollTarget = clamp(lean, -1, 1) * C.bankMax * (0.45 + 0.55 * fast);
    this.rollVel += (wrapAngle(rollTarget - this.roll) * C.rollSpring - this.rollVel * C.rollDamping) * dt;
    this.roll = wrapAngle(this.roll + this.rollVel * dt);

    // move
    const f = this.forward();
    let nx = this.pos.x + f.x * this.speed * dt;
    let ny = this.pos.y + f.y * this.speed * dt;
    let nz = this.pos.z + f.z * this.speed * dt;
    if (this.strafe) {
      // swim sideways (A / D): right = (-cos yaw, 0, sin yaw)
      const side = this.strafe * C.strafeSpeed * dt;
      nx += -Math.cos(this.yaw) * side; nz += Math.sin(this.yaw) * side;
    }
    // an ocean current carries you along (Story mode), and gently lines you up with it
    const fl = input.flow;
    this.inFlow = !!(fl && (fl.x || fl.z));
    if (this.inFlow) {
      nx += fl.x * dt; ny += fl.y * dt; nz += fl.z * dt;
      const k = Math.hypot(fl.x, fl.z) / 13;
      if (!aiming) this.yaw = dampAngle(this.yaw, Math.atan2(fl.x, fl.z), 0.8 * k, dt);
    }
    // rocks and structures: slide along them instead of swimming through
    const q = { x: nx, y: ny, z: nz };
    const hit = this.hitSolids(q, dt);
    if (hit) {
      nx = q.x; ny = q.y; nz = q.z;
      const into = -(f.x * hit.x + f.y * hit.y + f.z * hit.z);   // 1 = head on
      if (into > 0.2) this.speed = damp(this.speed, this.speed * (1 - into * 0.7), 8, dt);
      if (into > 0.5 && this.speed > 6 && this.t - (this.lastBump || -9) > 0.6) { this.lastBump = this.t; this.events.push({ type: 'bump' }); }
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
    const limit = mapLimit();
    if (dist > limit) {
      this.yaw = dampAngle(this.yaw, Math.atan2(-nx, -nz), clamp((dist - limit) / 15, 0.3, 4), dt);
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
    this.breathe(dt, surfN);
    this.animate(dt, input, prevPitch);
  }

  // Move from the current position to q (in small steps, so nothing is skipped at speed), pushed
  // out of anything solid on the way. Changes q; returns the push direction, or null.
  hitSolids(q, dt) {
    const p0 = this.pos;
    const dx = q.x - p0.x, dy = q.y - p0.y, dz = q.z - p0.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.3));
    const p = { x: p0.x, y: p0.y, z: p0.z };
    const f = this.forward();
    let n = null;
    for (let i = 0; i < steps; i++) {
      p.x += dx / steps; p.y += dy / steps; p.z += dz / steps;
      let h = collideSphere(p, BODY_R);
      if (h) n = { x: h.x, y: h.y, z: h.z };
      const nose = { x: p.x + f.x * NOSE, y: p.y + f.y * NOSE, z: p.z + f.z * NOSE };
      h = collideSphere(nose, NOSE_R);
      if (h) {
        p.x = nose.x - f.x * NOSE; p.y = nose.y - f.y * NOSE; p.z = nose.z - f.z * NOSE;
        n ||= { x: h.x, y: h.y, z: h.z };
      }
    }
    if (n) { q.x = p.x; q.y = p.y; q.z = p.z; }
    return n;
  }

  launch(f) {
    this.mode = 'air';
    this.launchPoint = { x: this.pos.x, z: this.pos.z }; // somewhere swimmable, for a respawn
    this.underTime = 0; this.breathTimer = range(Math.random, 5, 9);
    this.vel.x = f.x * this.speed; this.vel.y = f.y * this.speed; this.vel.z = f.z * this.speed;
    this.spinVel = 0;
    this.air.time = 0; this.air.maxY = this.pos.y; this.air.spin = 0; this.air.bumps = 0;
    this.leapTimer = 0;
    this.events.push({ type: 'breach', x: this.pos.x, y: 0, z: this.pos.z, power: Math.min(1, this.vel.y / 14) });
  }

  // ---------------- airborne ----------------
  fly(dt, input, t) {
    // spin / air steering: mouse or stick, or A / D; touch sends a dedicated, stronger `spin`
    // (with mouse aim, A / D spin: moving the mouse just looks around)
    const sx = clamp((input.spin ?? input.x) + (input.strafe || 0), -1, 1);
    const v = this.vel;
    v.y -= C.gravity * dt;
    // a little steering in the air: rotate the horizontal velocity
    const turn = -sx * C.airTurnRate * dt;
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const vx = v.x * cs + v.z * sn, vz = -v.x * sn + v.z * cs;
    v.x = vx; v.z = vz;
    const q = { x: this.pos.x + v.x * dt, y: this.pos.y + v.y * dt, z: this.pos.z + v.z * dt };
    const hit = this.hitSolids(q, dt);
    this.pos.x = q.x; this.pos.y = q.y; this.pos.z = q.z;
    if (hit) {
      // bounce off rocks: lose the speed going into them
      const vn = v.x * hit.x + v.y * hit.y + v.z * hit.z;
      if (vn < 0) { v.x -= hit.x * vn * 1.3; v.y -= hit.y * vn * 1.3; v.z -= hit.z * vn * 1.3; }
      if (vn < -4 && this.t - (this.lastBump || -9) > 0.4) { this.lastBump = this.t; this.events.push({ type: 'bump' }); }
    }

    const horiz = Math.hypot(v.x, v.z);
    this.yaw = Math.atan2(v.x, v.z);
    this.yawRate = turn / dt;
    const prevPitch = this.pitch;
    this.pitch = damp(this.pitch, Math.atan2(v.y, Math.max(horiz, 0.5)), 10, dt); // nose follows the arc

    // spins: steer in the air to barrel-roll
    this.spinVel = damp(this.spinVel, sx * C.airSpinRate, 5, dt);
    const dRoll = this.spinVel * dt;
    this.roll += dRoll;
    this.air.spin += dRoll;
    if (Math.abs(sx) < 0.1) this.roll = dampAngle(this.roll, 0, 2, dt);

    this.air.time += dt;
    this.air.maxY = Math.max(this.air.maxY, this.pos.y);

    // landed on dry land: straight back into the sea where the jump started
    const g = groundH(this.pos.x, this.pos.z);
    const surfHere = waveH(this.pos.x, this.pos.z, t);
    if (g > -0.2 && this.pos.y < g + 0.35) return this.respawn(t);
    // landed in water too shallow to swim in: skid off it, always towards deeper water
    const shallow = -(C.surfaceDepth + C.floorClearance + 0.5);
    if (g > shallow && this.pos.y < surfHere && v.y < 0) {
      const gx = groundH(this.pos.x + 1, this.pos.z) - groundH(this.pos.x - 1, this.pos.z);
      const gz = groundH(this.pos.x, this.pos.z + 1) - groundH(this.pos.x, this.pos.z - 1);
      if (++this.air.bumps > 3) return this.respawn(t); // still stuck in the shallows: back to the sea
      const len = Math.hypot(gx, gz) || 1, hs = Math.max(7, Math.hypot(v.x, v.z) * 0.5);
      v.x = -gx / len * hs; v.z = -gz / len * hs; v.y = Math.max(Math.abs(v.y) * 0.3, 3);
      this.pos.y = surfHere + 0.05;
      this.events.push({ type: 'bump' });
    }

    const surf = waveH(this.pos.x, this.pos.z, t);
    if (this.pos.y < surf && v.y < 0) this.enterWater();
    this.animate(dt, input, prevPitch);
  }

  // Put the dolphin back in the water at the spot it jumped from, facing out to sea.
  respawn(t) {
    const p = this.launchPoint || WORLD.spawn;
    const surf = waveH(p.x, p.z, t);
    const floor = groundH(p.x, p.z) + C.floorClearance;
    this.mode = 'swim';
    this.pos.x = p.x; this.pos.z = p.z;
    this.pos.y = Math.max(floor, Math.min(surf - 1.2, (surf + floor) / 2));
    // face downhill, towards deeper water (away from whichever island it was)
    const gx = groundH(p.x + 3, p.z) - groundH(p.x - 3, p.z), gz = groundH(p.x, p.z + 3) - groundH(p.x, p.z - 3);
    this.yaw = Math.hypot(gx, gz) > 1e-3 ? Math.atan2(-gx, -gz) : Math.atan2(p.x, p.z);
    this.pitch = 0; this.roll = 0; this.rollVel = 0; this.yawRate = 0; this.spinVel = 0;
    this.speed = C.cruiseSpeed * 0.6;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.leapTimer = 0;
    this.events.push({ type: 'respawn', x: this.pos.x, z: this.pos.z });
  }

  enterWater() {
    const v = this.vel;
    const total = Math.hypot(v.x, v.y, v.z);
    this.mode = 'swim';
    this.speed = Math.max(C.cruiseSpeed, total * C.entrySpeedKeep);
    this.pitch = clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -1.2, 0);
    const spins = Math.round(Math.abs(this.air.spin) / TAU);
    this.roll = wrapAngle(this.roll); this.rollVel = 0;
    this.events.push({
      type: 'splash', x: this.pos.x, y: 0, z: this.pos.z,
      power: Math.min(1, Math.abs(v.y) / 14),
      airTime: this.air.time, height: Math.max(0, this.air.maxY), spins,
    });
  }

  // ---------------- breathing ----------------
  // After a dive the dolphin blows a spout as it reaches the surface, and every so often while it
  // rests there.
  breathe(dt, surf) {
    if (this.depth > 1.5) { this.underTime += dt; return; }
    if (!this.atSurface) return;
    this.breathTimer -= dt;
    if (this.underTime > 2.5 || this.breathTimer <= 0) {
      const f = this.forward();
      this.events.push({ type: 'blow', x: this.pos.x + f.x * 0.45, y: surf + 0.15, z: this.pos.z + f.z * 0.45 });
      this.breathTimer = range(Math.random, 6, 10);
    }
    this.underTime = 0;
  }

  // ---------------- animation values for the model ----------------
  // How the body moves, separate from where it's going: the tail works hard to speed up, keeps a
  // steady rhythm at cruise and stops to glide when slowing; each stroke nods the head and lifts the
  // body; the head leads into turns; when drifting it kicks lazily, glides, and sways.
  animate(dt, input, prevPitch) {
    const a = this.anim, L = this.look;
    const inAir = this.mode === 'air';
    const speed = Math.abs(this.speed);

    let demand = 0, idle = 0;
    if (!inAir) {
      const hold = clamp(speed / C.boostSpeed, 0, 1);                          // effort to keep going
      const push = clamp((Math.abs(this.target) - speed) / 4, -1, 1);          // speeding up / slowing
      demand = clamp(0.2 + hold * 0.65 + push * 0.6 + Math.abs(this.strafe) * 0.25, 0, 1);
      if (push < -0.15) demand *= 0.2;                                         // slowing down: glide
      idle = clamp(1 - (speed - C.idleSpeed) / 2, 0, 1) * (Math.abs(this.target) <= C.idleSpeed + 0.01 ? 1 : 0);
      if (idle > 0) {
        // drifting: a few lazy kicks, then a glide
        a.bout -= dt;
        if (a.bout <= 0) { a.kicking = !a.kicking; a.bout = a.kicking ? range(Math.random, 0.8, 1.6) : range(Math.random, 1.4, 3.2); }
        demand = lerp(demand, a.kicking ? 0.3 : 0.02, idle);
      }
    }
    a.demand = damp(a.demand, demand, 3, dt);
    const dm = a.demand;

    a.phase += dt * (inAir ? 2 : 2.4 + dm * 9);
    a.amp = damp(a.amp, inAir ? 0.025 : 0.02 + 0.15 * dm, 4, dt);
    a.turn = damp(a.turn, inAir ? 0 : clamp(this.yawRate * 0.17 + this.strafe * 0.12, -0.45, 0.45), 6, dt);
    const pitchRate = (this.pitch - prevPitch) / Math.max(dt, 1e-4);
    a.arch = damp(a.arch, inAir ? -0.16 : clamp(-pitchRate * 0.08, -0.12, 0.12), 5, dt);

    // whole-body motion
    const stroke = Math.sin(a.phase + 0.5);                // tail down -> head up
    let yawT = 0, pitchT = 0, rollT = 0, heaveT = 0;
    if (!inAir) {
      pitchT = stroke * a.amp * 0.35;
      heaveT = stroke * a.amp * 0.14;
      yawT = clamp(this.yawRate * 0.1, -0.22, 0.22) - this.strafe * 0.3; // head leads the turn / sideways swim
      const t = this.t;
      pitchT += idle * Math.sin(t * 0.45) * 0.05;          // drifting: slow, relaxed sway
      rollT = idle * Math.sin(t * 0.6 + 1) * 0.07;
      if (this.atSurface) {
        // ride the swell: tilt with the slope of the waves
        const f = this.forward(), x = this.pos.x, z = this.pos.z;
        const along = waveH(x + f.x * 1.2, z + f.z * 1.2, t) - waveH(x - f.x * 1.2, z - f.z * 1.2, t);
        const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
        const side = waveH(x + rx, z + rz, t) - waveH(x - rx, z - rz, t);
        pitchT += Math.atan2(along, 2.4) * 0.8;
        rollT += Math.atan2(side, 2) * 0.5;
      }
    }
    const k = inAir ? 8 : 7;
    L.yaw = damp(L.yaw, yawT, k, dt);
    L.pitch = damp(L.pitch, pitchT, inAir ? 8 : 12, dt);
    L.roll = damp(L.roll, rollT, k, dt);
    L.heave = damp(L.heave, heaveT, 12, dt);
  }
}
