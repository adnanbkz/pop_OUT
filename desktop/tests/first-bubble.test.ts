// At sign-in on a busy computer the main window can be ready before the pet's window is. A bubble that
// cannot be shown is only that: everything that comes after it still has to happen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Session } from '../src/shared/types.ts';
import { createSession } from './core.ts';
import { asked, openPage, os } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const MINUTE = 60_000;
const refused = () => {
  throw new Error('overlay window not found');
};
const known = { historyFormat: 2 as const, metMofle: true };
const savedStates = () => os.asked.filter(([name]) => name.startsWith('save_state')).map(([, args]) => JSON.parse(args.json));

test('a strict session picked up at the start gets its network block again, even if the pet cannot speak yet', async (t) => {
  const state = { ...defaultState({ lang: 'en', blockMode: 'strict', motivationIntervalMin: 0 }), ...known };
  const preset = { ...state.settings.presets[0], blockedKeywords: ['youtube.com'] };
  state.settings.presets[0] = preset;
  // Half of its time is done, so it has something to say as soon as it is looked at.
  const session: Session = {
    ...createSession(preset.id, 'Report', 50, NOW - 26 * MINUTE, preset),
    focusedMs: 25 * MINUTE,
    status: 'focus',
    lastTick: NOW - 1000,
    networkBlockOn: true,
  };
  const page = await openPage(t, { now: NOW, state, session, answers: { show_overlay: refused } });
  assert.ok(asked('show_overlay').length > 0, 'it wanted to say something');
  assert.equal(asked('apply_os_shield').length, 1, 'Windows is asked for the block');
  await page.pass(30 * MINUTE);
  assert.equal(page.app.session?.done, true, 'the check got to its end too, and planned the next one');
});

test('a session that reaches its goal is filed even if the pet cannot say so', async (t) => {
  const state = { ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0 }), ...known };
  const page = await openPage(t, { now: NOW, state, answers: { show_overlay: refused } });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 2 });
  await page.pass(3 * MINUTE);
  assert.equal(page.app.session?.done, true);
  assert.equal(page.app.state.history.at(-1)?.sessionsCompleted, 1);
});

test('the first hello is told once it was shown, not once it was tried', async (t) => {
  const state = { ...defaultState({ lang: 'en' }), ...known };
  const atLogin = { launched_at_login: () => true };
  await t.test('refused: the next start tries again', async (t) => {
    const page = await openPage(t, { now: NOW, state, answers: { ...atLogin, show_overlay: refused } });
    assert.equal(asked('show_overlay').length, 1);
    assert.notEqual(page.app.state.trayHelloShown, true);
    assert.ok(savedStates().every((s) => !s.trayHelloShown), 'nor on the disk');
  });
  await t.test('shown: never again', async (t) => {
    const page = await openPage(t, { now: NOW, state, answers: atLogin });
    assert.equal(asked('show_overlay').length, 1);
    assert.equal(page.app.state.trayHelloShown, true);
    assert.equal(savedStates().at(-1)?.trayHelloShown, true);
  });
  await t.test('and somebody who has heard it does not hear it', async (t) => {
    await openPage(t, { now: NOW, state: { ...state, trayHelloShown: true }, answers: atLogin });
    assert.equal(asked('show_overlay').length, 0);
  });
});

test('the pet says that it can hear only when it can', () => {
  const pet = readFileSync(new URL('../src/overlay/overlay.ts', import.meta.url), 'utf8');
  const [waits, ready] = [pet.indexOf('await Promise.all([hearsPet, hearsBubbles, hearsCloses, hearsWalks])'), pet.indexOf("sendOverlayAction('ready')")];
  assert.ok(waits > 0 && waits < ready);
});
