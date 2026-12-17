import assert from 'node:assert/strict';
import test from 'node:test';
import { themes, themeIds, readTheme, readPreferences } from '../themes.ts';

test('Recover saved themes and fall back safely for missing or obsolete IDs', () => {
  for (const id of themeIds) assert.equal(readTheme(id), id);
  for (const value of [null, '', 'removed', '__proto__', 'constructor'])
    assert.equal(readTheme(value), 'light');
});

function luminance(hex) {
  const values = hex
    .slice(1)
    .match(/../g)
    .map((part) => {
      const n = parseInt(part, 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}

for (const theme of Object.values(themes)) {
  test(theme.name + ' · text contrast', () => {
    for (const [text, bg] of [
      ['ink', 'surface'],
      ['ink', 'paper'],
      ['ink', 'field'],
      ['muted', 'surface'],
      ['muted', 'paper'],
      ['muted', 'field'],
      ['accent', 'tint'],
      ['accent', 'surface'],
      ['onAccent', 'accent'],
      ['like', 'surface'],
      ['error', 'errorBg'],
    ]) {
      const a = luminance(theme[text]),
        b = luminance(theme[bg]);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= 4.5, text + '/' + bg + ': ' + ratio);
    }
  });
}
test('Preferences migrate from existing theme IDs and preserve explicit choices', () => {
  for (const id of themeIds) {
    assert.deepEqual(readPreferences(id), { id, calm: true, motion: true });
    const custom = { id, calm: false, motion: false };
    assert.deepEqual(readPreferences(JSON.stringify(custom)), custom);
  }
  for (const value of [null, '{', '{}', '{"id":"removed","motion":"false"}'])
    assert.deepEqual(readPreferences(value), { id: 'light', calm: true, motion: true });
});
