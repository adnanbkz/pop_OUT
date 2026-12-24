// What the pet says and does. The words are in pets/voices, shared with the other apps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSource } from './helpers/load-source.ts';

// Loaded through esbuild: brain.ts imports other files without the ".ts" Node needs.
const { pickLine, react, VOICES } = await loadSource<typeof import('../src/shared/brain.ts')>('src/shared/brain.ts');
type Event = import('../src/shared/brain.ts').Event;
type Lines = import('../src/shared/brain.ts').Lines;
type Lang = import('../src/shared/types.ts').Lang;

const LANGS = ['en', 'zh', 'es', 'ar', 'fr'] as const;
const LINES = Object.fromEntries(
  LANGS.map((lang) => [lang, JSON.parse(readFileSync(new URL(`../../pets/voices/${lang}.json`, import.meta.url), 'utf8')) as Lines]),
) as Record<Lang, Lines>;

const base = { kind: 'distracted', site: 'youtube.com', task: 'Essay', streakNudges: 0, visits: 1, focusedMin: 10 } as const;
const say = (event: Event, lang: Lang = 'en', opts: Parameters<typeof react>[3] = {}, rand = 0) => react(event, lang, LINES[lang], opts, () => rand);

const EVENTS: Event[] = [
  base,
  { ...base, streakNudges: 1 },
  { ...base, streakNudges: 2 },
  { ...base, visits: 3 },
  { ...base, focusedMin: 60 },
  { ...base, ask: true },
  { ...base, ask: true, streakNudges: 1 },
  { kind: 'back', task: 'Essay', leftMin: 12 },
  { kind: 'breakOver', task: 'Essay', leftMin: 12 },
  { kind: 'pause', task: 'Essay', minutes: 15 },
  { kind: 'milestone', percent: 50, leftMin: 12, task: 'Essay' },
  { kind: 'done', task: 'Essay', goalMin: 25 },
  { kind: 'test', site: 'youtube.com', task: 'Essay' },
];

test('the first reminder is gentle, the next ones a little firmer', () => {
  assert.deepEqual([say(base).kind, say(base).clip], ['nudge', 'tap']);
  assert.equal(say({ ...base, streakNudges: 1 }).clip, 'point');
  assert.equal(say({ ...base, streakNudges: 2 }).clip, 'upset');
});

test('with the gentle tone the pet never looks upset and keeps no count aloud', () => {
  for (const streakNudges of [0, 1, 2, 9]) {
    for (const visits of [1, 3, 9]) assert.notEqual(say({ ...base, streakNudges, visits }, 'en', { tone: 'soft' }).clip, 'upset');
  }
  assert.doesNotMatch(say({ ...base, visits: 4 }, 'en', { tone: 'soft' }).text, /4/);
});

test('a site on neither list is asked about, not told off', () => {
  const r = say({ ...base, ask: true });
  assert.deepEqual([r.kind, r.clip], ['ask', 'curious']);
});

test('a site you keep returning to is called out with its count', () => {
  const r = say({ ...base, visits: 4 }, 'es');
  assert.match(r.text, /4/);
  assert.match(r.text, /youtube\.com/);
});

test('long focus suggests a real break', () => {
  const r = say({ ...base, focusedMin: 55 });
  assert.match(r.text, /55/);
  assert.equal(r.clip, 'stretch');
});

test('the end of a session celebrates, and stays until you see it', () => {
  const r = say({ kind: 'done', task: 'Tema 3', goalMin: 25 }, 'es');
  assert.deepEqual([r.clip, r.kind, r.autoHide], ['celebrate', 'news', 0]);
});

test('good news leaves by itself; a question waits, but never for ever', () => {
  assert.ok(say({ kind: 'back', task: 'x', leftMin: 3 }).autoHide <= 10);
  assert.ok(say({ kind: 'milestone', percent: 25, leftMin: 3, task: 'x' }).autoHide <= 10);
  assert.equal(say(base).autoHide, 90);
});

// EXT-03: visits are counted per session, so the pet must not say "today".
test('the repeat message talks about this session, not today', () => {
  const today = { en: /today/, es: /hoy/, zh: /今天/, ar: /اليوم/, fr: /aujourd/ };
  for (const lang of LANGS) for (const line of LINES[lang].all.repeat) assert.doesNotMatch(line, today[lang]);
});

test('every reaction comes out filled in, in every language and voice', () => {
  for (const lang of LANGS) {
    for (const voice of VOICES) {
      for (const event of EVENTS) {
        for (const rand of [0, 0.3, 0.6, 0.99]) {
          const { text } = say(event, lang, { voice }, rand);
          assert.ok(text, `${lang} ${voice} ${event.kind}`);
          assert.doesNotMatch(text, /[{}]|undefined/, `${lang} ${voice}: ${text}`);
        }
      }
    }
  }
});

test('the same line is never said twice in a row, and an unknown voice speaks like the first', () => {
  const lines: Lines = { all: {}, sunny: { hello: ['a', 'b'] } };
  assert.deepEqual([1, 2, 3].map(() => pickLine(lines, 'en', 'robotic', 'hello', {}, () => 0)), ['a', 'b', 'a']);
  assert.equal(pickLine({}, 'en', 'sunny', 'hello'), '', 'without the file it is silent, not broken');
});

test('what the person wrote is put in as it is, even when it looks like a blank to fill in', () => {
  const { text } = react({ ...base, task: '{site} $& $1' }, 'en', { sunny: { distracted: ['{task}!'] } });
  assert.equal(text, '{site} $& $1!');
});

test('Arabic phrases keep the site and the task in their own direction', () => {
  const { text } = say({ ...base, visits: 3 }, 'ar');
  assert.ok(text.includes('\u2068youtube.com\u2069'), JSON.stringify(text));
  assert.ok(text.includes('\u20683\u2069'), 'the count too');
  assert.doesNotMatch(say(base).text, /[\u2066-\u2069]/, 'English is left alone');
});
