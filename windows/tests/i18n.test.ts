import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { detectLang, DICT, fmtMinutes, isRtl, LANGUAGES, t, type Key } from '../src/shared/i18n.ts';
import { importErrorText, PetImportError } from '../src/shared/pets.ts';
import { lettersOf } from './letters.ts';

const LANGS = LANGUAGES.map((l) => l.code);
const KEYS = Object.keys(DICT.en) as Key[];
const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const code = (readdirSync(new URL('../src/', import.meta.url), { recursive: true }) as string[])
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.ts') && !f.startsWith('shared/i18n'))
  .map((f) => ({ file: f, text: readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8') }));

test('five languages with the same texts and the same blanks to fill in', () => {
  assert.deepEqual(LANGS, ['en', 'zh', 'es', 'ar', 'fr']);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(DICT[lang]), KEYS, lang);
    for (const key of KEYS) {
      const text = DICT[lang][key];
      assert.equal(text, text.trim(), `${lang}.${key}`);
      assert.ok(text, `${lang}.${key} is empty`);
      assert.deepEqual(holes(text), holes(DICT.en[key]), `${lang}.${key}`);
    }
  }
});

test('nothing was left in English', () => {
  // Units, and words that really are the same in both languages.
  const units = new Set<string>(['min', 'minutesShort', 'seconds', 'durationHours', 'durationHoursMinutes', 'endOk']);
  const left = LANGS.filter((lang) => lang !== 'en').flatMap((lang) =>
    KEYS.filter((key) => !units.has(key) && DICT[lang][key] === DICT.en[key]).map((key) => `${lang}: ${DICT.en[key]}`),
  );
  assert.deepEqual(left, ['es: Normal', 'fr: Minutes', 'fr: Pause', 'fr: Silence', 'fr: Code', 'fr: Normal']);
});

test('every text is used, and every text used exists', () => {
  const all = code.map((c) => c.text).join('\n');
  const families = [...all.matchAll(/`(\w+_)\$\{/g)].map((m) => m[1]);
  const unused = KEYS.filter((key) => !new RegExp(`['"\`]${key}['"\`]`).test(all) && !families.some((f) => key.startsWith(f)) && !key.startsWith('duration')); // fmtMinutes, in i18n.ts itself
  assert.deepEqual(unused, []);
  const missing = [...all.matchAll(/\btr\('(\w+)'/g)].map((m) => m[1]).filter((key) => !(key in DICT.en));
  assert.deepEqual(missing, []);
});

test('no text is written in the code instead of here', () => {
  // The browser preview is for whoever works on the app.
  for (const { file, text } of code.filter((c) => c.file !== 'ui/preview.ts')) {
    const fixed = [...text.matchAll(/(?:'aria-label'|title|placeholder|alt): '([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(fixed, [], file);
  }
});

test('the pixel letters can draw every text written with Latin letters', () => {
  const fonts = ['Jersey10.woff2', 'Jersey15.woff2', 'Jersey20.woff2'].map((f) => [f, lettersOf(f)] as const);
  const missing = new Set<string>();
  for (const [name, letters] of fonts) {
    assert.ok(letters.has('A'.codePointAt(0)!) && letters.has('ñ'.codePointAt(0)!), name);
    for (const lang of ['en', 'es', 'fr'] as const) {
      for (const text of Object.values(DICT[lang])) {
        for (const c of text) if (!letters.has(c.codePointAt(0)!)) missing.add(c);
      }
    }
  }
  // French puts a thin space before ? and !; a space has nothing to draw, so any font will do.
  assert.deepEqual([...missing].filter((c) => c !== '\u202f'), []);
});

test('only Arabic is written from right to left, and the system says which language to start in', () => {
  assert.deepEqual(LANGS.filter(isRtl), ['ar']);
  for (const [locale, lang] of [['zh-CN', 'zh'], ['es-ES', 'es'], ['ar-MA', 'ar'], ['fr-FR', 'fr'], ['en-US', 'en'], ['de-DE', 'en']]) {
    assert.equal(detectLang(locale), lang, locale);
  }
});

test('times are written as each language does', () => {
  assert.equal(fmtMinutes('en', 0), '0 min');
  assert.equal(fmtMinutes('en', 45), '45 min');
  assert.equal(fmtMinutes('es', 65), '1 h y 5 min');
  assert.equal(fmtMinutes('fr', 120), '2 h');
  assert.equal(fmtMinutes('zh', 65), '1 小时 5 分钟');
  for (const lang of LANGS) for (const min of [0, 1, 59, 60, 61, 600]) assert.doesNotMatch(fmtMinutes(lang, min), /[{}]|undefined/);
});

test('a problem with a picture is told in the language of the app', () => {
  const size = new PetImportError('badSize', { w: 100, h: 50, ew: 1024, eh: 1280, cols: 4, rows: 5 });
  assert.equal(importErrorText('en', size), 'The picture is 100×50. It has to be 1024×1280, with 4 columns and 5 rows.');
  for (const lang of LANGS) {
    assert.match(importErrorText(lang, size), /100×50[\s\S]*1024×1280/);
    assert.equal(importErrorText(lang, new PetImportError('unreadable')), t(lang, 'importUnreadable'));
    assert.equal(importErrorText(lang, new SyntaxError('Unexpected token')), t(lang, 'importBadManifest'), 'a pet.json that is not JSON');
  }
});

test('no claims nobody has measured in the app, the installer or the README', () => {
  for (const lang of LANGS) for (const key of KEYS) assert.doesNotMatch(DICT[lang][key], /CPU|معالج/, `${lang}.${key}`);
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.doesNotMatch(read('../src-tauri/tauri.conf.json'), /near-zero CPU/);
  assert.doesNotMatch(read('../README.md'), /~0% CPU|Zero-polling|15 unit tests|3 curated themes/);
});
