import {
  DUMMY_MAX_HP,
  DUMMY_RESPAWN_SECONDS,
  DUMMY_SPAWN_POS,
  PLAYER_RADIUS,
  WORLD_RADIUS,
} from './constants';
import type { BoxCollider, DummySimState } from './types';

export function resolveHorizontalCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: readonly BoxCollider[],
  worldRadius = WORLD_RADIUS
): { x: number; z: number } {
  let px = x;
  let pz = z;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const closestX = Math.max(b.minX, Math.min(px, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(pz, b.maxZ));
    const dx = px - closestX;
    const dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      } else {
        // Inside collider: push out along shallowest axis.
        const toLeft = px - b.minX;
        const toRight = b.maxX - px;
        const toFront = pz - b.minZ;
        const toBack = b.maxZ - pz;
        const minPen = Math.min(toLeft, toRight, toFront, toBack);
        if (minPen === toLeft) px = b.minX - radius;
        else if (minPen === toRight) px = b.maxX + radius;
        else if (minPen === toFront) pz = b.minZ - radius;
        else pz = b.maxZ + radius;
      }
    }
  }

  // Clamp cleanly inside outdoor valley perimeter so player never leaves the plain.
  const limit = Math.max(1, worldRadius - radius);
  const rSq = px * px + pz * pz;
  if (rSq > limit * limit) {
    const r = Math.sqrt(rSq);
    px = (px / r) * limit;
    pz = (pz / r) * limit;
  }

  return { x: px, z: pz };
}

export function isWithinPickupRange(
  playerX: number,
  playerZ: number,
  weaponX: number,
  weaponZ: number,
  radius: number
): { canPickup: boolean; distance: number } {
  const distance = Math.hypot(playerX - weaponX, playerZ - weaponZ);
  return {
    canPickup: distance <= radius,
    distance,
  };
}

export function resolveReload(
  ammo: number,
  reserve: number,
  magSize: number
): { ammo: number; reserve: number } {
  const needed = Math.max(0, magSize - ammo);
  const taken = Math.min(needed, Math.max(0, reserve));
  return {
    ammo: ammo + taken,
    reserve: reserve - taken,
  };
}

export function createInitialDummy(): DummySimState {
  return {
    x: DUMMY_SPAWN_POS.x,
    y: DUMMY_SPAWN_POS.y,
    z: DUMMY_SPAWN_POS.z,
    hp: DUMMY_MAX_HP,
    maxHp: DUMMY_MAX_HP,
    alive: true,
    respawnTimer: 0,
    toppleAngle: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    kos: 0,
    shotsHit: 0,
    headshots: 0,
  };
}

export function applyDummyDamage(
  dummy: DummySimState,
  damage: number,
  isHeadshot: boolean
): { knockedOut: boolean } {
  if (!dummy.alive) return { knockedOut: false };
  const dmg = Math.max(0, damage);
  dummy.hp = Math.max(0, dummy.hp - dmg);
  dummy.hitFlashTimer = 0.095;
  dummy.staggerTimer = isHeadshot ? 0.24 : 0.14;
  dummy.shotsHit += 1;
  if (isHeadshot) dummy.headshots += 1;

  if (dummy.hp <= 0) {
    dummy.alive = false;
    dummy.respawnTimer = DUMMY_RESPAWN_SECONDS;
    dummy.kos += 1;
    return { knockedOut: true };
  }
  return { knockedOut: false };
}

export function stepDummyState(dummy: DummySimState, dt: number): { respawned: boolean } {
  let respawned = false;
  if (dummy.hitFlashTimer > 0) dummy.hitFlashTimer = Math.max(0, dummy.hitFlashTimer - dt);
  if (dummy.staggerTimer > 0) dummy.staggerTimer = Math.max(0, dummy.staggerTimer - dt);

  if (!dummy.alive) {
    const targetTopple = Math.PI * 0.48;
    const rate = 1 - Math.exp(-10 * dt);
    dummy.toppleAngle += (targetTopple - dummy.toppleAngle) * rate;
    dummy.respawnTimer = Math.max(0, dummy.respawnTimer - dt);
    if (dummy.respawnTimer <= 0) {
      dummy.alive = true;
      dummy.hp = dummy.maxHp;
      dummy.toppleAngle = 0;
      dummy.hitFlashTimer = 0;
      dummy.staggerTimer = 0;
      respawned = true;
    }
  } else if (dummy.toppleAngle > 0.001) {
    dummy.toppleAngle *= Math.exp(-12 * dt);
  }

  return { respawned };
}

export function isSpawnOpen(
  spawnX: number,
  spawnZ: number,
  colliders: readonly BoxCollider[]
): boolean {
  const resolved = resolveHorizontalCollisions(spawnX, spawnZ, PLAYER_RADIUS, colliders);
  return Math.hypot(resolved.x - spawnX, resolved.z - spawnZ) < 0.01;
}
