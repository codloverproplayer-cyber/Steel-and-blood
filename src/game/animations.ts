export interface Vec3Pose {
  x: number;
  y: number;
  z: number;
}

export interface ReloadPose {
  weaponPos: Vec3Pose;
  weaponRot: Vec3Pose;
  /** Offset relative to clip well rest coordinates inside top of receiver */
  magPos: Vec3Pose;
  magRotX: number;
  magVisible: boolean;
  /** Offset relative to left hand's forend grip rest pose */
  leftHandOffset: Vec3Pose;
  leftHandRot: Vec3Pose;
  /** Offset relative to right hand's wrist grip rest pose */
  rightHandOffset: Vec3Pose;
  /** Extra rotation offset for right hand during en-bloc clip insertion & op-rod slap */
  rightHandRot: Vec3Pose;
  /** 0..1 rearward travel of the operating rod / bolt carrier */
  boltPull: number;
  /** Brief tactile recoil impulse when en-bloc clip locks into receiver latch */
  seatBump: number;
  /** 0..1 extra curl blend for gripping clip/op-rod tightly */
  rightHandGrip: number;
  leftHandGrip: number;
}

export interface SprintArmPose {
  weaponPos: Vec3Pose;
  weaponRot: Vec3Pose;
  leftArmSwing: Vec3Pose;
  rightArmSwing: Vec3Pose;
  camRoll: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Smooth gradual fade-in opacity for diegetic ground weapon pickup label.
 * Returns 0 at or beyond `fadeStart`, rising smoothly to 1 at or within `fadeFull`.
 */
export function computePickupPromptAlpha(
  distance: number,
  fadeStart = 9.5,
  fadeFull = 2.8
): number {
  if (distance >= fadeStart) return 0;
  if (distance <= fadeFull) return 1;
  return smoothstep(fadeStart, fadeFull, distance);
}

/**
 * Authentic WWII M1 Garand top-loaded en-bloc clip reload choreography
 * matching the reference video AND synced to `m1-garand-reload.mp3` (2.15s):
 *
 *   Clip well center  = ( 0.000, +0.033, +0.117)
 *   Right wrist rest  = (+0.034, +0.002, +0.236)
 *   Op-rod handle     = (+0.042, +0.056, +0.052)
 *   Left forend rest  = (-0.014, -0.002, -0.105) — holds rifle steady throughout!
 *
 *   0.00 - 0.16 : Cant rifle gently left/up to expose open top loading port; right hand drops for fresh clip
 *   0.16 - 0.36 : Right hand rises carrying fresh 8-round en-bloc clip above the open top receiver
 *   0.36 - 0.58 : Right thumb presses loaded en-bloc clip straight DOWN into receiver latch (CLACK @ 0.59!)
 *   0.58 - 0.72 : Brief latch lock hold + tactile seatBump as thumb clears receiver
 *   0.72 - 0.87 : Right hand reaches right side of receiver to bump operating rod handle
 *   0.87 - 0.94 : Bolt & op-rod SLAM forward chambering first .30-06 round (CHAK-SLAP @ 0.93!)
 *   0.94 - 1.00 : Right hand returns smoothly to walnut wrist grip; rifle levels out
 */
export function evaluateReloadPose(phase: number): ReloadPose {
  const p = clamp01(phase);

  // Rifle cant envelope: rotates left slightly so top loading port is clearly visible
  const cantIn = smoothstep(0.0, 0.18, p);
  const cantOut = 1 - smoothstep(0.86, 1.0, p);
  const cant = cantIn * cantOut;

  // Brief seat bump when clip latches down into receiver (@ ~0.59)
  const seatBump =
    p >= 0.56 && p <= 0.65 ? Math.sin(((p - 0.56) / 0.09) * Math.PI) : 0;

  // Subtle slap bump when op-rod / bolt slams home (@ ~0.92)
  const slamBump =
    p >= 0.89 && p <= 0.97 ? Math.sin(((p - 0.89) / 0.08) * Math.PI) : 0;

  // Clip motion relative to clipRestLocal inside top receiver port
  let magX = 0;
  let magY = 0.09;
  let magZ = 0;
  let magRotX = 0;
  let magVisible = false;

  if (p >= 0.22 && p < 0.38) {
    const t = smoothstep(0.22, 0.38, p);
    magVisible = true;
    magX = lerp(0.11, 0, t);
    magY = lerp(0.06, 0.095, t);
    magZ = lerp(0.04, 0, t);
    magRotX = lerp(-0.22, 0.06, t);
  } else if (p >= 0.38 && p < 0.59) {
    const t = smoothstep(0.38, 0.59, p);
    magVisible = true;
    magX = 0;
    magY = lerp(0.095, 0.0, t);
    magZ = 0;
    magRotX = lerp(0.06, 0, t);
  } else if (p >= 0.59 && p < 0.72) {
    // Seated cleanly inside receiver while open bolt stays locked back
    magVisible = true;
    magX = 0;
    magY = 0;
    magZ = 0;
    magRotX = 0;
  } else if (p >= 0.72 && p < 0.90) {
    // Still visible through top opening until bolt slams shut over it
    magVisible = true;
    magX = 0;
    magY = 0;
    magZ = 0;
    magRotX = 0;
  }

  // Operating rod & bolt stay locked rearward until the release slap (@ 0.88..0.93)
  let boltPull = 1.0;
  if (p < 0.06) {
    boltPull = 1.0;
  } else if (p < 0.87) {
    boltPull = 1.0;
  } else if (p < 0.93) {
    boltPull = 1 - smoothstep(0.87, 0.93, p);
  } else {
    boltPull = 0;
  }

  // Right hand anchor offsets relative to pistol grip wrist rest (+0.034, +0.002, +0.236)
  // Top clip port above receiver ≈ offset (-0.012, +0.145, -0.105)
  const grabOff = { x: 0.14, y: -0.09, z: -0.02 };
  const abovePort = { x: -0.008, y: 0.152, z: -0.102 };
  const pushInPort = { x: -0.014, y: 0.088, z: -0.106 };
  const opRodSlap = { x: 0.056, y: 0.062, z: -0.155 };

  let rx = 0;
  let ry = 0;
  let rz = 0;
  let rrx = 0;
  let rry = 0;
  let rrz = 0;
  let rightHandGrip = 0;

  if (p < 0.22) {
    // Drop right hand down & out to grab fresh 8-round en-bloc clip
    const t = smoothstep(0, 0.22, p);
    rx = lerp(0, grabOff.x, t);
    ry = lerp(0, grabOff.y, t);
    rz = lerp(0, grabOff.z, t);
    rrx = lerp(0, -0.35, t);
    rry = lerp(0, 0.35, t);
    rrz = lerp(0, 0.28, t);
    rightHandGrip = t * 0.65;
  } else if (p < 0.38) {
    // Lift loaded clip up & around to hover directly over open top port
    const t = smoothstep(0.22, 0.38, p);
    const arc = Math.sin(t * Math.PI);
    rx = lerp(grabOff.x, abovePort.x, t) + arc * 0.055;
    ry = lerp(grabOff.y, abovePort.y, t) + arc * 0.03;
    rz = lerp(grabOff.z, abovePort.z, t);
    rrx = lerp(-0.35, 0.30, t);
    rry = lerp(0.35, 0.20, t);
    rrz = lerp(0.28, 0.80, t);
    rightHandGrip = 0.85;
  } else if (p < 0.59) {
    // Press clip straight down with thumb into the en-bloc latch
    const t = smoothstep(0.38, 0.59, p);
    rx = lerp(abovePort.x, pushInPort.x, t);
    ry = lerp(abovePort.y, pushInPort.y, t);
    rz = lerp(abovePort.z, pushInPort.z, t);
    rrx = lerp(0.30, 0.42, t);
    rry = 0.20;
    rrz = lerp(0.80, 0.90, t);
    rightHandGrip = 0.95;
  } else if (p < 0.72) {
    // Brief hold confirming clip lock, then slight pull clear ("avoid Garand thumb!")
    const t = smoothstep(0.59, 0.72, p);
    rx = pushInPort.x + t * 0.038;
    ry = pushInPort.y + t * 0.034;
    rz = pushInPort.z;
    rrx = lerp(0.52, 0.18, t);
    rry = lerp(0.24, 0.14, t);
    rrz = lerp(0.96, 0.38, t);
    rightHandGrip = lerp(0.9, 0.35, t);
  } else if (p < 0.87) {
    // Reach to right-side operating rod handle
    const t = smoothstep(0.72, 0.87, p);
    rx = lerp(pushInPort.x + 0.038, opRodSlap.x, t);
    ry = lerp(pushInPort.y + 0.034, opRodSlap.y, t);
    rz = lerp(pushInPort.z, opRodSlap.z, t);
    rrx = lerp(0.18, -0.06, t);
    rry = lerp(0.14, 0.18, t);
    rrz = lerp(0.38, -0.08, t);
    rightHandGrip = lerp(0.35, 0.22, t);
  } else if (p < 0.94) {
    // Sharp release push as op-rod & bolt slam forward!
    const t = smoothstep(0.87, 0.94, p);
    rx = opRodSlap.x + Math.sin(t * Math.PI) * 0.014;
    ry = opRodSlap.y;
    rz = lerp(opRodSlap.z, opRodSlap.z + 0.045, t);
    rrx = -0.08;
    rry = 0.14;
    rrz = -0.10;
    rightHandGrip = 0.3;
  } else {
    // Return smoothly back to walnut pistol grip wrist
    const t = smoothstep(0.94, 1.0, p);
    rx = lerp(opRodSlap.x, 0, t);
    ry = lerp(opRodSlap.y, 0, t);
    rz = lerp(opRodSlap.z + 0.045, 0, t);
    rrx = lerp(-0.08, 0, t);
    rry = lerp(0.14, 0, t);
    rrz = lerp(-0.10, 0, t);
    rightHandGrip = lerp(0.3, 0, t);
  }

  return {
    weaponPos: {
      x: -cant * 0.036,
      y: -cant * 0.018 + seatBump * -0.018 + slamBump * 0.012,
      z: cant * 0.032 - slamBump * 0.018,
    },
    weaponRot: {
      x: cant * 0.16 + seatBump * -0.045 + slamBump * 0.035,
      y: cant * 0.18,
      z: cant * 0.28,
    },
    magPos: { x: magX, y: magY, z: magZ },
    magRotX,
    magVisible,
    // Left hand remains firmly anchored on the walnut forend throughout the Garand reload
    leftHandOffset: {
      x: 0,
      y: seatBump * -0.004,
      z: 0,
    },
    leftHandRot: { x: 0, y: 0, z: 0 },
    rightHandOffset: { x: rx, y: ry, z: rz },
    rightHandRot: { x: rrx, y: rry, z: rrz },
    boltPull,
    seatBump,
    rightHandGrip,
    leftHandGrip: cant * 0.18,
  };
}

/**
 * Natural opposite-phase arm pumping & tactical diagonal rifle carry for sprinting.
 */
export function evaluateSprintArmPose(bobDistance: number, blend: number): SprintArmPose {
  const b = clamp01(blend);
  if (b === 0) {
    return {
      weaponPos: { x: 0, y: 0, z: 0 },
      weaponRot: { x: 0, y: 0, z: 0 },
      leftArmSwing: { x: 0, y: 0, z: 0 },
      rightArmSwing: { x: 0, y: 0, z: 0 },
      camRoll: 0,
    };
  }
  const phase = bobDistance * 1.65;
  const stride = Math.sin(phase); // -1..+1 left forward/right back
  const bounce = Math.abs(Math.cos(phase)); // 0..1 double-frequency vertical footstep hop
  const opp = -stride;

  // Each arm swings forward (-Z) while rising slightly (+Y) and tucking inward toward center
  const leftRise = Math.max(0, stride);
  const rightRise = Math.max(0, opp);

  return {
    weaponPos: {
      x: (-0.055 + stride * 0.026) * b,
      y: (-0.038 + bounce * 0.028) * b,
      z: (0.01 + Math.cos(phase) * 0.018) * b,
    },
    weaponRot: {
      x: (-0.18 + bounce * 0.09) * b,
      y: (0.36 + stride * 0.08) * b,
      z: (0.20 + stride * 0.06) * b,
    },
    leftArmSwing: {
      x: leftRise * 0.035 * b,
      y: (0.025 + leftRise * 0.072) * b,
      z: (-stride * 0.095) * b,
    },
    rightArmSwing: {
      x: -rightRise * 0.035 * b,
      y: (0.025 + rightRise * 0.072) * b,
      z: (-opp * 0.095) * b,
    },
    camRoll: stride * 0.014 * b,
  };
}
