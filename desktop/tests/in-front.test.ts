// Which window is in front reaches the page in two ways: the system says it by itself, and answers when it
// is asked. The two can cross on their way, and the page has to end with what is true now.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActiveWindow, Session } from '../src/shared/types.ts';
import { createSession } from './core.ts';
import { asked, code, openPage, tell } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const MINUTE = 60_000;
const video: ActiveWindow = { ...code, processName: 'chrome.exe', windowTitle: 'lofi beats - YouTube - Google Chrome' };
const state = { ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0 }), historyFormat: 2 as const, metMofle: true };

/** A system with one window in front. `crossing` happens once, between its answer and the page hearing it. */
function system(front: ActiveWindow) {
  const os = {
    front,
    crossing: null as (() => void) | null,
    /** Another window comes to the front, and the system says so. */
    goTo(next: ActiveWindow) {
      os.front = next;
      void tell('win-active-changed', next);
    },
    answers: {
      get_active_window: () => {
        const answer = os.front;
        const now = os.crossing;
        os.crossing = null;
        now?.();
        return answer;
      },
    },
  };
  return os;
}

test('a window that comes to the front while the page waits for an answer is not forgotten', async (t) => {
  await t.test('as a session starts', async (t) => {
    const os = system(code);
    const page = await openPage(t, { now: NOW, state, answers: os.answers });
    os.crossing = () => os.goTo(video);
    await page.startSession({ task: 'Report', presetId: 'project', goalMin: 60 });
    assert.equal(page.app.latestWindow?.processName, 'chrome.exe', 'the system will not say it again');
    assert.equal(page.app.session?.status, 'distracted');
    await page.endSession('stopped');
  });
  await t.test('as pop_OUT opens with a session', async (t) => {
    const os = system(code);
    os.crossing = () => os.goTo(video);
    const preset = state.settings.presets[0];
    const session: Session = { ...createSession(preset.id, 'Report', 60, NOW - MINUTE, preset), status: 'focus', lastTick: NOW - 1000 };
    const page = await openPage(t, { now: NOW, state, session, answers: os.answers });
    assert.equal(page.app.latestWindow?.processName, 'chrome.exe');
    assert.equal(page.app.session?.status, 'distracted');
    await page.endSession('stopped');
  });
  await t.test('as it looks whether somebody is there', async (t) => {
    const os = system(code);
    const page = await openPage(t, { now: NOW, state, answers: os.answers });
    await page.startSession({ task: 'Report', presetId: 'project', goalMin: 60 });
    assert.equal(page.app.session?.status, 'focus');
    os.crossing = () => os.goTo(video);
    await page.check(false, true);
    assert.equal(page.app.latestWindow?.processName, 'chrome.exe');
    assert.equal(page.app.session?.status, 'distracted');
    await page.endSession('stopped');
  });
});

test('nor does old news that comes late hide the answer', async (t) => {
  const os = system(code);
  const page = await openPage(t, { now: NOW, state, answers: os.answers });
  // The video was in front before the page asked. The work is there now, and the system has just said so
  // with its answer: on Windows it will not say it again.
  os.crossing = () => void tell('win-active-changed', video);
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 60 });
  assert.equal(page.app.latestWindow?.processName, 'Code.exe');
  assert.equal(page.app.session?.status, 'focus');
  await page.endSession('stopped');
});

test('when nothing crosses it is asked only once', async (t) => {
  const os = system(code);
  const page = await openPage(t, { now: NOW, state, answers: os.answers });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 60 });
  assert.equal(asked('get_active_window').length, 1);
  await page.endSession('stopped');
});
