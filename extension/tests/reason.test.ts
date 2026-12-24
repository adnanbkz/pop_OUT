// EXT-U5: the popup said "Waiting", "Off track" or "Away" with no reason, which read as a
// status that was stuck or lying. Now a short line says why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const { clock, statusReason } = await loadSource<typeof import('../src/shared/reason.ts')>('src/shared/reason.ts');
const { newSession, FOREVER } = await loadSource<typeof import('../src/shared/engine.ts')>('src/shared/engine.ts');
const { defaultSettings } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');

const T0 = 1_700_000_000_000;
const settings = { ...defaultSettings(), lang: 'en' as const };
const es = { ...settings, lang: 'es' as const };
const project = settings.presets.find((p) => p.id === 'project')!;
const session = (change: object) => ({ ...newSession({ task: 'Essay', goalMin: 25 }, project, T0), ...change });

test('off track names the site, and tells one that distracts from one nobody named', () => {
  const s = session({ status: 'distracted', currentHost: 'youtube.com' });
  assert.equal(statusReason(s, settings, '', T0), 'You are on youtube.com');
  assert.equal(statusReason(s, es, '', T0), 'Estás en youtube.com');
  assert.equal(statusReason({ ...s, asking: true }, settings, '', T0), 'youtube.com is on neither of your lists');
  assert.equal(statusReason({ ...s, currentHost: '' }, settings, '', T0), 'This page doesn’t go with the task');
});

test('waiting tells a new tab from a local file', () => {
  const s = session({ status: 'neutral' });
  assert.equal(statusReason(s, settings, 'chrome://newtab/', T0), 'New tab or browser page: the clock waits');
  assert.match(statusReason(s, settings, 'file:///Users/me/notes.pdf', T0), /^Local file/);
});

test('away says how long it waits, from the setting and the length of the session', () => {
  assert.equal(statusReason(session({ status: 'idle' }), { ...settings, idleMinutes: 3 }, '', T0), 'No activity for 3 min');
  assert.equal(statusReason(session({ status: 'idle', goalMin: 5 }), settings, '', T0), 'No activity for 2 min', 'two and a half');
  assert.equal(statusReason(session({ status: 'idle', goalMin: 1 }), settings, '', T0), 'No activity for 1 min');
});

test('a break counts down; a plain pause waits for you', () => {
  const brk = session({ status: 'paused', pausedUntil: T0 + 3 * 60_000 + 12_000 });
  assert.equal(statusReason(brk, settings, '', T0), 'Break: 03:12 left');
  assert.equal(statusReason(brk, es, '', T0 + 60_000), 'Descanso: quedan 02:12');
  assert.equal(statusReason(session({ status: 'paused', pausedUntil: FOREVER }), settings, '', T0), 'Paused until you carry on');
});

test('on track says so; a finished session needs no reason', () => {
  assert.equal(statusReason(session({ status: 'focus' }), settings, '', T0), 'On track');
  assert.equal(statusReason(session({ status: 'distracted', done: true }), settings, '', T0), '');
});

test('clock formats minutes and hours, never negative', () => {
  assert.equal(clock(65_000), '01:05');
  assert.equal(clock(3_725_000), '1:02:05');
  assert.equal(clock(-5), '00:00');
});
