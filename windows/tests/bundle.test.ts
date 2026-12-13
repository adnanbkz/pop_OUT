import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
const build = readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');
const bridge = readFileSync(new URL('../src/shared/bridge.ts', import.meta.url), 'utf8');
const mainRs = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8');

test('the browser-preview pet is loaded on demand, never bundled into the app', () => {
  const imports = [...app.matchAll(/^import (type )?[^;]*from '\.\/preview-pet\.ts';/gm)];
  assert.ok(imports.every((m) => m[1] === 'type '), 'only type imports at the top of app.ts');
  assert.match(app, /await import\('\.\/preview-pet\.ts'\)/);
  assert.match(app, /if \(!isTauriEnv\(\)\) void loadPreviewPet\(\);/);
  assert.match(build, /splitting: true/);
});

test('no dead hide-overlay command is left behind', () => {
  assert.doesNotMatch(bridge, /hidePetOverlay|'hide_overlay'/);
  assert.doesNotMatch(mainRs, /fn hide_overlay\b/);
});
