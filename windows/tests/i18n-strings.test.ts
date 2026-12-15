import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DICT, fmtMinutes, t, type Key } from '../src/shared/i18n.ts';
import { importErrorText, PetImportError } from '../src/shared/pets.ts';
import type { Lang } from '../src/shared/types.ts';

const LANGS = Object.keys(DICT) as Lang[];
const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
const html = readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8');

test('durations are written in the user language', () => {
  assert.equal(fmtMinutes('en', 45), '45min');
  assert.equal(fmtMinutes('en', 65), '1h 5m');
  assert.equal(fmtMinutes('en', 120), '2h');
  assert.equal(fmtMinutes('zh', 65), '1小时5分钟');
  assert.equal(fmtMinutes('fr', 65), '1 h 5 min');
  assert.equal(fmtMinutes('ar', 120), '2 س');
  for (const lang of LANGS) {
    assert.doesNotMatch(fmtMinutes(lang, 65), /[{}]/, lang);
  }
});

test('new labels exist in every language, and are translated', () => {
  const keys: Key[] = [
    'presetPillEmpty',
    'firewallLabel',
    'untitledPreset',
    'customPetName',
    'testPopTask',
    'importUnreadable',
    'shieldUpdating',
    'shieldUpdateCancelled',
    'shieldUpdateFailed',
    'forgetSaveFailed',
    'ambushShout',
  ];
  for (const key of keys) {
    for (const lang of LANGS) assert.ok(DICT[lang][key].trim(), `${lang}.${key}`);
    for (const lang of ['zh', 'es', 'ar', 'fr'] as const) {
      assert.notEqual(DICT[lang][key], DICT.en[key], `${lang}.${key} is still English`);
    }
  }
});

test('pet import errors are shown in the user language', () => {
  const size = new PetImportError('badSize', { w: 100, h: 50, ew: 768, eh: 960, cols: 4, rows: 5 });
  assert.equal(importErrorText('en', size), 'The image is 100×50; it should be a 768×960 grid (4×5).');
  assert.match(importErrorText('fr', size), /^L’image fait 100×50/);
  assert.equal(importErrorText('es', new PetImportError('badManifest')), t('es', 'importBadManifest'));
  assert.equal(importErrorText('zh', new SyntaxError('Unexpected token')), t('zh', 'importBadManifest'));
  assert.equal(importErrorText('ar', new Error(t('ar', 'importMissingImage'))), t('ar', 'importMissingImage'));
});

test('no hard-coded English left where these strings used to be', () => {
  assert.doesNotMatch(appSource, / apps`/);
  assert.doesNotMatch(appSource, /'Windows Firewall'|· Windows Firewall/);
  assert.doesNotMatch(appSource, /\$\{h\}h \$\{m\}m/);
  assert.doesNotMatch(appSource, /\|\| 'Preset'|\|\| 'My Pet'|'your project'/);
});

test('every icon-only button gets a translated name', () => {
  const keys = [...html.matchAll(/data-i18n-aria="(\w+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 10);
  for (const key of keys) assert.ok(key in DICT.en, `${key} is a real key`);
  // Every aria-label in the page is either translated at runtime or set from code.
  const fixed = [...html.matchAll(/<[^>]*aria-label="[^"]*"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('data-i18n-aria'));
  const fromCode = ['compactBtn', 'expandBtn', 'trayBtn', 'closeBtn'];
  for (const tag of fixed) {
    assert.ok(fromCode.some((id) => tag.includes(`id="${id}"`)), `untranslated: ${tag.slice(0, 80)}`);
  }
});

test('no unmeasured CPU claims in the app, the installer or the README', () => {
  const conf = readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const lang of LANGS) assert.doesNotMatch(DICT[lang].privacyBadge, /CPU|معالج/, lang);
  assert.doesNotMatch(conf, /near-zero CPU/);
  assert.doesNotMatch(readme, /~0% CPU|Zero-polling|15 unit tests|3 curated themes/);
});
