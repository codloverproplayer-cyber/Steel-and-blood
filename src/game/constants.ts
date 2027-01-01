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
export const SPAWN_YAW = 0; // faces -Z (toward M1 Carbine and dummy)

export const WEAPON_SPAWN_POS = { x: 0, y: 0, z: 7.4 };
export const DUMMY_SPAWN_POS = { x: 0, y: 0, z: -6.5 };
export const DUMMY_MAX_HP = 100;
export const DUMMY_RESPAWN_SECONDS = 2.4;

export const M1_CARBINE: WeaponSpec = {
  id: 'm1_carbine',
  name: 'M1 Carbine',
  caliber: '.30 Carbine',
  magSize: 15,
  reserveStart: 60,
  reloadSeconds: 1.85,
  fireRateRps: 5.5,
  baseDamage: 36,
  headMultiplier: 2.8,
  limbMultiplier: 0.75,
  falloffStartMeters: 25,
  falloffEndMeters: 65,
  minFalloffFactor: 0.65,
  hipSpreadRad: 0.048,
  adsSpreadRad: 0.0018,
  moveSpreadPenalty: 0.042,
  shotSpreadGrowth: 0.016,
  maxSpreadBonus: 0.085,
  recoilPitchRad: 0.026,
  recoilYawRad: 0.009,
  hipFovDeg: 74,
  adsFovDeg: 48,
  pickupRadius: 2.9,
};

// Minimal tactical range cover keeping spawn -> M1 Carbine -> dummy sightline 100% open.
export const COVER_COLLIDERS: BoxCollider[] = [
  { id: 'cover_left_low', minX: -12.5, maxX: -7.5, minZ: -2.4, maxZ: -1.4, height: 1.15 },
  { id: 'cover_right_low', minX: 7.5, maxX: 12.5, minZ: -11.4, maxZ: -10.4, height: 1.15 },
  { id: 'cover_flank_left', minX: -17.5, maxX: -16.5, minZ: -14.5, maxZ: -8.5, height: 2.2 },
  { id: 'backstop_berm', minX: -24, maxX: 24, minZ: -38, maxZ: -34, height: 4.5 },
];
