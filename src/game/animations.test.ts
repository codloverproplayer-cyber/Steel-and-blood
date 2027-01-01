import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computePickupPromptAlpha,
  evaluateReloadPose,
  evaluateSprintArmPose,
} from './animations.ts';

test('pickup prompt fades in gradually as player approaches the gun', () => {
  assert.equal(computePickupPromptAlpha(12), 0);
  assert.equal(computePickupPromptAlpha(9.5), 0);

  const far = computePickupPromptAlpha(7.5);
  const mid = computePickupPromptAlpha(5.2);
  const close = computePickupPromptAlpha(3.4);

  assert.ok(far > 0 && far < mid, 'expected monotonic rise approaching gun');
  assert.ok(mid > far && mid < close, 'expected smooth mid-range fade');
  assert.ok(close > 0.7 && close <= 1);
  assert.equal(computePickupPromptAlpha(2.8), 1);
  assert.equal(computePickupPromptAlpha(1.1), 1);
});

test('reload pose starts and ends neutral and sequences mag swap + bolt rack', () => {
  const start = evaluateReloadPose(0);
  assert.equal(start.magVisible, true);
  assert.equal(start.magPos.y, 0);
  assert.equal(start.boltPull, 0);
  assert.equal(start.weaponRot.z, 0);

  const pullOut = evaluateReloadPose(0.32);
  assert.ok(pullOut.magPos.y < -0.1, 'depleted mag must drop downward');
  assert.ok(pullOut.weaponRot.z > 0.2, 'rifle should cant to show magwell');

  const swapHidden = evaluateReloadPose(0.44);
  assert.equal(swapHidden.magVisible, false);

  const insertFresh = evaluateReloadPose(0.60);
  assert.equal(insertFresh.magVisible, true);
  assert.ok(insertFresh.magPos.y < 0 && insertFresh.magPos.y > -0.2);

  const boltRack = evaluateReloadPose(0.795);
  assert.ok(boltRack.boltPull > 0.85, 'bolt handle must rack rearward near end of reload');

  const end = evaluateReloadPose(1);
  assert.equal(end.magVisible, true);
  assert.equal(end.magPos.y, 0);
  assert.equal(end.boltPull, 0);
  assert.ok(Math.abs(end.weaponRot.x) < 1e-6);
  assert.ok(Math.abs(end.weaponRot.z) < 1e-6);
});

test('sprint pose blends smoothly to zero when blend=0 and pumps hands when sprinting', () => {
  const idle = evaluateSprintArmPose(2.4, 0);
  assert.equal(idle.weaponPos.x, 0);
  assert.equal(idle.weaponRot.y, 0);
  assert.equal(idle.camRoll, 0);

  const runA = evaluateSprintArmPose(0.5, 1);
  const runB = evaluateSprintArmPose(2.6, 1);
  assert.ok(runA.weaponRot.y > 0.4, 'rifle angles across chest when sprinting');
  assert.notEqual(runA.leftArmSwing.z, runB.leftArmSwing.z, 'hands pump during sprint');
  assert.ok(Math.abs(runA.camRoll) <= 0.02, 'camera roll stays subtle and comfortable');
});
