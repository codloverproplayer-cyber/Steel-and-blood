import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceFireClock,
  applyRadialDeadzone,
  computeAdsSensitivityScale,
  computeDamageAtDistance,
  computeSpreadRad,
  computeTtk,
  sampleDiscSpread,
  stepTriggerFire,
} from './ballistics';
import { DUMMY_MAX_HP, M1_GARAND, WEAPONS } from './constants';

test('M1 Garand damage and TTK table sit in the intended crisp .30-06 band', () => {
  const closeTorso = computeDamageAtDistance(M1_GARAND, 12, 'torso');
  const closeHead = computeDamageAtDistance(M1_GARAND, 12, 'head');
  const closeLimb = computeDamageAtDistance(M1_GARAND, 12, 'limb');
  const farTorso = computeDamageAtDistance(M1_GARAND, 85, 'torso');

  assert.equal(closeTorso, 52);
  assert.ok(closeHead >= DUMMY_MAX_HP, 'headshot within 35m should one-shot dummy');
  assert.equal(closeLimb, Math.round(52 * 0.78));
  assert.equal(farTorso, Math.round(52 * 0.72));

  const torsoTtk = computeTtk(DUMMY_MAX_HP, closeTorso, M1_GARAND.fireRateRps);
  assert.equal(torsoTtk.shots, 2);
  assert.ok(torsoTtk.seconds > 0.15 && torsoTtk.seconds < 0.35);

  const headTtk = computeTtk(DUMMY_MAX_HP, closeHead, M1_GARAND.fireRateRps);
  assert.equal(headTtk.shots, 1);
  assert.equal(headTtk.seconds, 0);
});

test('scheduled fire clock matches fire_rate * 10s across 30, 60, and 144 FPS', () => {
  const expected = Math.round(M1_GARAND.fireRateRps * 10);
  for (const fps of [30, 60, 144]) {
    let now = 0;
    let nextShotTime = 0;
    let ammo = 500;
    let totalShots = 0;
    const dt = 1 / fps;
    while (now < 10) {
      const res = advanceFireClock(now, true, ammo, nextShotTime, M1_GARAND.fireRateRps);
      totalShots += res.shotsFired;
      ammo = res.ammo;
      nextShotTime = res.nextShotTime;
      now += dt;
    }
    assert.ok(
      Math.abs(totalShots - expected) <= 1,
      `At ${fps} FPS fired ${totalShots}, expected ~${expected}`
    );
  }
});

test('ADS sensitivity scales proportionally with tan(fov/2)', () => {
  const ratio = computeAdsSensitivityScale(M1_GARAND.hipFovDeg, M1_GARAND.adsFovDeg);
  const expected =
    Math.tan(((M1_GARAND.adsFovDeg * Math.PI) / 180) / 2) /
    Math.tan(((M1_GARAND.hipFovDeg * Math.PI) / 180) / 2);
  assert.ok(Math.abs(ratio - expected) < 1e-6);
  assert.ok(ratio > 0.45 && ratio < 0.75);
});

test('disc spread is strictly bounded and ADS tightens dispersion', () => {
  const hip = computeSpreadRad(M1_GARAND, 0, 0, 0);
  const ads = computeSpreadRad(M1_GARAND, 1, 0, 0);
  assert.ok(ads < hip * 0.25);

  const moving = computeSpreadRad(M1_GARAND, 0, 1, 0.01);
  assert.ok(moving > hip);

  const offset = sampleDiscSpread(0.02, 1, 0.25);
  assert.ok(Math.hypot(offset.yawOffset, offset.pitchOffset) <= 0.020001);
});

test('radial deadzone returns zero inside deadzone, smooth on edge, and capped on diagonal', () => {
  assert.deepEqual(applyRadialDeadzone({ x: 0.05, y: 0.05 }, 0.16, 1.0), { x: 0, y: 0 });
  const diag = applyRadialDeadzone({ x: 1, y: 1 }, 0.16, 1.0);
  assert.ok(Math.hypot(diag.x, diag.y) <= 1.0001);
  const edge = applyRadialDeadzone({ x: 0.17, y: 0 }, 0.16, 1.0);
  assert.ok(edge.x > 0 && edge.x < 0.05);
});

test('semi-auto rifles fire strictly one round per trigger press and ignore holding', () => {
  assert.equal(M1_GARAND.category, 'semi_auto_rifle');
  assert.equal(M1_GARAND.fireMode, 'semi');
  assert.equal(WEAPONS[M1_GARAND.id], M1_GARAND);

  // First frame trigger pressed -> fires 1 shot and latches triggerConsumed
  const first = stepTriggerFire(1.0, M1_GARAND.fireMode, true, false, 8, 0, M1_GARAND.fireRateRps);
  assert.equal(first.shotsFired, 1);
  assert.equal(first.ammo, 7);
  assert.equal(first.triggerConsumed, true);

  // Still holding 2 seconds later -> fires 0 shots!
  const held = stepTriggerFire(3.0, M1_GARAND.fireMode, true, first.triggerConsumed, first.ammo, first.nextShotTime, M1_GARAND.fireRateRps);
  assert.equal(held.shotsFired, 0);
  assert.equal(held.ammo, 7);
  assert.equal(held.triggerConsumed, true);

  // Release resets latch
  const released = stepTriggerFire(3.1, M1_GARAND.fireMode, false, held.triggerConsumed, held.ammo, held.nextShotTime, M1_GARAND.fireRateRps);
  assert.equal(released.shotsFired, 0);
  assert.equal(released.triggerConsumed, false);

  // Second fresh press -> fires exactly 1 more shot
  const second = stepTriggerFire(3.2, M1_GARAND.fireMode, true, released.triggerConsumed, released.ammo, released.nextShotTime, M1_GARAND.fireRateRps);
  assert.equal(second.shotsFired, 1);
  assert.equal(second.ammo, 6);

  // Auto mode keeps firing continuously while held
  const auto1 = stepTriggerFire(1.0, 'auto', true, false, 30, 0, 10);
  const auto2 = stepTriggerFire(1.11, 'auto', true, auto1.triggerConsumed, auto1.ammo, auto1.nextShotTime, 10);
  assert.equal(auto1.shotsFired, 1);
  assert.equal(auto2.shotsFired, 1);
  assert.equal(auto2.triggerConsumed, false);
});
