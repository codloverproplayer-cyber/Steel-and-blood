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
} from './ballistics';
import { DUMMY_MAX_HP, M1_CARBINE } from './constants';

test('M1 Carbine damage and TTK table sit in the intended crisp mid-fast band', () => {
  const closeTorso = computeDamageAtDistance(M1_CARBINE, 12, 'torso');
  const closeHead = computeDamageAtDistance(M1_CARBINE, 12, 'head');
  const closeLimb = computeDamageAtDistance(M1_CARBINE, 12, 'limb');
  const farTorso = computeDamageAtDistance(M1_CARBINE, 65, 'torso');

  assert.equal(closeTorso, 36);
  assert.ok(closeHead >= DUMMY_MAX_HP, 'headshot within 25m should one-shot dummy');
  assert.equal(closeLimb, 27);
  assert.equal(farTorso, Math.round(36 * 0.65));

  const torsoTtk = computeTtk(DUMMY_MAX_HP, closeTorso, M1_CARBINE.fireRateRps);
  assert.equal(torsoTtk.shots, 3);
  assert.ok(torsoTtk.seconds > 0.25 && torsoTtk.seconds < 0.5);

  const headTtk = computeTtk(DUMMY_MAX_HP, closeHead, M1_CARBINE.fireRateRps);
  assert.equal(headTtk.shots, 1);
  assert.equal(headTtk.seconds, 0);
});

test('scheduled fire clock matches fire_rate * 10s across 30, 60, and 144 FPS', () => {
  const expected = Math.round(M1_CARBINE.fireRateRps * 10);
  for (const fps of [30, 60, 144]) {
    let now = 0;
    let nextShotTime = 0;
    let ammo = 500;
    let totalShots = 0;
    const dt = 1 / fps;
    while (now < 10) {
      const res = advanceFireClock(now, true, ammo, nextShotTime, M1_CARBINE.fireRateRps);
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
  const ratio = computeAdsSensitivityScale(M1_CARBINE.hipFovDeg, M1_CARBINE.adsFovDeg);
  const expected =
    Math.tan(((M1_CARBINE.adsFovDeg * Math.PI) / 180) / 2) /
    Math.tan(((M1_CARBINE.hipFovDeg * Math.PI) / 180) / 2);
  assert.ok(Math.abs(ratio - expected) < 1e-6);
  assert.ok(ratio > 0.45 && ratio < 0.75);
});

test('disc spread is strictly bounded and ADS tightens dispersion', () => {
  const hip = computeSpreadRad(M1_CARBINE, 0, 0, 0);
  const ads = computeSpreadRad(M1_CARBINE, 1, 0, 0);
  assert.ok(ads < hip * 0.25);

  const moving = computeSpreadRad(M1_CARBINE, 0, 1, 0.01);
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
