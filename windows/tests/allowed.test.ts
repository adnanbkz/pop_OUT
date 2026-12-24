// "It's for the task", pressed when the app has already put the window away. The work is in front then,
// so nothing else changes that would write the session down.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActiveWindow, Session } from '../src/shared/types.ts';
import { asked, openPage } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const front = (processName: string, windowTitle: string): ActiveWindow =>
  ({ processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 });
const work = front('Code.exe', 'main.rs - Visual Studio Code');
const youTube = front('chrome.exe', 'A video - YouTube - Google Chrome');

test('what is let in for this session is saved at once, also with its window already put away', async (t) => {
  let now = work;
  const state = { ...defaultState({ lang: 'en', blockMode: 'shield', motivationIntervalMin: 0 }), historyFormat: 2 as const, metMofle: true };
  const page = await openPage(t, {
    now: NOW,
    state,
    answers: { get_active_window: () => now, enforce_window_shield: () => true },
  });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  for (const win of [youTube, work]) {
    now = win;
    await page.tell('win-active-changed', win);
    await page.pass(2000);
  }
  assert.equal(asked('enforce_window_shield').length, 1, 'YouTube was put away');
  assert.equal(page.app.session?.status, 'focus');

  await page.tell('overlay-action', { action: 'allow-once', target: 'YouTube' });
  assert.deepEqual(page.app.session?.tempAllowed, ['YouTube']);
  const saved = JSON.parse(asked('save_session').at(-1)?.json) as Session;
  assert.deepEqual(saved.tempAllowed, ['YouTube'], 'a crash before the next save would forget it');
});
