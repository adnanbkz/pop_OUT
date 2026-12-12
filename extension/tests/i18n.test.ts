// EXT-13: the Spanish UI must not show English preset names or English error text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const { presetLabel, tf } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');
const { DEFAULT_PRESETS } = await loadSource<typeof import('../src/shared/storage.ts')>('src/shared/storage.ts');

test('the built-in presets are shown in the current language', () => {
  assert.deepEqual(
    DEFAULT_PRESETS.map((p) => presetLabel(p, 'es')),
    ['Trabajo', 'Estudio', 'Proyecto'],
  );
  assert.deepEqual(
    DEFAULT_PRESETS.map((p) => presetLabel(p, 'en')),
    ['Work', 'Study', 'Project'],
  );
});

test('a default name saved in Spanish switches back to English too', () => {
  assert.equal(presetLabel({ id: 'work', name: 'Trabajo' }, 'en'), 'Work');
});

test('a preset the user renamed keeps its own name', () => {
  assert.equal(presetLabel({ id: 'work', name: 'Client X' }, 'es'), 'Client X');
  assert.equal(presetLabel({ id: 'mine-1', name: 'Work' }, 'es'), 'Work', 'only the built-in ids are translated');
});

test('tf fills placeholders and leaves unknown ones visible', () => {
  assert.equal(tf('en', 'brokenPatterns', { list: 'a, b' }).includes('a, b'), true);
  assert.match(tf('es', 'badSheetSize', { w: 10, h: 20 }), /10×20.*\{wantW\}/);
});

// EXT-U7: Chinese, Arabic (right to left) and French, like the Windows, Android and iOS apps.
const { allKeys, applyI18n, detectLang, frenchSpaces, isRtl, LANGUAGES, t } =
  await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');
const LANGS = LANGUAGES.map((l) => l.code);
const KEYS = allKeys();
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('five languages, in the same order as the other apps; only Arabic is right to left', () => {
  assert.deepEqual(LANGS, ['en', 'zh', 'es', 'ar', 'fr']);
  assert.deepEqual(LANGS.filter(isRtl), ['ar']);
});

test('every language has every text, with the same {placeholders} as English', () => {
  for (const lang of LANGS) {
    let copied = 0;
    for (const key of KEYS) {
      const text = t(lang, key);
      assert.ok(text.trim(), `${lang}.${key} is empty`);
      assert.deepEqual(placeholders(text), placeholders(t('en', key)), `${lang}.${key}: ${text}`);
      if (lang !== 'en' && text === t('en', key)) copied += 1;
    }
    // A few texts are the same on purpose ("OK", "Pixel 16-bit", "{min} min"), not many.
    assert.ok(copied <= 12, `${lang}: ${copied} texts are still in English`);
  }
});

test('French texts use no-break spaces before ? ! : ; % and inside « »', () => {
  for (const key of KEYS) {
    const text = t('fr', key);
    assert.doesNotMatch(text, / [?!:;%»]|« /, `fr.${key}: ${JSON.stringify(text)}`);
  }
  assert.equal(frenchSpaces('Prêt ? « Go » : 50 %'), 'Prêt\u00a0? «\u00a0Go\u00a0»\u00a0: 50\u00a0%');
  assert.equal(frenchSpaces('localhost:3000 file:///x'), 'localhost:3000 file:///x', 'no space added where there was none');
});

test('in Arabic, a site name or a number keeps its own direction inside the sentence', () => {
  const text = tf('ar', 'whyOffSite', { site: 'youtube.com', preset: 'عمل' });
  assert.ok(text.includes('\u2068youtube.com\u2069'), JSON.stringify(text));
  assert.equal(tf('en', 'whyOffSite', { site: 'youtube.com', preset: 'Work' }), "youtube.com isn't in Work", 'nothing added in LTR');
});

test("the browser's preferred languages pick the app language", () => {
  assert.equal(detectLang(['fr-CA']), 'fr');
  assert.equal(detectLang(['zh-TW']), 'zh');
  assert.equal(detectLang(['ar-MA', 'fr']), 'ar');
  assert.equal(detectLang(['de-DE', 'es-MX', 'en']), 'es', 'the first one pop_OUT speaks');
  assert.equal(detectLang(['de-DE']), 'en');
  assert.equal(detectLang([]), 'en');
});

test('a language this version does not know falls back to English instead of breaking', () => {
  assert.equal(t('de' as never, 'start'), 'Start focusing');
});

test('the built-in presets are named in Chinese, Arabic and French too', () => {
  assert.deepEqual(DEFAULT_PRESETS.map((p) => presetLabel(p, 'zh')), ['工作', '学习', '项目']);
  assert.deepEqual(DEFAULT_PRESETS.map((p) => presetLabel(p, 'ar')), ['عمل', 'دراسة', 'مشروع']);
  assert.deepEqual(DEFAULT_PRESETS.map((p) => presetLabel(p, 'fr')), ['Travail', 'Études', 'Projet']);
  assert.equal(presetLabel({ id: 'work', name: 'Travail' }, 'ar'), 'عمل', 'a default saved in French follows the language');
});

test('pages are laid out right to left in Arabic, left to right otherwise', () => {
  const g = globalThis as { document?: unknown };
  const html: { lang?: string; dir?: string } = {};
  const root = { querySelectorAll: () => [] } as unknown as ParentNode;
  g.document = { documentElement: html };
  try {
    applyI18n(root, 'ar');
    assert.deepEqual(html, { lang: 'ar', dir: 'rtl' });
    applyI18n(root, 'fr');
    assert.deepEqual(html, { lang: 'fr', dir: 'ltr' });
  } finally {
    delete g.document;
  }
});
