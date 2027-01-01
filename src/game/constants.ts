import type { BoxCollider, WeaponSpec } from './types';

export const WORLD_RADIUS = 58;
export const PLAYER_RADIUS = 0.42;
export const PLAYER_EYE_STAND = 1.66;
export const PLAYER_EYE_CROUCH = 1.08;
export const PLAYER_WALK_SPEED = 5.4;
export const PLAYER_SPRINT_SPEED = 8.4;
export const PLAYER_SPRINT_FIRE_SPEED = 5.9;
export const PLAYER_CROUCH_SPEED = 3.1;
export const PLAYER_JUMP_SPEED = 6.6;
export const PLAYER_GRAVITY = 19.5;
export const PLAYER_ACCEL_GROUND = 16;
export const PLAYER_ACCEL_AIR = 5;
export const PLAYER_PITCH_LIMIT = (85 * Math.PI) / 180;

export const SPAWN_POS = { x: 0, y: 0, z: 12 };
export const SPAWN_YAW = 0; // faces -Z (toward M1 Garand and dummy)

export const WEAPON_SPAWN_POS = { x: 0, y: 0, z: 7.4 };
export const DUMMY_SPAWN_POS = { x: 0, y: 0, z: -6.5 };
export const DUMMY_MAX_HP = 100;
export const DUMMY_RESPAWN_SECONDS = 2.4;

export const WEAPON_CATEGORY_LABELS = {
  semi_auto_rifle: 'Semi-Auto Rifle',
  bolt_action_rifle: 'Bolt-Action Rifle',
  full_auto_rifle: 'Automatic Rifle',
  smg: 'Submachine Gun',
  shotgun: 'Shotgun',
  pistol: 'Pistol',
} as const;

export const M1_GARAND: WeaponSpec = {
  id: 'm1_garand',
  name: 'M1 Garand',
  category: 'semi_auto_rifle',
  fireMode: 'semi',
  caliber: '.30-06 Springfield',
  iconPath: '/assets/icons/m1_garand.png',
  magSize: 8,
  reserveStart: 48,
  reloadSeconds: 2.15,
  fireRateRps: 4.5,
  baseDamage: 52,
  headMultiplier: 2.4,
  limbMultiplier: 0.78,
  falloffStartMeters: 35,
  falloffEndMeters: 85,
  minFalloffFactor: 0.72,
  hipSpreadRad: 0.052,
  adsSpreadRad: 0.0014,
  moveSpreadPenalty: 0.044,
  shotSpreadGrowth: 0.019,
  maxSpreadBonus: 0.09,
  recoilPitchRad: 0.036,
  recoilYawRad: 0.011,
  hipFovDeg: 74,
  adsFovDeg: 46,
  pickupRadius: 2.9,
};

/**
 * Central weapon registry so future rifles, SMGs, bolt-actions, shotguns, and pistols
 * can be added cleanly by category and inherit their trigger behavior automatically.
 */
export const WEAPONS: Record<string, WeaponSpec> = {
  [M1_GARAND.id]: M1_GARAND,
};

export const DEFAULT_WEAPON_ID = M1_GARAND.id;

// Minimal tactical range cover keeping spawn -> M1 Garand -> dummy sightline 100% open.
export const COVER_COLLIDERS: BoxCollider[] = [
  { id: 'cover_left_low', minX: -12.5, maxX: -7.5, minZ: -2.4, maxZ: -1.4, height: 1.15 },
  { id: 'cover_right_low', minX: 7.5, maxX: 12.5, minZ: -11.4, maxZ: -10.4, height: 1.15 },
  { id: 'cover_flank_left', minX: -17.5, maxX: -16.5, minZ: -14.5, maxZ: -8.5, height: 2.2 },
  { id: 'backstop_berm', minX: -24, maxX: 24, minZ: -38, maxZ: -34, height: 4.5 },
];

export const MAX_RAIN_DROPS = 220;
export const MAX_RAIN_SPLASHES = 20;

export interface QualityRenderProfile {
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  useEnvironment: boolean;
  rainCount: number;
  splashCount: number;
}

export function getQualityRenderProfile(
  preset: 'low' | 'balanced' | 'high',
  isSoftwareGl: boolean
): QualityRenderProfile {
  if (isSoftwareGl) {
    return {
      maxPixelRatio: 1,
      shadowsEnabled: false,
      shadowMapSize: 0,
      useEnvironment: false,
      rainCount: 95,
      splashCount: 0,
    };
  }
  if (preset === 'low') {
    return {
      maxPixelRatio: 0.92,
      shadowsEnabled: false,
      shadowMapSize: 0,
      useEnvironment: false,
      rainCount: 95,
      splashCount: 0,
    };
  }
  if (preset === 'balanced') {
    return {
      maxPixelRatio: 1.15,
      shadowsEnabled: true,
      shadowMapSize: 512,
      useEnvironment: true,
      rainCount: 155,
      splashCount: 12,
    };
  }
  return {
    maxPixelRatio: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    useEnvironment: true,
    rainCount: 220,
    splashCount: 20,
  };
}

