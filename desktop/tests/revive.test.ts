// The page of a window can die while pop_OUT goes on, and Rust loads it again (src-tauri/src/revive.rs).
// For the page that is a start like after any cut, but the rest of pop_OUT has not stopped: the window
// kept its size, and Windows may have the network block on.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { t as words } from '../src/shared/i18n.ts';
import { WINDOWS } from '../src/shared/platform.ts';
import type { Session } from '../src/shared/types.ts';
import { createSession, liveFocusedMs, pauseSession } from './core.ts';
import { asked, openPage, os } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const MINUTE = 60_000;
const known = { historyFormat: 2 as const, metMofle: true };
const state = () => ({ ...defaultState({ lang: 'en', blockMode: 'strict', motivationIntervalMin: 0 }), ...known });

/** Ten minutes in, saved half a minute before the page died. */
function session(presetId: string): Session {
  return { ...createSession(presetId, 'Report', 50, NOW - 11 * MINUTE), focusedMs: 10 * MINUTE, status: 'focus', lastTick: NOW - 30_000 };
}

test('the session goes on from its last save, in the small window if it was the small one', async (t) => {
  const saved = state();
  const page = await openPage(t, { now: NOW, state: saved, session: session(saved.lastPresetId), answers: { is_compact: () => true } });
  assert.equal(page.app.compact, true);
  assert.equal(page.find('#app')?.classList.contains('compact'), true);
  assert.equal(asked('set_compact_mode').length, 0, 'the window has not changed');
  const back = page.app.session as Session;
  assert.equal(back.focusedMs, 10 * MINUTE, 'nothing is made up for the time without a page');
  await page.pass(MINUTE);
  const counted = liveFocusedMs(page.app.session as Session, Date.now(), saved.settings.idleMinutes);
  assert.ok(Math.abs(counted - 11 * MINUTE) < 2000, `and it counts again: ${counted}`);
});

test('a break goes on, and ends when it had to', async (t) => {
  const saved = state();
  const focused = { ...session(saved.lastPresetId), lastTick: NOW - 2 * MINUTE };
  const onBreak = pauseSession(focused, 5, NOW - 2 * MINUTE, saved.settings.idleMinutes);
  const page = await openPage(t, { now: NOW, state: saved, session: onBreak });
  assert.equal(page.app.session?.status, 'paused');
  await page.pass(2 * MINUTE);
  assert.equal(page.app.session?.status, 'paused', 'a minute is left');
  await page.pass(2 * MINUTE);
  assert.notEqual(page.app.session?.status, 'paused');
});

test('a network block that is on stays on, and Windows asks nothing', async (t) => {
  const on = { osActive: true, domainsCount: 1, ipsCount: 0, domains: ['youtube.com'], ips: [], expiresAtMs: NOW + 60 * MINUTE, staleRecovery: false, isElevated: false };
  const saved = state();
  const page = await openPage(t, {
    now: NOW,
    state: saved,
    session: { ...session(saved.lastPresetId), networkBlockOn: true },
    answers: { get_shield_status: () => on },
  });
  assert.ok(page.app.session);
  assert.deepEqual([asked('apply_os_shield').length, asked('clear_os_shield').length], [0, 0]);
});

test('in the tray, the window opens before Windows is asked, and nobody says hello', async (t) => {
  const saved = state();
  const preset = { ...saved.settings.presets[0], blockedKeywords: ['youtube.com'] };
  saved.settings.presets[0] = preset;
  const blocked = { ...session(preset.id), presetSnapshot: preset, networkBlockOn: true };
  const page = await openPage(t, { now: NOW, state: saved, session: blocked, answers: { stayed_hidden: () => true } });
  const order = os.asked.map(([command, args]) => args?.action ?? command).filter((name) => ['open-main', 'apply_os_shield'].includes(name));
  assert.deepEqual(order, ['open-main', 'apply_os_shield']);
  assert.notEqual(page.app.state.trayHelloShown, true, 'it was not the sign-in that started it');
});

test('a quiet session is saved each time pop_OUT looks whether somebody is there: a crash takes no more than that', async (t) => {
  const saved = state();
  const page = await openPage(t, { now: NOW, state: saved, session: session(saved.lastPresetId) });
  let [without, longest] = [0, 0];
  for (let minute = 0; minute < 30; minute += 1) {
    const saves = asked('save_session').length;
    await page.pass(MINUTE);
    without = asked('save_session').length > saves ? 0 : without + 1;
    longest = Math.max(longest, without);
  }
  assert.ok(longest <= saved.settings.idleMinutes, `${longest} minutes without saving`);
});

test('a session that was already in the diary is not counted twice', async (t) => {
  const saved = state();
  const done = session(saved.lastPresetId);
  const page = await openPage(t, { now: NOW, state: { ...saved, lastBankedSessionStart: done.startedAt }, session: done });
  assert.equal(page.app.session, null);
  assert.deepEqual(page.app.state.history, []);
});

test('a pet that cannot be mended stays in the window, which says why', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.tell('platform-changed', { ...WINDOWS, floatingPet: false, petFailed: true });
  assert.ok(page.text('#strips').includes(words('en', 'petFailed')));
  assert.equal(asked('sync_desktop_pet').at(-1).state.visible, false);
  await page.click('tab:settings');
  const settings = page.text('#view');
  assert.ok(settings.includes(words('en', 'petFailed')) && !settings.includes(words('en', 'petStays')), 'it is not the desktop that forbids it');
  // Told once: the next change of the system is about something else.
  await page.click('notice-x');
  await page.tell('platform-changed', { ...WINDOWS, floatingPet: false, petFailed: true, notices: false });
  assert.ok(!page.text('#strips').includes(words('en', 'petFailed')));
});

test('a pet given up while no page could hear is said by the next page', async (t) => {
  const saved = state();
  const gone = { ...WINDOWS, floatingPet: false, petFailed: true };
  // Before the page asks, or between its first question and the moment it begins to listen.
  for (const answers of [[gone], [WINDOWS, gone]]) {
    const info = () => (answers.length > 1 ? answers.shift() : answers[0]);
    const page = await openPage(t, { now: NOW, state: saved, session: session(saved.lastPresetId), answers: { platform_info: info } });
    assert.ok(page.app.session, 'the session goes on');
    assert.ok(page.text('#strips').includes(words('en', 'petFailed')), 'and it says where the pet is');
    t.mock.timers.reset();
  }
});

test('but not over what the person has to know about their own data', async (t) => {
  const saved = state();
  const gone = { ...WINDOWS, floatingPet: false, petFailed: true };
  for (const answers of [[gone], [WINDOWS, gone], [WINDOWS]]) {
    const info = () => (answers.length > 1 ? answers.shift() : answers[0]);
    const load = () => ({ json: JSON.stringify(saved), recovery: 'restored' });
    const page = await openPage(t, { now: NOW, state: saved, session: null, answers: { platform_info: info, load_state: load } });
    await page.tell('platform-changed', gone);
    assert.ok(page.text('#strips').includes(words('en', 'stateRestored')));
    await page.click('tab:settings');
    assert.ok(page.text('#view').includes(words('en', 'petFailed')), 'and Settings says the other thing');
    t.mock.timers.reset();
  }
});

test('Tauri never loads a dead page by itself on a Mac: it would do it for ever', () => {
  const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.match(rust, /#\[cfg\(target_os = "macos"\)\]\n\s+let builder = builder\.on_web_content_process_terminate\(/);
  assert.match(rust, /#\[cfg\(not\(target_os = "macos"\)\)\]\n\s+platform::watch_pages\(/, 'and the other two are watched');
});
