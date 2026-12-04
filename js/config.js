// All gameplay tuning in one place. Tweak these to change how the dolphin feels.

export const DOLPHIN = {
  // Swimming speeds (m/s)
  cruiseSpeed: 7,        // speed with no input
  boostSpeed: 17,        // speed while boost is held
  leapSpeed: 16,         // burst speed used by the jump button
  accel: 1.8,            // how quickly speed approaches its target (per second)
  boostAccel: 3.2,       // faster response while boosting
  drag: 1.2,             // slow-down rate when releasing boost
  idleSpeed: 0.8,        // mouse & keyboard: gentle drift when no movement key is held
  backSpeed: 2.5,        // mouse & keyboard: swimming backwards (S)
  strafeSpeed: 4,        // mouse & keyboard: swimming sideways (A / D)

  // Steering
  turnRate: 2.1,         // rad/s at cruise speed
  turnRateFast: 1.45,    // rad/s at boost speed (wider arcs when fast)
  pitchMax: 1.15,        // max nose up/down angle underwater (rad, ~66°)
  pitchResponse: 3.2,    // how quickly the nose follows the stick
  aimGain: 3.5,            // mouse aim: turn rate per radian between heading and aim (with the turn smoothing, settles without overshoot)
  aimTurnResponse: 14,   // mouse aim: how quickly the turn rate follows (with aimGain = this / 4 the turn is critically damped: fast, no wobble)
  aimPitchResponse: 5,   // mouse aim: how quickly the nose follows the aim up / down
  bankMax: 0.75,         // visual roll into turns (rad)
  rollSpring: 38,        // how the dolphin leans into turns: spring strength...
  rollDamping: 8.6,      // ...and damping (lower = more overshoot / wobble)
  moveAccel: 3.5,        // W / S / no key: how quickly speed changes (mouse & keyboard)
  moveDrag: 2.4,

  // Water surface
  surfaceDepth: 0.0,     // how far below the wave the dolphin rides when swimming at the surface
  breachVy: 4.2,         // vertical speed needed to leave the water
  leapWindow: 7,         // jump works when within this many metres of the surface
  leapTime: 0.6,         // seconds the jump keeps the nose up
  leapPitch: 0.85,       // launch angle of a jump (rad, ~49°)

  // Air
  gravity: 15,
  airSpinRate: 9,        // roll speed (rad/s) when steering in the air
  airTurnRate: 0.6,      // a little yaw control in the air
  entrySpeedKeep: 0.8,   // fraction of speed kept when diving back in

  // World
  floorClearance: 0.6,   // keep this far above the sea floor
  worldRadius: 560,      // soft boundary: the dolphin is turned back past this
};

export const CAMERA = {
  distance: 4.9,         // behind the dolphin
  distanceSpeed: 0.09,   // extra distance per m/s of speed
  height: 1.9,
  pivotResponse: 9,      // how tightly the camera's centre follows the dolphin
  yawResponse: 3.2,      // stick / touch: how quickly the camera settles in behind the dolphin
  pitchResponse: 3,
  aimResponse: 22,       // mouse: the view follows the mouse almost 1:1 (just smooths uneven mouse updates)
  aimPitchFollow: 0.75,  // mouse: how much of the aim's up / down tilt the view shows
  airYResponse: 2.6,     // vertical lag while airborne (makes jumps feel bigger)
  fov: 62,
  fovSpeed: 0.55,        // extra FOV per m/s
};

export const WORLD = {
  islandRadius: 46,
  spawn: { x: 6, y: -4, z: 122, yaw: Math.PI },
};
