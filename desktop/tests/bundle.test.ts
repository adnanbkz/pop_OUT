import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/ui/app.ts');

test('the browser preview is loaded on demand, never by the real app', () => {
  assert.match(app, /if \(isTauriEnv\(\)\) \{[\s\S]*?\} else \{\s*await import\('\.\/preview\.ts'\)/);
  for (const file of readdirSync(new URL('../src/ui/', import.meta.url)).filter((f) => f.endsWith('.ts'))) {
    assert.doesNotMatch(read(`../src/ui/${file}`), /^import [^;]*from '\.\/preview\.ts'/m, file);
  }
  assert.match(read('../build.mjs'), /splitting: true/);
});

test('the rules start before anything needs them, and if they cannot, the window says so', () => {
  const init = app.slice(app.indexOf('async function init()'));
  assert.match(init, /try \{\s*await startRules\(\);\s*\} catch \(error\) \{\s*await cannotStart\(error\);\s*return;/);
  assert.ok(init.indexOf('startRules()') < init.indexOf('loadPersistedState()'), 'reading what was saved needs them');
  assert.match(read('../build.mjs'), /cpSync\('\.\.\/crates\/popout-wasm\/popout\.wasm', `\$\{outdir\}\/popout\.wasm`\)/);
});

test("the pet's page does not carry the rules: the main window sends it what it shows", async () => {
  const { metafile } = await esbuild.build({
    entryPoints: [fileURLToPath(new URL('../src/overlay/overlay.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    metafile: true,
    write: false,
  });
  const files = Object.keys(metafile.inputs);
  assert.ok(files.some((f) => f.endsWith('src/shared/petsync.ts')), 'it looks at the real page');
  assert.deepEqual(files.filter((f) => /popout-wasm|shared\/(clean|storage|evaluation)\.ts/.test(f)), []);
});

test('no dead hide-overlay command is left behind', () => {
  assert.doesNotMatch(read('../src/shared/bridge.ts'), /hidePetOverlay|'hide_overlay'/);
  assert.doesNotMatch(read('../src-tauri/src/main.rs'), /fn hide_overlay\b/);
});

test('the pictures the app needs are in the repository, and every pet has its own', () => {
  const art = new Set(readdirSync(new URL('../../pets/atlas/', import.meta.url)));
  const book = JSON.parse(read('../../pets/atlas/pets.json')) as { format: number; pets: Array<{ id: string; photo?: boolean }> };
  assert.equal(book.format, 2);
  assert.ok(book.pets.length >= 100, `${book.pets.length} pets`);
  assert.deepEqual(book.pets.slice(0, 4).map((p) => p.id), ['pip', 'sack', 'kimby', 'candy'], 'the first ones of the shelf');
  const kind = (photo?: boolean) => (photo ? 'webp' : 'png');
  for (const { id, photo } of book.pets) assert.ok(art.has(`${id}.${kind(photo)}`), id);
  const evolved = new Set(readdirSync(new URL('../../pets/evolved/', import.meta.url)));
  for (const { id, photo } of book.pets) for (const form of [2, 3]) assert.ok(evolved.has(`${id}-${form}.${kind(photo)}`), `${id} ${form}`);
  for (const theme of ['obsidian', 'paper', 'forest', 'sakura', 'butter', 'matcha']) {
    assert.match(read('../src/ui/home.ts') + read('../src/ui/dom.ts') + read('../src/ui/settings.ts') + read('../src/ui/pets.ts'), /art\//);
    assert.ok([...art].some((f) => f.includes(theme)), `no place for ${theme}`);
  }
});

test('the letters travel with their licence', () => {
  const files = readdirSync(new URL('../../design/fonts/', import.meta.url));
  assert.ok(files.filter((f) => f.endsWith('.woff2')).length >= 3);
  const licence = read('../../design/fonts/OFL.txt');
  assert.match(licence, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(licence, /The Soft Type Project Authors/);
});
