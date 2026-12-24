// Regression for Codex's finding in X-005: a pet.json with a huge fps made the
// overlay redraw every millisecond. fps is now clamped to 1..MAX_FPS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const pets = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');
const bring = await loadSource<typeof import('../src/shared/bring.ts')>('src/shared/bring.ts');
const { bytesToBase64, dataUrlBytes } = await loadSource<typeof import('../src/shared/files.ts')>('src/shared/files.ts');
const { cleanManifest } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');
const { MAX_FPS, manifestFor, petFromStored, safeFps } = pets;
const { buildPrompt, importErrorText, MAX_GRID, normalizeSheet, PetImportError, validateManifest } = bring;
const stored = (manifest: object) => petFromStored({ manifest: cleanManifest(manifest)!, sheetUrl: 'data:image/webp;base64,AA' });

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

test('an old pet saved with a faster fps is still drawn at the cap', () => {
  for (const { ms } of Object.values(stored({ ...manifestFor('Old'), fps: 1000 }).clips)) {
    assert.deepEqual(ms, Array(4).fill(Math.round(1000 / MAX_FPS)));
  }
});

// EXT-13: import problems are explained in the user's language, never as raw browser errors.
test('import errors are shown in Spanish', () => {
  const size = new PetImportError('importBadSize', { w: 500, h: 500, ew: 1024, eh: 1280, cols: 4, rows: 5 });
  assert.match(importErrorText(size, 'es'), /500×500.*1024×1280.*4 columnas.*5 filas/);
  assert.throws(() => validateManifest({ name: 'x' }), (e: unknown) => {
    assert.match(importErrorText(e, 'es'), /pet\.json no vale/);
    return true;
  });
  assert.match(importErrorText(new SyntaxError('Unexpected token'), 'es'), /pet\.json no vale/);
});

test('a full storage gets a friendly message instead of "kQuotaBytes"', () => {
  const text = importErrorText(new Error('Resource::kQuotaBytes quota exceeded'), 'en');
  assert.doesNotMatch(text, /kQuota/);
  assert.match(text, /no room/);
  assert.match(importErrorText(new Error('QuotaExceededError: storage.local'), 'es'), /No cabe otra mascota/);
});

test('bytes survive the trip through a data: URL', () => {
  const bytes = new Uint8Array(200_000).map((_, i) => (i * 7919) % 256); // larger than one chunk
  const { type, bytes: back } = dataUrlBytes(`data:image/webp;base64,${bytesToBase64(bytes)}`);
  assert.equal(type, 'image/webp');
  assert.deepEqual(back, bytes);
});

// EXT-U3: pixel art must keep its hard edges when it is scaled.
test('imported pixel art is drawn with hard edges, the others smooth', () => {
  assert.equal(stored({ ...manifestFor('Bitty'), pixelated: true }).sheet.pixelated, true);
  assert.equal(stored(manifestFor('Kuma')).sheet.pixelated, false);
});

test('an imported pet.json can ask for pixel art, but only with true', () => {
  assert.equal(validateManifest({ ...manifestFor('Px'), pixelated: true }).pixelated, true);
  assert.equal(validateManifest({ ...manifestFor('Px'), pixelated: 'yes' }).pixelated, undefined);
  assert.equal(validateManifest(manifestFor('Plain')).pixelated, undefined);
});

// EXT-U3: lossy WebP smeared the hard edges of imported pixel art (and made it bigger).
test('imported pixel art is stored as lossless WebP with hard edges, other pets as lossy WebP', async () => {
  const g = globalThis as any;
  const saved = { createImageBitmap: g.createImageBitmap, OffscreenCanvas: g.OffscreenCanvas, FileReader: g.FileReader };
  const encoded: { type: string; quality: number; smoothing: boolean }[] = [];
  // Just enough of a browser to run normalizeSheet: it records how the sheet is drawn and saved.
  g.createImageBitmap = async () => ({ width: 1024, height: 1280, close() {} });
  g.OffscreenCanvas = class {
    ctx = { imageSmoothingEnabled: true, imageSmoothingQuality: 'low', drawImage() {} };
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return this.ctx;
    }
    async convertToBlob(opts: { type: string; quality: number }) {
      encoded.push({ ...opts, smoothing: this.ctx.imageSmoothingEnabled });
      return new Blob(['sheet'], { type: opts.type });
    }
  };
  g.FileReader = class {
    result: string | null = null;
    onload: () => void = () => {};
    onerror: () => void = () => {};
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((b) => {
        this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`;
        this.onload();
      });
    }
  };
  try {
    const sheet = new Blob(['png']);
    const pixel = await normalizeSheet(sheet, validateManifest({ ...manifestFor('Bitty'), pixelated: true }));
    const smooth = await normalizeSheet(sheet, validateManifest(manifestFor('Kuma')));
    assert.deepEqual(encoded, [
      { type: 'image/webp', quality: 1, smoothing: false },
      { type: 'image/webp', quality: 0.9, smoothing: true },
    ]);
    assert.equal(pixel.manifest.frameWidth, 192);
    assert.match(smooth.sheetUrl, /^data:image\/webp;base64,/);
  } finally {
    Object.assign(g, saved);
  }
});

// P2 of the second review: a pet.json is written by anyone, and its numbers cut a picture.
test('a pet.json with impossible numbers is refused, also in rows pop_OUT does not know', () => {
  const good = manifestFor('Luna');
  const rows = (change: object) => ({ rows: { ...good.rows, ...change } });
  const bad: object[] = [
    rows({ idle: -1 }), rows({ happy: Infinity }), rows({ alert: 1.5 }), rows({ annoyed: '2' }), rows({ celebrate: MAX_GRID }), rows({ idle: undefined }),
    rows({ sleep: -3 }), rows({ sleep: 1e9 }), rows({ sleep: null }),
    { frames: 0 }, { frames: -4 }, { frames: 4.5 }, { frames: Infinity }, { frames: MAX_GRID + 1 }, { frames: '4' },
    { frameWidth: -256 }, { frameWidth: Infinity }, { frameHeight: 0 }, { frameHeight: NaN }, { fps: 0 }, { fps: 'fast' }, { id: 5 }, { name: null }, { rows: null },
  ];
  for (const change of bad) assert.throws(() => validateManifest({ ...good, ...change }), PetImportError, JSON.stringify(change));
  for (const nothing of [null, undefined, 5, 'text', []]) assert.throws(() => validateManifest(nothing), PetImportError);
  assert.equal(validateManifest({ ...good, ...rows({ sleep: 5 }) }).rows.idle, 0, 'one more row that makes sense is fine');
});

// The decoded picture of a big sheet takes tens of MB; on a wrong size it was never let go.
test('the decoded picture is let go, whether it became a pet or not', async () => {
  const g = globalThis as any;
  const saved = { createImageBitmap: g.createImageBitmap, OffscreenCanvas: g.OffscreenCanvas };
  let open = 0;
  let size = { width: 500, height: 500 };
  g.createImageBitmap = async () => (open++, { ...size, close: () => open-- });
  g.OffscreenCanvas = class {
    getContext() {
      return { drawImage() {} };
    }
    async convertToBlob() {
      throw new Error('out of memory');
    }
  };
  try {
    await assert.rejects(normalizeSheet(new Blob(['x']), manifestFor('Luna')), (e: any) => e instanceof PetImportError && e.key === 'importBadSize');
    assert.equal(open, 0, 'wrong size');
    size = { width: 1024, height: 1280 };
    await assert.rejects(normalizeSheet(new Blob(['x']), manifestFor('Luna')), /out of memory/);
    assert.equal(open, 0, 'right size, and then it could not be saved');
    g.createImageBitmap = async () => {
      throw new Error('InvalidStateError');
    };
    await assert.rejects(normalizeSheet(new Blob(['x']), manifestFor('Luna')), (e: any) => e.key === 'importUnreadable');
  } finally {
    Object.assign(g, saved);
  }
});

test('the request for an image AI carries a pet.json that pop_OUT accepts', () => {
  const text = buildPrompt('Zorrito', 'a small fox');
  const json = JSON.parse(text.slice(text.lastIndexOf('\n{') + 1));
  assert.deepEqual(validateManifest(json).rows, manifestFor('Zorrito').rows);
  assert.match(text, /1024 × 1280/);
});
