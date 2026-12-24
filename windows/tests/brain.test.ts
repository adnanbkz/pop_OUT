import assert from 'node:assert/strict';
import test from 'node:test';
import { NUDGE_AUTO_HIDE_SEC, pickLine, react, type BrainEvent, type SharedPool, type Voice, type VoicePool } from '../src/shared/brain.ts';
import { DICT } from '../src/shared/i18n.ts';
import { lettersOf } from './letters.ts';
import { LANGS, VOICES } from './voices.ts';

const VOICE_NAMES: Voice[] = ['sunny', 'calm', 'nerdy', 'dramatic', 'sleepy', 'coach'];
/** The blanks each pool may have. */
const SHARED: Record<SharedPool, string[]> = {
  repeat: ['visits', 'target'], tired: ['focusedMin'], blocked: ['target', 'task'], breakOver: ['task', 'leftMin'],
  pause: ['minutes'], finished: ['task'], test: ['target', 'task'], trayHello: [], loginHello: [],
};
const OWN: Record<VoicePool, string[]> = {
  hello: [], start: ['task', 'minutes'], working: [], distracted: ['target', 'task'], unsure: ['target', 'task'],
  firm: ['target', 'task'], back: ['task', 'leftMin'], milestone: ['percent', 'leftMin'], done: ['goalMin', 'task'],
  stopped: ['focusedMin'], pat: [], feed: [], motivate: [],
};

const nudge = (over: Partial<Extract<BrainEvent, { kind: 'distracted' }>> = {}): BrainEvent => ({
  kind: 'distracted', target: 'YouTube', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 12, ...over,
});

test('six voices in five languages, with lines for every moment', () => {
  for (const lang of LANGS) {
    const lines = VOICES[lang];
    assert.deepEqual(Object.keys(lines).sort(), ['all', ...VOICE_NAMES].sort(), lang);
    assert.deepEqual(Object.keys(lines.all).sort(), Object.keys(SHARED).sort(), lang);
    for (const voice of VOICE_NAMES) assert.deepEqual(Object.keys(lines[voice]).sort(), Object.keys(OWN).sort(), `${lang}.${voice}`);
  }
});

test('every line fits in the bubble, has only blanks it can fill in, and is said by one voice only', () => {
  const letters = lettersOf('Jersey10.woff2');
  for (const lang of LANGS) {
    const seen = new Map<string, string>();
    for (const [voice, pools] of Object.entries(VOICES[lang])) {
      for (const [pool, lines] of Object.entries(pools as Record<string, string[]>)) {
        const at = `${lang}.${voice}.${pool}`;
        const allowed = { ...SHARED, ...OWN }[pool as SharedPool | VoicePool];
        assert.ok(pool.endsWith('Hello') || lines.length >= 3, `${at}: ${lines.length} lines`);
        for (const line of lines) {
          assert.ok([...line].length <= (lang === 'zh' ? 36 : 72), `${at} is long: ${line}`);
          assert.equal(line, line.trim(), at);
          for (const [, hole] of line.matchAll(/\{(\w*)\}/g)) assert.ok(allowed.includes(hole), `${at}: {${hole}} in ${line}`);
          assert.equal(seen.get(line), undefined, `${at} says the same as ${seen.get(line)}`);
          seen.set(line, at);
          if (lang === 'zh' || lang === 'ar') continue;
          for (const c of line) assert.ok(letters.has(c.codePointAt(0)!) || c === '\u202f', `${at}: the pixel letters have no "${c}"`);
        }
      }
    }
  }
});

test('no pet blames, threatens or counts what was lost', () => {
  // The idea is that it keeps you company with your tasks, not that you owe it anything.
  const mean = {
    en: /\b(streaks?|disappoint\w*|fail\w*|lazy|shame|miss(ed)? you|you lost)\b/i,
    es: /\b(racha|decepci\w*|fracas\w*|vag[oa]s?|vergüenza|te echo de menos|has perdido)\b/i,
    fr: /\b(série de|déçu\w*|échou\w*|échec|paresseu\w*|honte|tu m’as manqué|perdu)\b/i,
    zh: /失望|失败|懒|羞|连续打卡/,
    ar: /(^|[\s«])(خيبة|فشل|كسول|عار)/,
  };
  for (const lang of LANGS) {
    for (const text of [...Object.values(VOICES[lang]).flatMap((pools) => Object.values(pools).flat()), ...Object.values(DICT[lang])]) {
      assert.doesNotMatch(text, mean[lang], lang);
    }
  }
});

test('what it put away is "put away": a Mac hides an app, it does not make its window small', () => {
  const small = { en: /minimi[sz]/i, es: /minimiz/i, fr: /réduit|minimis/i, zh: /最小化/, ar: /صغ/ };
  for (const lang of LANGS) {
    for (const line of VOICES[lang].all.blocked) assert.doesNotMatch(line, small[lang], `${lang}: ${line}`);
  }
});

test('whatever happens it says something finished, in every language and voice', () => {
  const events: BrainEvent[] = [
    nudge(), nudge({ streakNudges: 1 }), nudge({ streakNudges: 2 }), nudge({ visits: 4 }), nudge({ focusedMin: 55 }), nudge({ soft: true }),
    { kind: 'blocked', target: 'Steam', task: 'Report' },
    { kind: 'back', task: 'Report', leftMin: 10 },
    { kind: 'breakOver', task: 'Report', leftMin: 10 },
    { kind: 'pauseReminder', task: 'Report', minutes: 15 },
    { kind: 'milestone', percent: 50, leftMin: 12, task: 'Report' },
    { kind: 'done', task: 'Report', goalMin: 25 },
    { kind: 'motivate' }, { kind: 'motivate', resting: true },
    { kind: 'test', target: 'YouTube', task: 'Report' },
    { kind: 'trayHello' },
  ];
  for (const lang of LANGS) {
    for (const voice of [...VOICE_NAMES, 'a voice of another version', undefined]) {
      for (const event of events) {
        for (const luck of [0, 0.5, 0.999]) {
          const { text } = react(event, lang, { voice }, () => luck);
          assert.ok(text.length > 1, `${lang}.${voice}.${event.kind}`);
          assert.doesNotMatch(text, /[{}]|undefined/, text);
        }
      }
    }
  }
});

test('it never says the same line twice in a row', () => {
  let before = '';
  for (let i = 0; i < 20; i++) {
    const now = pickLine('en', 'sunny', 'working', {}, () => 0);
    assert.notEqual(now, before);
    before = now;
  }
});

test('it insists little by little, and gently if that is the tone', () => {
  const clip = (over: object, tone: 'soft' | 'normal' | 'firm' = 'normal') => react(nudge(over), 'es', { tone }).clip;
  assert.equal(clip({}), 'tap');
  assert.equal(clip({ streakNudges: 1 }), 'point');
  assert.equal(clip({ streakNudges: 2 }), 'upset');
  assert.equal(clip({ streakNudges: 2 }, 'soft'), 'point', 'it is never cross in the gentle tone');
  assert.equal(clip({ visits: 4 }, 'soft'), 'tap', 'nor does it count the visits');
  assert.equal(clip({ focusedMin: 55 }), 'stretch', 'after a long stretch it thinks of a break');
  assert.match(react(nudge({ visits: 4 }), 'zh').text, /4/);
  assert.match(react(nudge({ focusedMin: 55 }), 'ar').text, /55/);
});

test('about something on neither list it asks instead of telling', () => {
  const asked = react(nudge({ soft: true, target: 'Paint' }), 'en');
  assert.equal(asked.kind, 'ask');
  assert.equal(asked.clip, 'curious');
  assert.equal(asked.allowTarget, 'Paint');
});

test('a nudge with no readable name uses the words of the language and offers nothing to allow', () => {
  for (const lang of LANGS) {
    for (const soft of [false, true]) {
      const { text, allowTarget, kind } = react(nudge({ target: ' ', soft, streakNudges: 1 }), lang, {}, () => 0);
      assert.equal(allowTarget, null);
      assert.equal(kind, 'nudge', 'there is nothing to ask about');
      if (lang !== 'en') assert.doesNotMatch(text, /this app/);
    }
  }
});

test('a nudge waits for an answer, but not for ever; good news goes by itself', () => {
  for (const event of [nudge(), nudge({ streakNudges: 2 }), nudge({ visits: 4 }), nudge({ focusedMin: 55 }), nudge({ soft: true })]) {
    assert.equal(react(event, 'en').autoHide, NUDGE_AUTO_HIDE_SEC);
  }
  for (const event of [{ kind: 'back', task: 'x', leftMin: 1 }, { kind: 'motivate' }, { kind: 'done', task: 'x', goalMin: 5 }] as BrainEvent[]) {
    const said = react(event, 'en');
    assert.ok(said.autoHide > 0 && said.autoHide <= 12, event.kind);
    assert.equal(said.offerBreak, false);
    assert.equal(said.allowTarget, null);
  }
});

test('the person\'s own kind words are said as they wrote them', () => {
  const own = (customPhrases: string[]) => react({ kind: 'motivate', customPhrases }, 'en', {}, () => 0).text;
  assert.equal(own(['  Ship it today!  ']), 'Ship it today!');
  assert.equal(own(['']).length > 1, true, 'an empty one is not one');
});

test('who stops before the first minute is not told about 0 minutes, nor about minutes nobody counted', () => {
  for (const lang of LANGS) {
    for (const voice of VOICE_NAMES) {
      for (const vars of [{ focusedMin: 0 }, {}]) {
        for (const at of [0, 0.4, 0.9]) assert.doesNotMatch(pickLine(lang, voice, 'stopped', vars, () => at), /\d|\{|^$/, `${lang}.${voice}`);
      }
    }
    const said = [0, 0.4, 0.9].map((at) => pickLine(lang, 'sunny', 'stopped', { focusedMin: 12 }, () => at));
    assert.ok(said.some((line) => line.includes('12')), `${lang}: with minutes, they count`);
  }
});

test('in Arabic a name keeps its own direction inside the sentence', () => {
  const { text } = react(nudge({ target: 'YouTube' }), 'ar', {}, () => 0);
  assert.ok(text.includes('\u2068YouTube\u2069'), JSON.stringify(text));
  assert.ok(!react(nudge(), 'en', {}, () => 0).text.includes('\u2068'));
});
