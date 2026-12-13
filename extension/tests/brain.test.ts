import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

// Loaded through esbuild: brain.ts imports i18n.ts without the ".ts" Node needs.
const { phrases, react } = await loadSource<typeof import('../src/shared/brain.ts')>('src/shared/brain.ts');

const base = { kind: 'distracted', site: 'youtube.com', task: 'Essay', streakNudges: 0, visits: 1, focusedMin: 10 } as const;

test('first distraction is gentle and names the task', () => {
  const r = react(base, 'en', () => 0);
  assert.equal(r.mood, 'alert');
  assert.match(r.text, /Essay/);
  assert.ok(r.offerBreak);
});

test('staying distracted gets firmer', () => {
  assert.equal(react({ ...base, streakNudges: 2 }, 'es', () => 0).mood, 'annoyed');
});

test('a site you keep returning to is called out with its count', () => {
  const r = react({ ...base, visits: 4 }, 'es', () => 0);
  assert.equal(r.mood, 'annoyed');
  assert.match(r.text, /4/);
  assert.match(r.text, /youtube\.com/);
});

test('long focus suggests a real break', () => {
  assert.match(react({ ...base, focusedMin: 55 }, 'en', () => 0).text, /55 min/);
});

test('goal reached celebrates in Spanish', () => {
  const r = react({ kind: 'done', task: 'Tema 3', goalMin: 25 }, 'es', () => 0);
  assert.equal(r.mood, 'celebrate');
  assert.match(r.text, /25/);
});

// EXT-16: a page without a site name used to give "? That's not on the plan".
test('a page with no site name never starts with "?"', () => {
  for (const lang of LANGS) {
    for (let i = 0; i < 4; i++) {
      const r = react({ ...base, site: '' }, lang, () => i / 4);
      assert.doesNotMatch(r.text, /^\u2068?¿?[?？؟]/, r.text);
      assert.doesNotMatch(r.text, /^¿?\p{Ll}/u, `starts with a capital: ${r.text}`);
    }
  }
  assert.match(react({ ...base, site: '', streakNudges: 1 }, 'en', () => 0).text, /this page/);
});

// EXT-03: visits are counted per session, so the pet must not say "today".
test('the repeat message talks about this session, not today', () => {
  for (let i = 0; i < 2; i++) {
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'en', () => i / 2).text, /today/);
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'es', () => i / 2).text, /hoy/);
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'zh', () => i / 2).text, /今天/);
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'ar', () => i / 2).text, /اليوم/);
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'fr', () => i / 2).text, /aujourd/);
  }
});

// EXT-U7: the pet speaks Chinese, Arabic and French too, like in the other apps.
const LANGS = ['en', 'zh', 'es', 'ar', 'fr'] as const;
const distracted = ['site', 'task', 'streakNudges', 'visits', 'focusedMin'];
/** The values each pool may use, and the one(s) it must use to make sense. */
const rules: Record<string, { may: string[]; must: string[] }> = {
  gentle: { may: distracted, must: [] },
  firm: { may: distracted, must: [] },
  repeat: { may: distracted, must: ['site', 'visits'] },
  tired: { may: distracted, must: ['focusedMin'] },
  back: { may: ['task', 'leftMin'], must: [] },
  milestone: { may: ['percent', 'leftMin', 'task'], must: ['percent'] },
  done: { may: ['task', 'goalMin'], must: ['goalMin'] },
};

test('every language has every kind of phrase, using only values the pet knows', () => {
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(phrases[lang]).sort(), Object.keys(rules).sort(), lang);
    for (const [pool, list] of Object.entries(phrases[lang])) {
      assert.ok(list.length > 0, `${lang}.${pool} is empty`);
      for (const text of list) {
        const used = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
        for (const name of used) assert.ok(rules[pool].may.includes(name), `${lang}.${pool}: {${name}} in ${text}`);
        for (const name of rules[pool].must) assert.ok(used.includes(name), `${lang}.${pool}: no {${name}} in ${text}`);
      }
    }
  }
});

test('every reaction comes out filled in, in every language', () => {
  const events = [
    base,
    { ...base, streakNudges: 1 },
    { ...base, visits: 3 },
    { ...base, focusedMin: 60 },
    { kind: 'back', task: 'Essay', leftMin: 12 },
    { kind: 'milestone', percent: 50, leftMin: 12, task: 'Essay' },
    { kind: 'done', task: 'Essay', goalMin: 25 },
  ] as const;
  for (const lang of LANGS) {
    for (const event of events) {
      for (let i = 0; i < 4; i++) {
        const { text } = react(event, lang, () => i / 4);
        assert.doesNotMatch(text, /[{}]|undefined/, `${lang}: ${text}`);
      }
    }
  }
});

test('French phrases keep "?" and "»" on the line of the word before them', () => {
  for (const list of Object.values(phrases.fr)) {
    for (const text of list) assert.doesNotMatch(text, / [?!:;%»]|« /, JSON.stringify(text));
  }
  assert.match(react(base, 'fr', () => 0).text, /^Hé\u00a0! Tu n’étais pas sur «\u00a0Essay\u00a0»\u00a0\?$/);
});

test('Arabic phrases keep the site and the task in their own direction', () => {
  const { text } = react({ ...base, visits: 3 }, 'ar', () => 0);
  assert.ok(text.includes('\u2068youtube.com\u2069'), JSON.stringify(text));
  assert.ok(text.includes('\u20683\u2069'), 'the count too');
  assert.doesNotMatch(react(base, 'en', () => 0).text, /[\u2066-\u2069]/, 'English is left alone');
});

// A 1-minute goal used to read "1 focused minutes" in English. The goal lines
// now use the short "min" unit in every language that has plural forms.
test('goal lines never spell out a plural word next to the minute count', () => {
  for (const lang of ['en', 'es', 'fr'] as const) {
    for (let i = 0; i < 4; i += 1) {
      const r = react({ kind: 'done', task: 'T', goalMin: 1 }, lang, () => i / 4);
      assert.doesNotMatch(r.text, /\b1 (minutes|minutos|focused minutes)\b/, `${lang}: ${r.text}`);
    }
  }
});
