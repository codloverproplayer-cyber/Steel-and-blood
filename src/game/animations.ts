export interface Vec3Pose {
  x: number;
  y: number;
  z: number;
}

export interface ReloadPose {
  weaponPos: Vec3Pose;
  weaponRot: Vec3Pose;
  magPos: Vec3Pose;
  magRotX: number;
  magVisible: boolean;
  /** Offset relative to left hand's forend grip rest pose */
  leftHandOffset: Vec3Pose;
  leftHandRot: Vec3Pose;
  /** Offset relative to right hand's wrist grip rest pose */
  rightHandOffset: Vec3Pose;
  /** 0..1 rearward travel of the operating slide / bolt handle */
  boltPull: number;
  /** Brief tactile recoil impulse when fresh magazine locks into place */
  seatBump: number;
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
 * Multi-stage M1 Carbine reload choreography driven by normalized phase [0..1]:
 *   0.00 - 0.16 : Cant rifle inward/up, left hand leaves forend for magazine
 *   0.16 - 0.36 : Pull depleted magazine cleanly down & slightly out
 *   0.36 - 0.50 : Dip mag below frame to grab fresh 15-round magazine
 *   0.50 - 0.68 : Bring fresh magazine up and seat straight into magwell
 *   0.68 - 0.85 : Left hand reaches across to rack operating slide / bolt handle
 *   0.85 - 1.00 : Both hands snap smoothly back onto forend and wrist ready pose
 */
export function evaluateReloadPose(phase: number): ReloadPose {
  const p = clamp01(phase);

  // Rifle cant envelope: rises cleanly in 0..0.16, holds through bolt rack, settles 0.85..1.0
  const cantIn = smoothstep(0, 0.16, p);
  const cantOut = 1 - smoothstep(0.84, 1.0, p);
  const cant = cantIn * cantOut;

  // Extra roll toward camera during mag swap so magwell is clearly visible
  const magView = smoothstep(0.08, 0.24, p) * (1 - smoothstep(0.64, 0.78, p));
  // Slight right tilt when racking the bolt handle on the right side
  const rackTilt = smoothstep(0.68, 0.76, p) * (1 - smoothstep(0.86, 0.96, p));

  // Seat bump right as the fresh magazine snaps into the receiver
  const seatBump =
    p >= 0.65 && p <= 0.73 ? Math.sin(((p - 0.65) / 0.08) * Math.PI) : 0;

  // Magazine motion
  let magY = 0;
  let magZ = 0;
  let magX = 0;
  let magRotX = 0;
  let magVisible = true;

  if (p < 0.16) {
    // Locked inside magwell
    magY = 0;
  } else if (p < 0.38) {
    // Pulling depleted mag downward and slightly forward
    const t = smoothstep(0.16, 0.38, p);
    magY = lerp(0, -0.22, t);
    magZ = lerp(0, -0.025, t);
    magX = lerp(0, -0.04, t);
    magRotX = lerp(0, 0.38, t);
  } else if (p < 0.50) {
    // Briefly below frame swapping mags
    magVisible = false;
    magY = -0.24;
  } else if (p < 0.68) {
    // Fresh mag rises straight up into magwell
    const t = smoothstep(0.50, 0.68, p);
    magY = lerp(-0.22, 0, t);
    magZ = lerp(-0.02, 0, t);
    magX = lerp(-0.035, 0, t);
    magRotX = lerp(0.28, 0, t);
  }

  // Bolt handle / operating slide rack near end of reload
  let boltPull = 0;
  if (p >= 0.74 && p <= 0.82) {
    boltPull = smoothstep(0.74, 0.795, p);
  } else if (p > 0.82 && p <= 0.87) {
    boltPull = 1 - smoothstep(0.82, 0.865, p);
  }

  // Left hand choreography (relative to forend support rest pose)
  let lx = 0;
  let ly = 0;
  let lz = 0;
  let lrx = 0;
  let lry = 0;
  let lrz = 0;

  if (p < 0.16) {
    // Release forend -> grab magazine body
    const t = smoothstep(0, 0.16, p);
    lx = lerp(0, 0.0, t);
    ly = lerp(0, -0.085, t);
    lz = lerp(0, 0.10, t);
    lrx = lerp(0, -0.22, t);
    lrz = lerp(0, 0.18, t);
  } else if (p < 0.38) {
    // Pull mag down and out
    const t = smoothstep(0.16, 0.38, p);
    lx = lerp(0, -0.045, t);
    ly = lerp(-0.085, -0.28, t);
    lz = lerp(0.10, 0.12, t);
    lrx = lerp(-0.22, -0.45, t);
    lrz = lerp(0.18, 0.32, t);
  } else if (p < 0.50) {
    // Low pouch reach
    const t = Math.sin(((p - 0.38) / 0.12) * Math.PI);
    lx = -0.045 - t * 0.02;
    ly = -0.28 - t * 0.06;
    lz = 0.12 + t * 0.04;
    lrx = -0.45;
    lrz = 0.32;
  } else if (p < 0.68) {
    // Insert fresh mag firmly upward
    const t = smoothstep(0.50, 0.68, p);
    lx = lerp(-0.045, 0.0, t);
    ly = lerp(-0.28, -0.082, t);
    lz = lerp(0.12, 0.10, t);
    lrx = lerp(-0.45, -0.18, t);
    lrz = lerp(0.32, 0.14, t);
  } else if (p < 0.74) {
    // Swing over/up toward operating slide bolt handle
    const t = smoothstep(0.68, 0.74, p);
    lx = lerp(0.0, 0.065, t);
    ly = lerp(-0.082, 0.045, t);
    lz = lerp(0.10, 0.16, t);
    lrx = lerp(-0.18, 0.18, t);
    lry = lerp(0, -0.28, t);
    lrz = lerp(0.14, -0.28, t);
  } else if (p < 0.86) {
    // Pull bolt handle rearward and release
    lx = 0.065;
    ly = 0.045;
    lz = 0.16 + boltPull * 0.085;
    lrx = 0.18;
    lry = -0.28;
    lrz = -0.28;
  } else {
    // Return smoothly to forend support grip
    const t = smoothstep(0.86, 1.0, p);
    lx = lerp(0.065, 0, t);
    ly = lerp(0.045, 0, t);
    lz = lerp(0.16, 0, t);
    lrx = lerp(0.18, 0, t);
    lry = lerp(-0.28, 0, t);
    lrz = lerp(-0.28, 0, t);
  }

  return {
    weaponPos: {
      x: -cant * 0.045 + rackTilt * 0.015,
      y: -cant * 0.018 + seatBump * 0.024 - rackTilt * 0.012,
      z: cant * 0.032 + boltPull * 0.018,
    },
    weaponRot: {
      x: cant * 0.18 + magView * 0.14 + seatBump * 0.08 - rackTilt * 0.08,
      y: cant * 0.24 - rackTilt * 0.12,
      z: magView * 0.42 - rackTilt * 0.22,
    },
    magPos: { x: magX, y: magY, z: magZ },
    magRotX,
    magVisible,
    leftHandOffset: { x: lx, y: ly, z: lz },
    leftHandRot: { x: lrx, y: lry, z: lrz },
    rightHandOffset: {
      x: 0,
      y: seatBump * 0.006,
      z: boltPull * 0.008,
    },
    boltPull,
    seatBump,
  };
}

/**
 * Energetic figure-eight tactical carry & arm-swing pose for sprinting.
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
  const swingX = Math.sin(bobDistance * 1.48);
  const swingY = Math.abs(Math.cos(bobDistance * 1.48));
  const counter = Math.sin(bobDistance * 1.48 + Math.PI);

  return {
    weaponPos: {
      x: (-0.075 + swingX * 0.028) * b,
      y: (-0.042 + swingY * 0.026) * b,
      z: (0.02 + Math.cos(bobDistance * 1.48) * 0.018) * b,
    },
    weaponRot: {
      x: (-0.22 + swingY * 0.09) * b,
      y: (0.58 + swingX * 0.09) * b,
      z: (0.28 + swingX * 0.06) * b,
    },
    leftArmSwing: {
      x: swingX * 0.018 * b,
      y: (0.035 + swingY * 0.055) * b,
      z: (0.02 + swingX * 0.075) * b,
    },
    rightArmSwing: {
      x: counter * 0.018 * b,
      y: (0.035 + (1 - swingY) * 0.055) * b,
      z: (0.02 + counter * 0.075) * b,
    },
    camRoll: swingX * 0.013 * b,
  };
}
