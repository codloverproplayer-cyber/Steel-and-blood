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

test('reload pose starts and ends neutral and sequences top-loaded Garand en-bloc clip + bolt slam', () => {
  const start = evaluateReloadPose(0);
  assert.equal(start.magVisible, false);
  assert.equal(start.boltPull, 1);
  assert.equal(start.weaponRot.z, 0);

  const hoverAbovePort = evaluateReloadPose(0.38);
  assert.equal(hoverAbovePort.magVisible, true);
  assert.ok(hoverAbovePort.magPos.y > 0.07, 'loaded en-bloc clip must hover above top loading port');
  assert.ok(hoverAbovePort.weaponRot.z > 0.2, 'rifle should cant to expose top loading port');
  assert.equal(hoverAbovePort.boltPull, 1, 'bolt stays locked rearward while loading clip');

  const latched = evaluateReloadPose(0.60);
  assert.equal(latched.magVisible, true);
  assert.equal(latched.magPos.y, 0, 'en-bloc clip must seat flush down into receiver');

  const boltSlam = evaluateReloadPose(0.95);
  assert.equal(boltSlam.boltPull, 0, 'op-rod and bolt slam forward after clip latches');
  assert.equal(boltSlam.magVisible, false, 'clip is enclosed once bolt closes');

  const end = evaluateReloadPose(1);
  assert.equal(end.magVisible, false);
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
