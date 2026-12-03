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
  bankMax: 0.75,         // visual roll into turns (rad)
  aimTurnRate: 3.4,      // mouse steering: max turn speed towards the aimed direction (rad/s)
  aimPitchResponse: 5,   // mouse steering: how quickly the nose follows the aimed pitch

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
  worldRadius: 330,      // soft boundary: the dolphin is turned back past this
};

export const CAMERA = {
  distance: 4.9,         // behind the dolphin
  distanceSpeed: 0.09,   // extra distance per m/s of speed
  height: 1.9,
  posResponse: 6,
  aimResponse: 11,       // mouse steering: the camera swings round with the mouse much faster
  lookResponse: 9,
  airYResponse: 2.6,     // vertical lag while airborne (makes jumps feel bigger)
  fov: 62,
  fovSpeed: 0.55,        // extra FOV per m/s
};

export const WORLD = {
  islandRadius: 46,
  spawn: { x: 6, y: -4, z: 122, yaw: Math.PI },
};
