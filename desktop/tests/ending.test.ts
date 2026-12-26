// The goal can be reached with the window on any page, the pet hidden and Windows keeping its
// notifications to itself. The window says it, wherever it is, and once.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { DICT, t as say } from '../src/shared/i18n.ts';
import type { Lang } from '../src/shared/types.ts';
import { asked, openPage } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const TASK = 'Report';

async function working(t: TestContext, lang: Lang = 'en') {
  const state = { ...defaultState({ lang, blockMode: 'nudge', motivationIntervalMin: 0, desktopPetEnabled: false }), historyFormat: 2 as const, metMofle: true };
  const page = await openPage(t, { now: NOW, state });
  await page.startSession({ task: TASK, presetId: 'project', goalMin: 2 });
  return {
    ...page,
    question: say(lang, 'finishAsk', { task: TASK }),
    times: (text: string) => page.text('#app').split(text).length - 1,
  };
}

test('whatever page is open, the window says that the time is up', async (t) => {
  const page = await working(t);
  for (const view of ['settings', 'diary', 'pets', 'profiles']) {
    await page.click(`tab:${view}`);
    assert.equal(page.times(page.question), 0, `${view}: not before`);
  }
  await page.click('tab:settings');
  await page.pass(3 * 60_000);
  assert.equal(page.app.session?.done, true);
  assert.equal(asked('show_toast').at(-1)?.tag, 'news', 'Windows took the notification, and nobody knows if it was shown');
  for (const view of ['settings', 'diary', 'pets', 'profiles']) {
    await page.click(`tab:${view}`);
    assert.equal(page.times(page.question), 1, view);
    const strip = page.findAll('.strip').find((el) => el.textContent.includes(page.question));
    assert.equal(strip?.attributes.role, 'status', `${view}: read out like the other strips`);
  }

  await page.click('done');
  assert.equal(page.app.view, 'home');
  assert.equal(page.times(page.question), 1, 'Today asks it already');
  await page.click('notice-x'); // its first achievement
  assert.equal(page.text('#strips'), '');
  await page.click('yes');
  await page.click('tab:settings');
  assert.equal(page.times(page.question), 0, 'answered');
});

test('the small window says it too, instead of "ready"', async (t) => {
  for (const lang of Object.keys(DICT) as Lang[]) {
    await t.test(lang, async (t) => {
      const page = await working(t, lang);
      await page.click('win-');
      assert.equal(page.times(page.question), 0);
      await page.pass(3 * 60_000);
      assert.ok(page.text('#view').includes(page.question), page.text('#view'));
      assert.equal(page.text('#view').includes(say(lang, 'compactReady')), false);
      assert.equal(page.findAll('[role="status"]').filter((el) => el.textContent === page.question).length, 1, 'read out');
      await page.click('big');
      assert.equal(page.times(page.question), 1);
    });
  }
});

test('a block that is still on does not hide it, nor the other way round', async (t) => {
  const page = await working(t);
  await page.click('tab:settings');
  await page.pass(3 * 60_000);
  page.app.shield = { ...page.app.shield, osActive: true };
  await page.click('tab:diary');
  assert.equal(page.times(page.question), 1);
  assert.equal(page.times(say('en', 'shieldLeftover')), 1);
});

test('a session stopped while Windows was being asked if the user is busy says nothing more', async (t) => {
  let answer = (_busy: boolean) => {};
  const state = { ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0 }), historyFormat: 2 as const, metMofle: true };
  const asking = () => new Promise<boolean>((then) => (answer = then));
  const page = await openPage(t, { now: NOW, state, answers: { is_user_busy: asking } });
  await page.startSession({ task: TASK, presetId: 'project', goalMin: 8 });
  // A quarter of the time: good news, and good news asks first.
  while (!asked('is_user_busy').length) await page.pass(1000);
  assert.ok(page.app.session && !page.app.session.done);
  const said = asked('show_overlay').length;
  page.act('stop');
  answer(false);
  await page.pass(1000);
  assert.equal(page.app.ending?.kind, 'stopped');
  assert.equal(asked('show_overlay').length, said);
});

test('stopping says the minutes there were, and does not say that a short session is thrown away', async (t) => {
  for (const [ms, about] of [[90_000, 'endSaved'], [20_000, 'endTooShort']] as const) {
    await t.test(about, async (t) => {
      const page = await working(t);
      await page.pass(ms);
      page.act('stop');
      await page.pass(100);
      const ending = page.app.ending as NonNullable<typeof page.app.ending>;
      assert.equal(ending.focusedMs >= 60_000, about === 'endSaved');
      const bubble = page.text('#say');
      assert.doesNotMatch(bubble, / {2}|\b0 min/, bubble);
      const day = page.app.state.history.at(-1);
      assert.ok(day && day.focusedMs > 0, 'it is in the diary, however short');
      if (about === 'endTooShort') assert.equal(page.times('Less than a minute this time.'), 1);
    });
  }
});

test('the pet evolves with the third day in a row and two hours together, and the window says it once', async (t) => {
  const day = (date: string) => ({ date, focusedMs: 3_600_000, sessionsCompleted: 1, nudges: 0, distractions: {} });
  const base = defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0, petId: 'pip' });
  const state = {
    ...base,
    historyFormat: 2 as const,
    metMofle: true,
    history: [day('2026-12-21'), day('2026-12-22')],
    growth: { pip: { ms: 119 * 60_000, form: 1 as const } },
  };
  const page = await openPage(t, { now: NOW, state });
  await page.startSession({ task: TASK, presetId: 'project', goalMin: 2 });
  await page.pass(3 * 60_000);
  assert.deepEqual(page.app.state.growth, { pip: { ms: 121 * 60_000, form: 2 } });
  const said = say('en', 'petEvolved', { name: 'Pip' });
  assert.ok(page.text('#strips').includes(said));
  await page.click('notice');
  assert.equal(page.app.view, 'pets');
  assert.equal(page.text('#strips').includes(said), false);
  const { feats } = page.app.state;
  assert.deepEqual(feats, { ms: 122 * 60_000, sessions: 3, days: 3, longest: 2 * 60_000, calm: 0, won: ['hour1', 'done1', 'row3', 'pet1'] });
  assert.ok(page.text('#strips').includes(say('en', 'featsWon', { n: 4 })), 'and then the achievements that came with it');
  await page.click('notice');
  assert.equal(page.app.view, 'diary');
  assert.equal(page.text('#strips').includes(say('en', 'featsWon', { n: 4 })), false);
  assert.ok(page.text('#view').includes(say('en', 'featsCount', { n: 4, all: 18 })));
  await page.click('tab:pets');
  assert.ok(page.text('#view').includes(say('en', 'petGrows', { days: 10, time: '10 h' })), 'and what the next form asks for');
});

test('changing pet in the middle of a session leaves each one the minutes it was there', async (t) => {
  const state = { ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0, petId: 'pip' }), metMofle: true };
  const page = await openPage(t, { now: NOW, state });
  await page.startSession({ task: TASK, presetId: 'project', goalMin: 10 });
  await page.pass(4 * 60_000);
  await page.click('tab:pets');
  await page.click('pet:miso');
  await page.click('choose');
  await page.pass(7 * 60_000);
  assert.deepEqual(page.app.state.growth, { pip: { ms: 4 * 60_000, form: 1 }, miso: { ms: 6 * 60_000, form: 1 } });
  assert.equal(page.app.state.together, undefined, 'nothing is left of it');
});

test('the page of the pets opens with the chosen pet in the form it has', async (t) => {
  const base = defaultState({ lang: 'en', petId: 'pip' });
  const page = await openPage(t, { now: NOW, state: { ...base, metMofle: true, growth: { pip: { ms: 0, form: 2 as const } } } });
  await page.click('tab:pets');
  const drawn = page.findAll('.pet').map((el) => el.style.backgroundImage || el.attributes.style || '').join(' ');
  assert.ok(drawn.includes('evolved/pip-2.png'), drawn.slice(0, 300));
  assert.equal(drawn.includes('evolved/evolved'), false);
});

test('deleting the diary takes what the achievements added up, but not the ones won', async (t) => {
  const page = await working(t);
  await page.pass(3 * 60_000);
  assert.deepEqual(page.app.state.feats, { ms: 2 * 60_000, sessions: 1, days: 1, longest: 2 * 60_000, calm: 0, won: ['done1'] });
  assert.ok(page.text('#strips').includes(say('en', 'featWon', { name: say('en', 'feat_done1') })));
  await page.forgetDiary();
  assert.deepEqual(page.app.state.feats, { ms: 0, sessions: 0, days: 0, longest: 0, calm: 0, won: ['done1'] });
});
