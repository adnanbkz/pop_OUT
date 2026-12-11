import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPrompt,
  BUILTIN_PET_IDS,
  manifestFor,
  MAX_FPS,
  safeCustomPetId,
  safeFps,
  spriteStyle,
  validateManifest,
} from '../src/shared/pets.ts';

test('caps pet fps at MAX_FPS = 12 to protect CPU from malformed manifests', () => {
  assert.equal(safeFps(1000), MAX_FPS);
  assert.equal(safeFps(-5), 6);
  assert.equal(safeFps(6), 6);

  const m = validateManifest({
    ...manifestFor('Turbo'),
    fps: 999,
  });
  assert.equal(m.fps, 12);

  const css = spriteStyle({ ...manifestFor('Legacy'), fps: 500 }, 'data:image/png;base64,AA', 'happy', 96);
  // 4 frames / 12 fps = 0.333s
  assert.ok(css.includes('0.333s'), `Expected capped animation duration in: ${css}`);
});

test('prevents custom pet IDs from colliding with built-in pets', () => {
  assert.deepEqual(BUILTIN_PET_IDS, [
    'pip',
    'pop_miso',
    'pop_ollie',
    'pop_boba',
    'pop_kero',
    'pop_bitty',
    'pop_byte',
    'pop_nori',
    'pop_kuma',
    'pop_axo',
  ]);
  assert.equal(safeCustomPetId('pip'), 'pip-custom');
  assert.equal(safeCustomPetId('Pip'), 'pip-custom');
  assert.equal(safeCustomPetId('Miso'), 'miso'); // built-in is pop_miso so no clash!
  assert.equal(safeCustomPetId('Ollie'), 'ollie'); // built-in is pop_ollie so no clash!

  const pixCss = spriteStyle({ ...manifestFor('Bitty'), pixelated: true }, 'pets/bitty/sprites.png', 'idle', 96);
  assert.ok(pixCss.includes('image-rendering:pixelated'), `Expected pixelated CSS rule in: ${pixCss}`);
});

test('buildPrompt produces valid 1024x1280 grid instructions with JSON template', () => {
  const prompt = buildPrompt('Kitsune', 'orange fox');
  assert.ok(prompt.includes('1024 × 1280'));
  assert.ok(prompt.includes('"id": "kitsune"'));
});
