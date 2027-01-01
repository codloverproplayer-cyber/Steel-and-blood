export type GamePhase = 'title' | 'playing' | 'paused';

export type QualityPreset = 'low' | 'balanced' | 'high';

export type ControlMode = 'auto' | 'desktop' | 'touch';

export type HitZone = 'head' | 'torso' | 'limb';

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export type WeaponCategory =
  | 'semi_auto_rifle'
  | 'bolt_action_rifle'
  | 'full_auto_rifle'
  | 'smg'
  | 'shotgun'
  | 'pistol';

export type FireMode = 'semi' | 'burst' | 'auto';

export interface WeaponSpec {
  id: string;
  name: string;
  category: WeaponCategory;
  fireMode: FireMode;
  caliber: string;
  iconPath: string;
  magSize: number;
  reserveStart: number;
  reloadSeconds: number;
  fireRateRps: number;
  baseDamage: number;
  headMultiplier: number;
  limbMultiplier: number;
  falloffStartMeters: number;
  falloffEndMeters: number;
  minFalloffFactor: number;
  hipSpreadRad: number;
  adsSpreadRad: number;
  moveSpreadPenalty: number;
  shotSpreadGrowth: number;
  maxSpreadBonus: number;
  recoilPitchRad: number;
  recoilYawRad: number;
  hipFovDeg: number;
  adsFovDeg: number;
  pickupRadius: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerSimState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  eyeHeight: number;
  hasWeapon: boolean;
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadRemaining: number;
  ads: boolean;
  adsBlend: number;
  spreadBonus: number;
  recoilPitch: number;
  recoilYaw: number;
  nextShotTime: number;
  hp: number;
  maxHp: number;
}

export interface DummySimState {
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  toppleAngle: number;
  hitFlashTimer: number;
  staggerTimer: number;
  kos: number;
  shotsHit: number;
  headshots: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  hasWeapon: boolean;
  weaponName: string;
  weaponCategory: WeaponCategory;
  fireMode: FireMode;
  weaponIconPath: string;
  caliber: string;
  ammo: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  canPickup: boolean;
  pickupDistance: number;
  pickupLabel: string;
  ads: boolean;
  crouching: boolean;
  sprinting: boolean;
  hp: number;
  maxHp: number;
  dummyHp: number;
  dummyMaxHp: number;
  dummyAlive: boolean;
  dummyRespawnSec: number;
  dummyDistance: number;
  kos: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  lastHitZone: HitZone | null;
  lastDamage: number;
  pointerLocked: boolean;
  muted: boolean;
  fps: number;
  quality: QualityPreset;
  sensitivity: number;
  controlMode: ControlMode;
  isTouchActive: boolean;
  spreadPx: number;
  hitMarkerId: number;
  hitMarkerCrit: boolean;
}

export interface PickupPromptProjection {
  visible: boolean;
  /** Viewport screen coordinates in pixels */
  x: number;
  y: number;
  /** Smoothly interpolated fade-in opacity 0..1 */
  opacity: number;
  canPickup: boolean;
  distance: number;
  label: string;
}

