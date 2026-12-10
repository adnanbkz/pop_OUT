import assert from 'node:assert/strict';
import test from 'node:test';
import { react, type BrainEvent } from '../src/shared/brain.ts';
import { detectLang, DICT, isRtl, LANGUAGES } from '../src/shared/i18n.ts';
import type { Lang } from '../src/shared/types.ts';

test('supports the 5 major world languages excluding Hindi with complete translations', () => {
  const codes = LANGUAGES.map((l) => l.code);
  assert.deepEqual(codes, ['en', 'zh', 'es', 'ar', 'fr']);

  const enKeys = Object.keys(DICT.en);
  for (const lang of codes) {
    const table = DICT[lang];
    for (const k of enKeys) {
      const val = table[k as keyof typeof DICT.en];
      assert.equal(typeof val, 'string', `Missing key ${k} in ${lang}`);
      assert.ok(val.trim().length > 0, `Empty key ${k} in ${lang}`);
    }
  }
});

test('detects RTL only for Arabic and maps OS locales accurately', () => {
  assert.equal(isRtl('ar'), true);
  assert.equal(isRtl('en'), false);
  assert.equal(isRtl('zh'), false);
  assert.equal(isRtl('es'), false);
  assert.equal(isRtl('fr'), false);

  assert.equal(detectLang('zh-CN'), 'zh');
  assert.equal(detectLang('es-ES'), 'es');
  assert.equal(detectLang('ar-MA'), 'ar');
  assert.equal(detectLang('fr-FR'), 'fr');
  assert.equal(detectLang('en-US'), 'en');
  assert.equal(detectLang('de-DE'), 'en');
});

test('brain produces valid mood and zero unreplaced placeholders across all 5 languages', () => {
  const langs: Lang[] = ['en', 'zh', 'es', 'ar', 'fr'];
  const events: BrainEvent[] = [
    { kind: 'distracted', target: 'YouTube', task: 'Build app', streakNudges: 0, visits: 1, focusedMin: 12 },
    { kind: 'distracted', target: 'YouTube', task: 'Build app', streakNudges: 1, visits: 1, focusedMin: 12 },
    { kind: 'distracted', target: 'YouTube', task: 'Build app', streakNudges: 0, visits: 4, focusedMin: 12 },
    { kind: 'distracted', target: 'Discord', task: 'Build app', streakNudges: 0, visits: 1, focusedMin: 55 },
    { kind: 'back', task: 'Build app', leftMin: 10 },
    { kind: 'milestone', percent: 50, leftMin: 12, task: 'Build app' },
    { kind: 'done', task: 'Build app', goalMin: 25 },
    { kind: 'test', target: 'YouTube', task: 'Build app' },
  ];

  for (const lang of langs) {
    for (const ev of events) {
      const r = react(ev, lang, () => 0.25);
      assert.ok(r.text.length > 0);
      assert.equal(/\{\w+\}/.test(r.text), false, `Unreplaced token in ${lang}/${ev.kind}: ${r.text}`);
    }
  }

  // Escalation & tiredness rules
  const gentle = react(events[0], 'es', () => 0);
  assert.equal(gentle.mood, 'alert');
  assert.equal(gentle.offerBreak, true);

  const firm = react(events[1], 'es', () => 0);
  assert.equal(firm.mood, 'annoyed');

  const repeat = react(events[2], 'zh', () => 0);
  assert.equal(repeat.mood, 'annoyed');
  assert.ok(repeat.text.includes('4'));

  const tired = react(events[3], 'ar', () => 0);
  assert.equal(tired.mood, 'alert');
  assert.ok(tired.text.includes('55'));
});
