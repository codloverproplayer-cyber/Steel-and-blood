import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COVER_COLLIDERS,
  DUMMY_RESPAWN_SECONDS,
  M1_CARBINE,
  PLAYER_RADIUS,
  SPAWN_POS,
  WEAPON_SPAWN_POS,
  WORLD_RADIUS,
} from './constants';
import {
  applyDummyDamage,
  createInitialDummy,
  isSpawnOpen,
  isWithinPickupRange,
  resolveHorizontalCollisions,
  resolveReload,
  stepDummyState,
} from './physics';

test('spawn position is completely open and unobstructed', () => {
  assert.equal(isSpawnOpen(SPAWN_POS.x, SPAWN_POS.z, COVER_COLLIDERS), true);
});

test('player collides cleanly with cover box and outer world perimeter', () => {
  const box = COVER_COLLIDERS[0];
  const pushed = resolveHorizontalCollisions(
    (box.minX + box.maxX) / 2,
    box.maxZ + 0.1,
    PLAYER_RADIUS,
    COVER_COLLIDERS
  );
  assert.ok(pushed.z >= box.maxZ + PLAYER_RADIUS - 0.001);

  const clamped = resolveHorizontalCollisions(WORLD_RADIUS + 20, 0, PLAYER_RADIUS, COVER_COLLIDERS);
  assert.ok(Math.hypot(clamped.x, clamped.z) <= WORLD_RADIUS - PLAYER_RADIUS + 0.001);
});

test('weapon pickup range check distinguishes near vs far', () => {
  const near = isWithinPickupRange(
    WEAPON_SPAWN_POS.x + 1.0,
    WEAPON_SPAWN_POS.z + 0.5,
    WEAPON_SPAWN_POS.x,
    WEAPON_SPAWN_POS.z,
    M1_CARBINE.pickupRadius
  );
  assert.equal(near.canPickup, true);

  const far = isWithinPickupRange(
    SPAWN_POS.x,
    SPAWN_POS.z,
    WEAPON_SPAWN_POS.x,
    WEAPON_SPAWN_POS.z,
    M1_CARBINE.pickupRadius
  );
  assert.equal(far.canPickup, false);
});

test('reload tops up magazine correctly from reserve without overdrawing', () => {
  assert.deepEqual(resolveReload(5, 60, 15), { ammo: 15, reserve: 50 });
  assert.deepEqual(resolveReload(10, 3, 15), { ammo: 13, reserve: 0 });
  assert.deepEqual(resolveReload(15, 30, 15), { ammo: 15, reserve: 30 });
});

test('dummy takes damage, topples on KO, and respawns cleanly after delay', () => {
  const d = createInitialDummy();
  assert.equal(d.alive, true);
  assert.equal(d.kos, 0);

  const hit1 = applyDummyDamage(d, 36, false);
  assert.equal(hit1.knockedOut, false);
  assert.equal(d.hp, 64);

  const hit2 = applyDummyDamage(d, 100, true);
  assert.equal(hit2.knockedOut, true);
  assert.equal(d.alive, false);
  assert.equal(d.kos, 1);
  assert.equal(d.headshots, 1);

  stepDummyState(d, 0.5);
  assert.equal(d.alive, false);
  assert.ok(d.toppleAngle > 0.5);

  const res = stepDummyState(d, DUMMY_RESPAWN_SECONDS);
  assert.equal(res.respawned, true);
  assert.equal(d.alive, true);
  assert.equal(d.hp, d.maxHp);
  assert.equal(d.toppleAngle, 0);
});
