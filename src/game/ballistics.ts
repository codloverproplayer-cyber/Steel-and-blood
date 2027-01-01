import type { HitZone, Vec2, WeaponSpec } from './types';

export function computeDamageAtDistance(
  spec: WeaponSpec,
  distanceMeters: number,
  zone: HitZone
): number {
  const dist = Math.max(0, distanceMeters);
  let falloff = 1;
  if (dist > spec.falloffStartMeters) {
    const span = Math.max(0.001, spec.falloffEndMeters - spec.falloffStartMeters);
    const t = Math.min(1, (dist - spec.falloffStartMeters) / span);
    falloff = 1 - t * (1 - spec.minFalloffFactor);
  }
  const zoneMult =
    zone === 'head'
      ? spec.headMultiplier
      : zone === 'limb'
        ? spec.limbMultiplier
        : 1;
  return Math.round(spec.baseDamage * falloff * zoneMult);
}

export function computeTtk(
  targetHp: number,
  damagePerShot: number,
  fireRateRps: number
): { shots: number; seconds: number } {
  const dmg = Math.max(1, damagePerShot);
  const rate = Math.max(0.01, fireRateRps);
  const shots = Math.ceil(targetHp / dmg);
  return {
    shots,
    seconds: Number(((shots - 1) / rate).toFixed(4)),
  };
}

export function computeAdsSensitivityScale(hipFovDeg: number, adsFovDeg: number): number {
  const hipRad = (Math.max(10, Math.min(140, hipFovDeg)) * Math.PI) / 180;
  const adsRad = (Math.max(5, Math.min(140, adsFovDeg)) * Math.PI) / 180;
  return Math.tan(adsRad / 2) / Math.tan(hipRad / 2);
}

export function computeSpreadRad(
  spec: WeaponSpec,
  adsBlend: number,
  speedRatio: number,
  spreadBonus: number
): number {
  const clampedAds = Math.max(0, Math.min(1, adsBlend));
  const base = spec.hipSpreadRad + (spec.adsSpreadRad - spec.hipSpreadRad) * clampedAds;
  const moveAdd = spec.moveSpreadPenalty * Math.max(0, Math.min(1, speedRatio)) * (1 - clampedAds * 0.72);
  const bonusAdd = Math.max(0, spreadBonus) * (1 - clampedAds * 0.48);
  return base + moveAdd + bonusAdd;
}

export function sampleDiscSpread(
  spreadRad: number,
  r1: number,
  r2: number
): { yawOffset: number; pitchOffset: number } {
  const radius = spreadRad * Math.sqrt(Math.max(0, Math.min(1, r1)));
  const angle = Math.max(0, Math.min(1, r2)) * Math.PI * 2;
  return {
    yawOffset: Math.cos(angle) * radius,
    pitchOffset: Math.sin(angle) * radius,
  };
}

export function applyRadialDeadzone(stick: Vec2, deadzone = 0.16, curve = 1.1): Vec2 {
  const mag = Math.hypot(stick.x, stick.y);
  if (mag <= deadzone || deadzone >= 1) {
    return { x: 0, y: 0 };
  }
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  const curved = Math.pow(scaled, Math.max(0.2, curve));
  return {
    x: (stick.x / mag) * curved,
    y: (stick.y / mag) * curved,
  };
}

export interface FireClockResult {
  shotsFired: number;
  nextShotTime: number;
  ammo: number;
}

/**
 * Scheduled fire-rate clock (fps-shooter Pattern 1) so low frame rates (30 FPS)
 * fire the exact same RPM as 144 FPS without dropping fractional remainders.
 */
export function advanceFireClock(
  now: number,
  triggerHeld: boolean,
  ammo: number,
  nextShotTime: number,
  fireRateRps: number
): FireClockResult {
  const interval = 1 / Math.max(0.01, fireRateRps);
  if (!triggerHeld || ammo <= 0) {
    return { shotsFired: 0, nextShotTime, ammo };
  }
  let scheduled = nextShotTime < now - interval ? now : nextShotTime;
  let remaining = ammo;
  let shotsFired = 0;
  while (scheduled <= now && remaining > 0) {
    shotsFired += 1;
    remaining -= 1;
    scheduled += interval;
  }
  return { shotsFired, nextShotTime: scheduled, ammo: remaining };
}

export interface TriggerFireResult extends FireClockResult {
  triggerConsumed: boolean;
}

/**
 * Unified trigger step supporting semi-auto (one bullet per fresh press, holding does NOT
 * keep firing) and full-auto (continuous scheduled RPM while held).
 */
export function stepTriggerFire(
  now: number,
  fireMode: 'semi' | 'burst' | 'auto',
  triggerHeld: boolean,
  triggerConsumed: boolean,
  ammo: number,
  nextShotTime: number,
  fireRateRps: number
): TriggerFireResult {
  if (!triggerHeld) {
    return { shotsFired: 0, nextShotTime, ammo, triggerConsumed: false };
  }
  if (ammo <= 0) {
    return { shotsFired: 0, nextShotTime, ammo, triggerConsumed };
  }
  const interval = 1 / Math.max(0.01, fireRateRps);

  if (fireMode === 'auto') {
    const res = advanceFireClock(now, true, ammo, nextShotTime, fireRateRps);
    return { ...res, triggerConsumed: false };
  }

  // Semi-auto (and burst fallback): strictly one round per fresh trigger pull
  if (triggerConsumed || now < nextShotTime) {
    return { shotsFired: 0, nextShotTime, ammo, triggerConsumed };
  }
  return {
    shotsFired: 1,
    nextShotTime: now + interval,
    ammo: ammo - 1,
    triggerConsumed: true,
  };
}
