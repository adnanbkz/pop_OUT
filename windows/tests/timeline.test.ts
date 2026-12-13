import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, defaultSettings, evaluateTick, pauseSession, restoreSession, resumeSession, sessionForDisk } from '../src/shared/engine.ts';
import { addToTimeline, cleanTimeline, recapOf, TIMELINE_LIMIT, topDetour, type Segment } from '../src/shared/timeline.ts';
import type { ActiveWindow, Status } from '../src/shared/types.ts';

const t0 = 1_700_000_000_000;
const code = (idleSeconds = 0): ActiveWindow => ({
  processName: 'Code.exe',
  windowTitle: 'main.rs - Visual Studio Code',
  exePath: '',
  isSelf: false,
  idleSeconds,
  timestamp: 0,
});
const discord: ActiveWindow = { ...code(), processName: 'Discord.exe', windowTitle: '#general - Discord' };

test('a 5-minute break that runs out says "break\'s over" once, only to someone at the PC', () => {
  const settings = defaultSettings('en');
  let s = evaluateTick(createSession('project', 'Report', 25, t0), settings, code(), t0).session;
  s = evaluateTick(s, settings, code(), t0 + 60_000).session;
  s = pauseSession(s, 5, t0 + 60_000);
  const end = t0 + 60_000 + 5 * 60_000;

  let out = evaluateTick(s, settings, code(), end - 1);
  assert.deepEqual(out.events, [], 'not before the end');

  out = evaluateTick(s, settings, code(), end);
  assert.deepEqual(out.events, [{ kind: 'breakOver', task: 'Report', leftMin: 24 }]);
  const again = evaluateTick(out.session, settings, code(), end + 5_000);
  assert.deepEqual(again.events, [], 'once');

  out = evaluateTick(s, settings, discord, end);
  assert.deepEqual(out.events.map((e) => e.kind), ['breakOver'], 'also when the break ends on a detour');

  out = evaluateTick(s, settings, code(400), end);
  assert.deepEqual(out.events, [], 'nobody at the PC');

  out = evaluateTick(s, settings, code(), end + 3 * 3_600_000);
  assert.deepEqual(out.events, [], 'the PC slept through it: stale');

  const resumed = resumeSession(s, t0 + 120_000);
  assert.deepEqual(evaluateTick(resumed, settings, code(), end).events, [], 'ended early by hand: nothing to say');
});

test('a break taken from a nudge ends with "welcome back", not both', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 5 };
  let s = createSession('project', 'Report', 25, t0);
  s = evaluateTick(s, settings, discord, t0).session;
  s = evaluateTick(s, settings, discord, t0 + 6_000).session;
  s = pauseSession(s, 5, t0 + 7_000);
  const out = evaluateTick(s, settings, code(), t0 + 7_000 + 5 * 60_000);
  assert.deepEqual(out.events.map((e) => e.kind), ['back']);
});

test('the session records how it went, stretch by stretch', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 600 };
  let s = createSession('project', 'Report', 25, t0);
  s = evaluateTick(s, settings, code(), t0).session;
  s = evaluateTick(s, settings, code(), t0 + 120_000).session; // 2 min focus
  s = evaluateTick(s, settings, discord, t0 + 180_000).session; // 1 more min focus, then off track
  s = evaluateTick(s, settings, code(), t0 + 240_000).session; // 1 min off track
  s = pauseSession(s, null, t0 + 300_000); // 1 min focus
  s = resumeSession(s, t0 + 420_000); // 2 min break
  s = evaluateTick(s, settings, code(), t0 + 420_000).session;
  s = evaluateTick(s, settings, code(400), t0 + 900_000).session; // 8 min, 6:40 of it without input
  assert.deepEqual(s.timeline, [
    ['focus', 180_000],
    ['distracted', 60_000],
    ['focus', 60_000],
    ['paused', 120_000],
    ['neutral', 0],
    ['focus', 80_000],
    ['idle', 400_000],
  ].filter(([, ms]) => (ms as number) > 0));

  const recap = recapOf(s.timeline);
  assert.ok(recap);
  assert.deepEqual(recap.parts.map((p) => p.kind), ['focus', 'drift', 'focus', 'away', 'focus', 'away']);
  assert.equal(recap.focusPct + recap.driftPct + recap.awayPct, 100);
  assert.equal(recap.driftPct, 7);

  // Kept across a restart (no titles in it), and cleaned on load.
  const disk = JSON.parse(JSON.stringify(sessionForDisk(s)));
  const restored = restoreSession(disk, t0 + 901_000).session;
  assert.deepEqual(restored?.timeline, s.timeline);
  assert.deepEqual(restoreSession({ ...disk, timeline: [['focus', 'x'], ['hacked', 5], ['idle', 1000]] }, t0 + 901_000).session?.timeline, [
    ['idle', 1000],
  ]);
});

test('slivers too thin to see join their neighbour on the bar', () => {
  const recap = recapOf([
    ['neutral', 100],
    ['focus', 600_000],
    ['distracted', 1_000],
    ['focus', 600_000],
    ['idle', 120_000],
  ]);
  assert.deepEqual(
    recap?.parts.map((p) => p.kind),
    ['focus', 'away'],
  );
  assert.equal(recap?.parts.reduce((sum, p) => sum + p.ms, 0), 1_321_100, 'nothing is lost');
  assert.equal(recap?.driftPct, 0);
});

test('a long, choppy session keeps at most TIMELINE_LIMIT stretches and its total length', () => {
  let tl: Segment[] = [];
  const statuses: Status[] = ['focus', 'distracted'];
  let total = 0;
  for (let i = 0; i < 1000; i++) {
    const ms = i % 2 === 0 ? 50_000 : 10_000;
    total += ms;
    tl = addToTimeline(tl, statuses[i % 2], ms);
  }
  assert.ok(tl.length <= TIMELINE_LIMIT);
  assert.equal(tl.reduce((sum, [, ms]) => sum + ms, 0), total);
  assert.equal(addToTimeline([['focus', 5]], 'focus', 0).length, 1, 'empty stretches are ignored');
  assert.equal(recapOf([]), null);
  assert.deepEqual(cleanTimeline('nope'), []);
});

test('the main detour of the session', () => {
  assert.equal(topDetour({ YouTube: 2, Discord: 5, Reddit: 1 }), 'Discord');
  assert.equal(topDetour({}), null);
});
