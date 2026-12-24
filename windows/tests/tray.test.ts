// The menu by the clock is what somebody uses with the window closed: what it offers has to be true.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { asked, code, openPage } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const MINUTE = 60_000;

async function working(t: TestContext, goalMin: number) {
  const state = { ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0 }), historyFormat: 2 as const, metMofle: true };
  const page = await openPage(t, { now: NOW, state });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin });
  return { ...page, switchWindow: () => page.tell('win-active-changed', code), tray: () => asked('update_tray').at(-1) };
}

test('a break that ends by itself, just after another change, gives the menu its Pause back', async (t) => {
  const page = await working(t, 50);
  await page.pass(MINUTE);
  page.act('break5');
  assert.equal(page.tray().isPaused, true);
  await page.pass(5 * MINUTE - 10_000);
  await page.switchWindow();
  assert.equal(page.tray().isPaused, true);
  await page.pass(10_000);
  assert.notEqual(page.app.session?.status, 'paused', 'the break is over');
  assert.equal(page.tray().isPaused, false);
});

test('a session that reaches its goal, just after another change, takes Pause and Stop off the menu', async (t) => {
  const page = await working(t, 2);
  await page.pass(2 * MINUTE - 10_000);
  await page.switchWindow();
  assert.equal(page.tray().hasSession, true);
  await page.pass(15_000);
  assert.equal(page.app.session?.done, true);
  assert.equal(page.tray().hasSession, false);
});

test('with nothing new to offer, the minutes wait: ten changes of window are not ten updates', async (t) => {
  const page = await working(t, 50);
  await page.pass(MINUTE);
  await page.switchWindow();
  const before = asked('update_tray').length;
  for (let i = 0; i < 10; i += 1) {
    await page.pass(1000);
    await page.switchWindow();
  }
  assert.equal(asked('update_tray').length, before);
});

test('in Arabic the page marks where a name begins and ends; the tray gets it without marks', async (t) => {
  const state = {
    ...defaultState({ lang: 'ar', blockMode: 'nudge', motivationIntervalMin: 0 }), historyFormat: 2 as const, metMofle: true,
    recentTasks: [{ task: 'Report', presetId: 'project', goalMin: 25 }],
  };
  const page = await openPage(t, { now: NOW, state });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  assert.match(page.text('#view'), /\u2068/);
  const sent = JSON.stringify(asked('update_tray'));
  assert.ok(sent.includes('Report'), sent);
  assert.doesNotMatch(sent, /[\u2066-\u2069]/);
});
