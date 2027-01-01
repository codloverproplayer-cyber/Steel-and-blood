import assert from 'node:assert/strict';
import test from 'node:test';
import { LAN_MAX_PLAYERS_PER_ROOM } from '../shared/lanProtocol.ts';
import { LanRoomManager } from './lanRoom.ts';

test('LanRoomManager validates room codes and supports idempotent joins', () => {
  const manager = new LanRoomManager();
  const bad = manager.getOrCreateRoom('bad code!!');
  assert.equal(bad.ok, false);

  const ok = manager.getOrCreateRoom('alpha1');
  assert.equal(ok.ok, true);
  if (!ok.ok) return;

  const first = ok.room.join('<script>Bob</script>', 'player_01');
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.player.name, 'scriptBobscript');

  // Duplicate rejoin with same playerId updates cleanly without duplicating count
  const rejoin = ok.room.join('Ranger Bob', 'player_01');
  assert.equal(rejoin.ok, true);
  if (!rejoin.ok) return;
  assert.equal(rejoin.existed, true);
  assert.equal(ok.room.size(), 1);
});

test('LanRoom clamps movement speed & world perimeter and validates authoritative hits + respawn', () => {
  const manager = new LanRoomManager();
  const res = manager.getOrCreateRoom('BRVO');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  const a = res.room.join('Alpha', 'p_alpha');
  const b = res.room.join('Bravo', 'p_bravo');
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;

  // Attempt teleport far outside map
  res.room.applyInput('p_alpha', {
    seq: 1,
    x: 999,
    y: 0,
    z: 999,
    yaw: 0,
    pitch: 0,
    hasWeapon: true,
  }, Date.now() + 200);
  const snap1 = res.room.getSnapshot().find((p) => p.id === 'p_alpha')!;
  assert.ok(Math.hypot(snap1.x, snap1.z) < 20, 'server must clamp single-tick movement');

  // Authoritative headshot eliminates Bravo and increments Alpha kills
  const shot = res.room.applyShot('p_alpha', 'p_bravo', 'head', Date.now() + 1000);
  assert.equal(shot.accepted, true);
  assert.equal(shot.hit?.eliminated, true);

  const respawned = res.room.tick(3.2);
  assert.equal(respawned.length, 1);
  assert.equal(respawned[0].id, 'p_bravo');
  assert.equal(respawned[0].alive, true);
  assert.equal(respawned[0].hp, 100);
});

test('LanRoom enforces maximum room capacity', () => {
  const manager = new LanRoomManager();
  const res = manager.getOrCreateRoom('FULL');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  for (let i = 0; i < LAN_MAX_PLAYERS_PER_ROOM; i++) {
    const joined = res.room.join(`P${i}`, `player_${i}`);
    assert.equal(joined.ok, true);
  }
  const extra = res.room.join('Overflow', 'player_extra');
  assert.equal(extra.ok, false);
});
