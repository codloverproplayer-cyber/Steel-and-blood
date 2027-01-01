import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COVER_COLLIDERS,
  DUMMY_RESPAWN_SECONDS,
  getQualityRenderProfile,
  M1_GARAND,
  MAX_RAIN_DROPS,
  MAX_RAIN_SPLASHES,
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
    M1_GARAND.pickupRadius
  );
  assert.equal(near.canPickup, true);

  const far = isWithinPickupRange(
    SPAWN_POS.x,
    SPAWN_POS.z,
    WEAPON_SPAWN_POS.x,
    WEAPON_SPAWN_POS.z,
    M1_GARAND.pickupRadius
  );
  assert.equal(far.canPickup, false);
});

test('reload tops up clip correctly from reserve without overdrawing', () => {
  assert.deepEqual(resolveReload(0, 48, 8), { ammo: 8, reserve: 40 });
  assert.deepEqual(resolveReload(5, 2, 8), { ammo: 7, reserve: 0 });
  assert.deepEqual(resolveReload(8, 32, 8), { ammo: 8, reserve: 32 });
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

test('quality profiles keep low mode shadowless & light-rain budgeted within pool limits', () => {
  const low = getQualityRenderProfile('low', false);
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.useEnvironment, false);
  assert.equal(low.splashCount, 0);
  assert.ok(low.maxPixelRatio <= 0.92);
  assert.ok(low.rainCount > 0 && low.rainCount <= MAX_RAIN_DROPS);

  const balanced = getQualityRenderProfile('balanced', false);
  assert.equal(balanced.shadowsEnabled, true);
  assert.equal(balanced.shadowMapSize, 512);
  assert.ok(balanced.rainCount > low.rainCount && balanced.rainCount <= MAX_RAIN_DROPS);

  const high = getQualityRenderProfile('high', false);
  assert.equal(high.shadowsEnabled, true);
  assert.equal(high.shadowMapSize, 1024);
  assert.equal(high.rainCount, MAX_RAIN_DROPS);
  assert.equal(high.splashCount, MAX_RAIN_SPLASHES);
});
