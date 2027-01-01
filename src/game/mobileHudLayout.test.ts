import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HUD_CONTROL_IDS,
  HUD_COOKIE_NAME,
  clampHudControlOpacity,
  clampHudControlPos,
  clampHudControlScale,
  detectHudOrientation,
  getCookieByName,
  getDefaultHudLayout,
  parseHudCookieValue,
  sanitizeHudLayout,
  serializeHudCookieValue,
} from './mobileHudLayout.ts';

test('default layouts provide valid bounded placements for all movable controls', () => {
  for (const orientation of ['landscape', 'portrait'] as const) {
    const layout = getDefaultHudLayout(orientation);
    for (const id of HUD_CONTROL_IDS) {
      const item = layout[id];
      assert.ok(item.xPct >= 0.05 && item.xPct <= 0.95, `${orientation}.${id}.xPct out of bounds`);
      assert.ok(item.yPct >= 0.11 && item.yPct <= 0.92, `${orientation}.${id}.yPct out of bounds`);
      assert.ok(item.scale >= 0.7 && item.scale <= 1.45, `${orientation}.${id}.scale out of bounds`);
      assert.ok(item.opacity >= 0.35 && item.opacity <= 1.0, `${orientation}.${id}.opacity out of bounds`);
    }
  }
});

test('clamping keeps controls safely on screen and recovers from NaN', () => {
  assert.deepEqual(clampHudControlPos(-1, 2), { xPct: 0.05, yPct: 0.92 });
  assert.deepEqual(clampHudControlPos(NaN, Infinity), { xPct: 0.5, yPct: 0.5 });
  assert.equal(clampHudControlScale(0.1), 0.7);
  assert.equal(clampHudControlScale(9), 1.45);
  assert.equal(clampHudControlOpacity(0.05), 0.35);
  assert.equal(clampHudControlOpacity(3), 1.0);
});

test('sanitizeHudLayout repairs partial or corrupted JSON gracefully', () => {
  const repaired = sanitizeHudLayout(
    {
      fire: { xPct: 0.33, yPct: 0.44, scale: 1.2, opacity: 0.8 },
      joystick: { xPct: -5, yPct: 'bad' as unknown as number },
    },
    'landscape'
  );
  assert.equal(repaired.fire.xPct, 0.33);
  assert.equal(repaired.fire.scale, 1.2);
  assert.equal(repaired.joystick.xPct, 0.05);
  assert.equal(repaired.jump.xPct, getDefaultHudLayout('landscape').jump.xPct);
  assert.equal(detectHudOrientation(844, 390), 'landscape');
  assert.equal(detectHudOrientation(390, 844), 'portrait');
});

test('HUD cookie serializer round-trips cleanly and stays well under browser cookie size limit', () => {
  const landscape = getDefaultHudLayout('landscape');
  landscape.fire = { xPct: 0.77, yPct: 0.66, scale: 1.25, opacity: 0.85 };
  landscape.weapon = { xPct: 0.52, yPct: 0.18, scale: 1.15, opacity: 0.88 };
  const portrait = getDefaultHudLayout('portrait');
  portrait.jump = { xPct: 0.82, yPct: 0.52, scale: 1.1, opacity: 0.9 };

  const encoded = serializeHudCookieValue({ landscape, portrait });
  assert.ok(encoded.length < 1024, `cookie payload too large: ${encoded.length} bytes`);

  const header = `other=abc; ${HUD_COOKIE_NAME}=${encoded}; theme=dark`;
  const extracted = getCookieByName(header, HUD_COOKIE_NAME);
  assert.equal(extracted, encoded);

  const decoded = parseHudCookieValue(extracted!);
  assert.deepEqual(decoded.landscape?.fire, { xPct: 0.77, yPct: 0.66, scale: 1.25, opacity: 0.85 });
  assert.deepEqual(decoded.landscape?.weapon, { xPct: 0.52, yPct: 0.18, scale: 1.15, opacity: 0.88 });
  assert.deepEqual(decoded.portrait?.jump, { xPct: 0.82, yPct: 0.52, scale: 1.1, opacity: 0.9 });
  assert.deepEqual(parseHudCookieValue('%not-json%'), {});
});
