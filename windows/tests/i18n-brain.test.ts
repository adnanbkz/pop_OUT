import assert from 'node:assert/strict';
import test from 'node:test';
import { react, type BrainEvent } from '../src/shared/brain.ts';
import { defaultSettings } from '../src/shared/engine.ts';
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
    { kind: 'breakOver', task: 'Build app', leftMin: 10 },
    { kind: 'trayHello' },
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

test('motivational bubbles support all 5 languages, custom user phrases, and small default pet', () => {
  const defaults = defaultSettings('es');
  assert.equal(defaults.petSize, 'sm');
  assert.equal(defaults.motivationIntervalMin, 15);
  assert.equal(defaults.walkOnDistraction, true);
  assert.deepEqual(defaults.motivationPhrases, []);

  for (const lang of ['en', 'zh', 'es', 'ar', 'fr'] as Lang[]) {
    const r = react({ kind: 'motivate' }, lang, () => 0.1);
    assert.equal(r.mood, 'happy');
    assert.equal(r.offerBreak, false);
    assert.ok(r.autoHide > 0);
    assert.ok(r.text.length > 0);
  }

  const custom = react({ kind: 'motivate', customPhrases: ['  Ship it today!  '] }, 'en', () => 0);
  assert.equal(custom.text, 'Ship it today!');
  assert.equal(custom.mood, 'happy');
});

test('distraction nudges always auto-hide eventually, as a last resort', () => {
  for (const lang of ['en', 'zh', 'es', 'ar', 'fr'] as Lang[]) {
    for (const ev of [
      { kind: 'distracted', target: 'YouTube', task: 'x', streakNudges: 0, visits: 1, focusedMin: 1 },
      { kind: 'distracted', target: 'YouTube', task: 'x', streakNudges: 2, visits: 1, focusedMin: 1 },
      { kind: 'distracted', target: 'YouTube', task: 'x', streakNudges: 0, visits: 4, focusedMin: 1 },
      { kind: 'distracted', target: 'YouTube', task: 'x', streakNudges: 0, visits: 1, focusedMin: 55 },
    ] as BrainEvent[]) {
      const r = react(ev, lang);
      assert.ok(r.autoHide >= 60, `${lang} nudge should stay readable for a while`);
      assert.ok(r.autoHide <= 120, `${lang} nudge must not stay forever`);
    }
  }
});

test("the overlay and radar 'allow' buttons say the same thing, and it says 'session'", () => {
  // Both buttons call allowTargetInSession, which allows the target until the session ends.
  for (const lang of ['en', 'zh', 'es', 'ar', 'fr'] as Lang[]) {
    assert.equal(DICT[lang].allowOnce, DICT[lang].radarAllowOnce, `${lang} labels differ`);
  }
  assert.match(DICT.en.allowOnce, /session/i);
  assert.match(DICT.es.allowOnce, /sesión/);
  assert.match(DICT.fr.allowOnce, /session/);
  assert.match(DICT.ar.allowOnce, /الجلسة/);
  assert.match(DICT.zh.allowOnce, /会话/);
});

test('a nudge with no readable name uses the user language and offers nothing to allow', () => {
  for (const lang of LANGUAGES.map((l) => l.code)) {
    const r = react(
      // A repeat nudge: every language's first two phrases name the target.
      { kind: 'distracted', target: '', task: 'Report', streakNudges: 1, visits: 1, focusedMin: 0 },
      lang,
      () => 0,
    );
    assert.equal(r.allowTarget, null);
    assert.ok(r.text.includes(DICT[lang].thisAppFallback), `${lang}: ${r.text}`);
    assert.doesNotMatch(lang === 'en' ? '' : r.text, /this app/);
  }
});
