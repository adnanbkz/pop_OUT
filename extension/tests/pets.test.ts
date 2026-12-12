// Regression for Codex's finding in X-005: a pet.json with a huge fps made the
// overlay redraw every millisecond. fps is now clamped to 1..MAX_FPS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const pets = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');
const { MAX_FPS, PetImportError, importErrorText, manifestFor, safeFps, spriteStyle, validateManifest } = pets;

test('safeFps clamps to 1..MAX_FPS and keeps normal values', () => {
  assert.equal(safeFps(6), 6);
  assert.equal(safeFps(1000), MAX_FPS);
  assert.equal(safeFps(0.01), 1);
  assert.equal(safeFps(Number.POSITIVE_INFINITY), 6);
});

test('imported pet.json with fps 1000 is stored capped', () => {
  const m = validateManifest({ ...manifestFor('Fast'), fps: 1000 });
  assert.equal(m.fps, MAX_FPS);
});

test('CSS animation of an old unclamped pet still uses the cap', () => {
  const css = spriteStyle({ ...manifestFor('Old'), fps: 1000 }, 'x.png', 'idle', 96);
  assert.match(css, new RegExp(`animation:pop-sprite ${4 / MAX_FPS}s`));
});

// EXT-13: import problems are explained in the user's language, never as raw browser errors.
test('import errors are shown in Spanish', () => {
  const size = new PetImportError('badSheetSize', { w: 500, h: 500, wantW: 1024, wantH: 1280, cols: 4, rows: 5 });
  assert.equal(
    importErrorText(size, 'es'),
    'La imagen mide 500×500, pero debe ser una cuadrícula de 1024×1280 (4 columnas × 5 filas).',
  );
  assert.throws(() => validateManifest({ name: 'x' }), (e: unknown) => {
    assert.match(importErrorText(e, 'es'), /pet\.json no sirve/);
    return true;
  });
  assert.match(importErrorText(new SyntaxError('Unexpected token'), 'es'), /pet\.json no sirve/);
});

test('a full storage gets a friendly message instead of "kQuotaBytes"', () => {
  const text = importErrorText(new Error('Resource::kQuotaBytes quota exceeded'), 'en');
  assert.doesNotMatch(text, /kQuota/);
  assert.match(text, /no room left/);
  assert.match(importErrorText(new Error('QuotaExceededError: storage.local'), 'es'), /No queda espacio/);
});

test('bytes survive the trip through a data: URL', () => {
  const { bytesToBase64, dataUrlBytes } = pets;
  const bytes = new Uint8Array(200_000).map((_, i) => (i * 7919) % 256); // larger than one chunk
  const { type, bytes: back } = dataUrlBytes(`data:image/webp;base64,${bytesToBase64(bytes)}`);
  assert.equal(type, 'image/webp');
  assert.deepEqual(back, bytes);
});

// EXT-U3: the pixel-art pets (Bitty, Byte, Nori) must keep their hard edges when scaled down.
test('pixel-art pets are drawn pixelated, the others smooth', () => {
  assert.match(spriteStyle({ ...manifestFor('Bitty'), pixelated: true }, 'x.webp', 'idle', 96), /image-rendering:pixelated/);
  assert.doesNotMatch(spriteStyle(manifestFor('Kuma'), 'x.webp', 'idle', 96), /image-rendering/);
});

test('an imported pet.json can ask for pixel art, but only with true', () => {
  assert.equal(validateManifest({ ...manifestFor('Px'), pixelated: true }).pixelated, true);
  assert.equal(validateManifest({ ...manifestFor('Px'), pixelated: 'yes' }).pixelated, undefined);
  assert.equal(validateManifest(manifestFor('Plain')).pixelated, undefined);
});
