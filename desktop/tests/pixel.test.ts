import assert from 'node:assert/strict';
import test from 'node:test';
import { wholePixels } from '../src/shared/pixel.ts';

test('on any screen the squares take a whole number of its pixels', () => {
  for (const ratio of [1, 1.25, 1.5, 1.75, 2, 2.25, 3, 0.8]) {
    for (const size of [1, 2, 3, 4]) {
      const real = wholePixels(size, ratio) * ratio;
      assert.ok(Math.abs(real - Math.round(real)) < 1e-9 && real >= 1, `${size} px at ${ratio * 100}%: ${real}`);
      assert.ok(Math.abs(wholePixels(size, ratio) - size) <= 0.5 / ratio + 1e-9, 'and as close as possible to its size');
    }
  }
});
