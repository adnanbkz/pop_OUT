// EXT-13 and EXT-U7: five languages, complete, with the same words as the app for Windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { loadSource } from './helpers/load-source.ts';

const { detectLang, DICT, isRtl, LANGUAGES, presetLabel, setPageLanguage, t, tf } =
  await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');
const { DEFAULT_PRESETS } = await loadSource<typeof import('../src/shared/presets.ts')>('src/shared/presets.ts');
type Key = import('../src/shared/i18n.ts').Key;
type Lang = import('../src/shared/types.ts').Lang;

const LANGS = LANGUAGES.map((l) => l.code);
const KEYS = Object.keys(DICT.en) as Key[];
const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('five languages, in the same order as the other apps; only Arabic is right to left', () => {
  assert.deepEqual(LANGS, ['en', 'zh', 'es', 'ar', 'fr']);
  assert.deepEqual(LANGS.filter(isRtl), ['ar']);
});

test('every language has every text, with the same {blanks} as English', () => {
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(DICT[lang]), KEYS, lang);
    for (const key of KEYS) {
      const text = DICT[lang][key];
      assert.ok(text && text === text.trim(), `${lang}.${key}`);
      assert.deepEqual(holes(text), holes(DICT.en[key]), `${lang}.${key}: ${text}`);
    }
  }
});

test('nothing was left in English', () => {
  // Units, and words that really are the same in both languages.
  const same = new Set<string>(['min', 'minutesShort', 'seconds', 'durationHours', 'durationHoursMinutes', 'endOk']);
  const left = LANGS.filter((lang) => lang !== 'en').flatMap((lang) =>
    KEYS.filter((key) => !same.has(key) && DICT[lang][key] === DICT.en[key]).map((key) => `${lang}: ${DICT.en[key]}`),
  );
  assert.deepEqual(left, ['es: Normal', 'es: Sudoku', 'fr: Minutes', 'fr: Pause', 'fr: Code', 'fr: Normal', 'fr: Sudoku']);
});

// The two apps have the same buttons: "Give me 5 min" can't be called something else here.
test('what the app for Windows also says is said with the same words', async () => {
  const windows = Object.fromEntries(
    await Promise.all(LANGS.map(async (lang) => [lang, (await loadSource(`../desktop/src/shared/i18n/${lang}.ts`))[lang]] as const)),
  ) as Record<Lang, Record<string, string>>;
  const shared = KEYS.filter((key) => key in windows.en);
  assert.ok(shared.length > 100, `${shared.length} texts in common`);
  for (const lang of LANGS) {
    // Its French has plain spaces before ? and !, which here can't break a line.
    for (const key of shared) assert.equal(DICT[lang][key].replace(/[\u00a0\u202f]/g, ' '), windows[lang][key].replace(/[\u00a0\u202f]/g, ' '), `${lang}.${key}`);
  }
});

const code = (readdirSync(new URL('../src/', import.meta.url), { recursive: true }) as string[])
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.ts') && !f.startsWith('shared/i18n'))
  .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'))
  // The forms of a pet and the Play page are the desktop's, with our words.
  .concat(['forms', 'play', 'games'].map((name) => readFileSync(new URL(`../../desktop/src/ui/${name}.ts`, import.meta.url), 'utf8')))
  .join('\n');

test('every text is used, and no text is written in the code instead of here', () => {
  const families = [...code.matchAll(/`(\w+_)\$\{/g)].map((m) => m[1]);
  // The names of our profiles and the units are used by i18n.ts itself.
  const own = /^(duration|preset(Work|Study|Project)$)/;
  const unused = KEYS.filter((key) => !new RegExp(`['"\`]${key}['"\`]`).test(code) && !families.some((f) => key.startsWith(f)) && !own.test(key));
  assert.deepEqual(unused, []);
  assert.deepEqual([...code.matchAll(/(?:'aria-label'|title|placeholder|alt): '([^']+)'/g)].map((m) => m[1]), ['pop_OUT']);
});

test('French texts use no-break spaces before ? ! : ; % and inside « »', () => {
  for (const key of KEYS) assert.doesNotMatch(DICT.fr[key], / [?!:;%»]|« /, `fr.${key}: ${JSON.stringify(DICT.fr[key])}`);
});

test('in Arabic, a site name or a number keeps its own direction inside the sentence', () => {
  const text = tf('ar', 'whyUnlisted', { site: 'youtube.com' });
  assert.ok(text.includes('\u2068youtube.com\u2069'), JSON.stringify(text));
  assert.equal(tf('en', 'whereAstray', { target: 'youtube.com' }), 'You are on youtube.com', 'nothing added in LTR');
});

test('tf leaves a blank nobody filled visible, and takes any text as it is', () => {
  assert.match(tf('es', 'importBadSize', { w: 10, h: 20 }), /10×20.*\{ew\}/);
  assert.match(tf('en', 'taskRemove', { task: '$& {task}' }), /\$& \{task\}/);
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
  assert.equal(t('de' as never, 'start'), 'Start');
});

test('our profiles are shown in the current language, also under the names of older versions', () => {
  const names = (lang: Lang) => DEFAULT_PRESETS.map((p) => presetLabel(p, lang));
  assert.deepEqual(names('en'), ['Work', 'Study', 'Code']);
  assert.deepEqual(names('es'), ['Trabajo', 'Estudio', 'Código']);
  assert.deepEqual(names('fr'), ['Travail', 'Études', 'Code']);
  assert.equal(presetLabel({ id: 'work', name: 'Trabajo' }, 'en'), 'Work', 'a default name saved in Spanish');
  assert.equal(presetLabel({ id: 'project', name: 'Proyecto' }, 'es'), 'Código', 'its name up to 0.3');
});

test('a profile the user renamed keeps its own name', () => {
  assert.equal(presetLabel({ id: 'work', name: 'Client X' }, 'es'), 'Client X');
  assert.equal(presetLabel({ id: 'mine-1', name: 'Work' }, 'es'), 'Work', 'only the built-in ids are translated');
  assert.equal(presetLabel({ id: 'constructor', name: 'Mine' }, 'es'), 'Mine');
});

test('pages are laid out right to left in Arabic, left to right otherwise', () => {
  const g = globalThis as { document?: unknown };
  const html: { lang?: string; dir?: string } = {};
  g.document = { documentElement: html };
  try {
    setPageLanguage('ar');
    assert.deepEqual(html, { lang: 'ar', dir: 'rtl' });
    setPageLanguage('fr');
    assert.deepEqual(html, { lang: 'fr', dir: 'ltr' });
  } finally {
    delete g.document;
  }
});
