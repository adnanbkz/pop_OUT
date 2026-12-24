// Unit tests for the timer rules in src/shared/engine.ts: plain functions, a number for a clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

type Engine = typeof import('../src/shared/engine.ts');
const { creditableMs, decideStatus, isWorkUrl, newSession, nextCheckAt, nudgeStep, pause, remindStep, rulesFor, step, withAllowed, alarmPlan, FOREVER } =
  await loadSource<Engine>('src/shared/engine.ts');
const { defaultSettings } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');

const MIN = 60_000;
const T0 = 1_700_000_000_000;
const settings = defaultSettings();
const project = settings.presets.find((p) => p.id === 'project')!;
/** A profile with these sites and nothing else. */
const only = (sites: string[], countOutsideBrowser = false) => ({ sites, blocked: [] as string[], askUnlisted: true, countOutsideBrowser });
const onGithub = { url: 'https://github.com/x', windowFocused: true, idle: false };
const onYoutube = { url: 'https://youtube.com/', windowFocused: true, idle: false };
const onNewTab = { url: 'chrome://newtab/', windowFocused: true, idle: false };

function focusedSession(goalMin = 25) {
  return step(newSession({ task: 'Essay', goalMin }, project, T0), settings, onGithub, T0).session;
}

test('a new session starts focused on an allowed site, with a check due', () => {
  const s = focusedSession();
  assert.equal(s.status, 'focus');
  assert.equal(s.checkAt, T0 + MIN, 'next minute of the badge');
  assert.equal(s.nudgeAt, null);
  assert.deepEqual(s.preset, { sites: project.sites, blocked: project.blocked, askUnlisted: true, countOutsideBrowser: true });
});

test('time between checks is credited exactly', () => {
  const s = focusedSession();
  assert.equal(creditableMs(s, T0 + 45_000), 45_000);
  assert.equal(step(s, settings, onGithub, T0 + 45_000).session.focusedMs, 45_000);
});

test('a gap far past the due check is a sleep: only the time until the check counts', () => {
  const s = focusedSession(); // check due at T0 + 1 min
  assert.equal(creditableMs(s, T0 + 80_000), 80_000, 'a late alarm on a busy machine still counts');
  assert.equal(creditableMs(s, T0 + 3 * 60 * MIN), MIN, 'three hours asleep do not');
});

test('a short check gets the browser minimum before it is called a sleep', () => {
  const s = { ...focusedSession(), checkAt: T0 + 5_000 };
  assert.equal(creditableMs(s, T0 + 30_000), 30_000);
  assert.equal(creditableMs(s, T0 + 10 * MIN), 5_000);
});

test('sessions saved without checkAt (older versions) are capped too', () => {
  const s = { ...focusedSession(), checkAt: undefined };
  assert.equal(creditableMs(s, T0 + 5 * 60 * MIN), MIN);
});

test('nothing is credited outside focus', () => {
  const s = step(focusedSession(), settings, onYoutube, T0).session;
  assert.equal(creditableMs(s, T0 + 10 * MIN), 0);
});

test('checks land on the badge minute, the milestones and the goal', () => {
  const s = { ...focusedSession(20), focusedMs: 4.5 * MIN, lastTick: T0 };
  assert.equal(nextCheckAt(s, T0), T0 + 30_000, 'the 25 % milestone at 5 min');
  assert.equal(nextCheckAt({ ...s, focusedMs: 5 * MIN }, T0), T0 + MIN, 'then the next minute');
  assert.equal(nextCheckAt({ ...s, focusedMs: 19 * MIN + 10_000 }, T0), T0 + 50_000, 'straight to the goal in the last minute');
  assert.equal(nextCheckAt({ ...s, status: 'distracted' }, T0), null, 'no check unless focused');
  assert.equal(nextCheckAt({ ...s, done: true }, T0), null);
});

test('the goal completes exactly when the check rings', () => {
  let s = focusedSession(1);
  s = step(s, settings, onGithub, s.checkAt!).session;
  assert.equal(s.done, true);
  assert.equal(s.focusedMs, MIN);
  assert.deepEqual(alarmPlan(s), { check: null, nudge: null, 'break-end': null, 'pause-reminder': null });
});

test('the first distraction arms one nudge after the grace period', () => {
  const s = step(focusedSession(), settings, onYoutube, T0 + 1_000).session;
  assert.equal(s.status, 'distracted');
  assert.equal(s.nudgeAt, T0 + 31_000);
  assert.equal(s.checkAt, null);
  assert.deepEqual(s.distractions, { 'youtube.com': 1 });
});

test('a grace setting under 30 s still waits 30 s (browsers ring no sooner)', () => {
  const quick = { ...settings, graceSeconds: 5 };
  const s = step(focusedSession(), quick, onYoutube, T0).session;
  assert.equal(s.nudgeAt, T0 + 30_000);
});

test('a page of neither list gets twice the time; reaching one that distracts takes the rest away', () => {
  const onBlog = { ...onYoutube, url: 'https://a-blog.example/' };
  const blog = step(focusedSession(), settings, onBlog, T0).session;
  assert.equal(blog.nudgeAt, T0 + 60_000);
  assert.equal(step(blog, settings, onYoutube, T0 + 5_000).session.nudgeAt, T0 + 35_000, 'never sooner than a browser can ring');
  const slow = { ...settings, graceSeconds: 120 };
  const later = step(focusedSession(), slow, onBlog, T0).session;
  assert.equal(later.nudgeAt, T0 + 240_000);
  assert.equal(step(later, slow, onYoutube, T0 + 20_000).session.nudgeAt, T0 + 120_000, 'counted from when the detour began');
  assert.equal(step(later, slow, onYoutube, T0 + 230_000).session.nudgeAt, T0 + 240_000, 'and never later than it was');
  const first = step(focusedSession(), slow, onYoutube, T0).session;
  assert.equal(step(first, slow, onBlog, T0 + 20_000).session.nudgeAt, T0 + 120_000, 'leaving it for a blog wins no time');
});

test('another distracting site or a new tab keeps the pending nudge', () => {
  let s = step(focusedSession(), settings, onYoutube, T0).session;
  s = step(s, settings, { ...onYoutube, url: 'https://reddit.com/' }, T0 + 10_000).session;
  assert.equal(s.nudgeAt, T0 + 30_000);
  s = step(s, settings, onNewTab, T0 + 15_000).session;
  assert.equal(s.status, 'neutral');
  assert.equal(s.nudgeAt, T0 + 30_000);
  s = step(s, settings, onYoutube, T0 + 20_000).session;
  assert.equal(s.nudgeAt, T0 + 30_000);
  assert.deepEqual(s.distractions, { 'youtube.com': 2, 'reddit.com': 1 });
});

test('the nudge only fires when due and while still distracted', () => {
  let s = step(focusedSession(), settings, onYoutube, T0).session;
  assert.equal(nudgeStep(s, T0 + 10_000).pop, null, 'too early');
  const first = nudgeStep(s, T0 + 30_000);
  assert.equal(first.pop?.kind, 'distracted');
  assert.equal(first.session.streakNudges, 1);
  assert.equal(first.session.nudgeAt, T0 + 30_000 + 2 * MIN, 'again in 2 minutes');

  s = step(first.session, settings, onNewTab, T0 + 40_000).session;
  const none = nudgeStep(s, T0 + 30_000 + 2 * MIN);
  assert.equal(none.pop, null);
  assert.equal(none.session.nudgeAt, null);
  assert.equal(none.session.streakNudges, 1, 'kept, so coming back still gets a welcome');
});

test('coming back after a nudge says welcome back once, and twenty seconds of work end the streak', () => {
  let s = step(focusedSession(), settings, onYoutube, T0).session;
  s = nudgeStep(s, T0 + 30_000).session;
  const back = step(s, settings, onGithub, T0 + 40_000);
  assert.deepEqual(back.pops.map((p) => p.kind), ['back']);
  assert.equal(back.session.comebacks, 1);

  const blink = step(back.session, settings, onYoutube, T0 + 41_000).session;
  assert.equal(blink.streakNudges, 1, 'one second of work is not coming back');
  assert.equal(blink.nudgeAt, T0 + 30_000 + 2 * MIN, 'the next reminder is where it was');
  const again = step(blink, settings, onGithub, T0 + 45_000);
  assert.deepEqual([again.pops, again.session.comebacks], [[], 1], 'and it is not welcomed twice');

  const worked = step(back.session, settings, onYoutube, T0 + 60_000).session;
  assert.equal(worked.streakNudges, 0);
  assert.equal(worked.nudgeAt, T0 + 90_000, 'all the time before the first reminder');
});

test('a session of an older version saved in the middle of a detour goes on, and is still welcomed back', async () => {
  const { cleanSession } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');
  const { driftMs, workMs, listed, nudgedAt, welcome, ...rest } = nudgeStep(step(focusedSession(), settings, onYoutube, T0).session, T0 + 30_000).session;
  const old = cleanSession({ ...rest, strayAt: T0 }, T0 + 40_000)!;
  assert.equal(old.streakNudges, 1);
  const still = step(old, settings, onYoutube, T0 + 40_000).session;
  assert.equal(still.nudgeAt, T0 + 30_000 + 2 * MIN, 'the next reminder is still when it was going to be');
  assert.deepEqual(step(old, settings, onGithub, T0 + 50_000).pops.map((p) => p.kind), ['back']);
  const saved = JSON.parse(JSON.stringify(still));
  assert.deepEqual(cleanSession(saved, T0 + 40_000), { ...saved, allowed: [], remindAt: null, focusByDay: {} }, 'nothing of the detour is lost on the way to the disk');
});

test('reaching the goal leaves nothing of a detour behind', () => {
  let s = step(focusedSession(1), settings, onGithub, T0 + 50_000).session;
  s = step(s, settings, onYoutube, T0 + 50_000).session;
  s = nudgeStep(step(s, settings, onYoutube, T0 + 80_000).session, T0 + 80_000).session;
  s = step(s, settings, onGithub, T0 + 90_000).session;
  s = step(s, settings, onGithub, T0 + 100_000).session;
  assert.equal(s.done, true);
  assert.deepEqual([s.driftMs, s.nudgedAt, s.listed, s.nudgeAt, s.streakNudges], [undefined, undefined, undefined, null, 0]);
});

test('the time the pet says is time off task: not a new tab, not work in the middle, not the hours asleep', () => {
  const away = (s: ReturnType<typeof focusedSession>, at: number) => {
    const { pop } = nudgeStep(s, at);
    return pop?.kind === 'distracted' ? pop.awayMs : null;
  };
  const slow = { ...settings, graceSeconds: 120 };
  let s = step(focusedSession(), slow, onYoutube, T0).session;
  s = step(s, slow, onNewTab, T0 + 20_000).session;
  s = step(s, slow, onYoutube, T0 + 50_000).session;
  s = step(s, slow, onGithub, T0 + 60_000).session;
  s = step(s, slow, onYoutube, T0 + 65_000).session;
  assert.equal(s.nudgeAt, T0 + 155_000);
  s = step(s, slow, onYoutube, T0 + 155_000).session;
  assert.equal(away(s, T0 + 155_000), 120_000);

  const night = 8 * 60 * MIN;
  s = step(focusedSession(), settings, onYoutube, T0).session;
  s = step(s, settings, onYoutube, T0 + night).session;
  assert.equal(away(s, T0 + night), 30_000);
  s = step(s, settings, onYoutube, T0 + night + 100).session;
  assert.equal(away(s, T0 + night + 100), 30_000, 'also when something happens before the late alarm rings');
});

test('pausing banks focus first and stops all checks', () => {
  const s = focusedSession();
  const paused = step({ ...s, pausedUntil: FOREVER }, settings, onGithub, T0 + 20_000).session;
  assert.equal(paused.status, 'paused');
  assert.equal(paused.focusedMs, 20_000);
  assert.deepEqual(alarmPlan(paused), { check: null, nudge: null, 'break-end': null, 'pause-reminder': null });
  const brk = step({ ...s, pausedUntil: T0 + 5 * MIN }, settings, onGithub, T0).session;
  assert.equal(alarmPlan(brk)['break-end'], T0 + 5 * MIN);
});

test('a step that changes nothing leaves the session identical', () => {
  const paused = step({ ...focusedSession(), pausedUntil: FOREVER }, settings, onGithub, T0).session;
  const later = step(paused, settings, onYoutube, T0 + 60 * MIN).session;
  assert.deepEqual(later, paused);
});

test('a deleted preset falls back to the copy taken at start', () => {
  const s = focusedSession();
  const without = { ...settings, presets: settings.presets.filter((p) => p.id !== 'project') };
  assert.deepEqual(rulesFor(s, without), s.preset);
  assert.equal(decideStatus(s, rulesFor(s, without), onGithub, T0), 'focus');
  assert.equal(decideStatus({ ...s, preset: undefined }, rulesFor({ ...s, preset: undefined }, without), onGithub, T0), 'neutral');
});

test('local files: neutral unless their folder is allowed', () => {
  const s = focusedSession();
  const pdf = { url: 'file:///Users/me/Study/ch3.pdf', windowFocused: true, idle: false };
  assert.equal(decideStatus(s, only(['github.com']), pdf, T0), 'neutral');
  assert.equal(decideStatus(s, only(['file:///Users/me/Study']), pdf, T0), 'focus');
});

test('the browser in the background counts only if the preset says so', () => {
  const s = focusedSession();
  const away = { ...onYoutube, windowFocused: false };
  assert.equal(decideStatus(s, only([], true), away, T0), 'focus');
  assert.equal(decideStatus(s, only([]), away, T0), 'neutral');
  assert.equal(decideStatus(s, only([], true), { ...away, idle: true }, T0), 'idle');
});

// EXT-08: the site names only live as long as the session.
test('the finished session keeps no site names', () => {
  let s = step(focusedSession(1), settings, onYoutube, T0 + 1_000).session;
  s = step(s, settings, onGithub, T0 + 2_000).session;
  assert.deepEqual(s.distractions, { 'youtube.com': 1 });
  s = step(s, settings, onYoutube, s.checkAt!).session;
  assert.equal(s.done, true);
  assert.deepEqual(s.distractions, {});
  assert.equal(s.currentHost, '');
});

// EXT-U2: "Take me back" must lead to a tab that still shows the work.
test('the work tab is remembered while you work in it, and forgotten when it moves on', () => {
  const work = { ...onGithub, tabId: 7 };
  let s = step(newSession({ task: 'Essay', goalMin: 25 }, project, T0), settings, work, T0).session;
  assert.deepEqual(s.workTab, { tabId: 7 });

  // Another tab goes off track: the work tab is still where the work is.
  s = step(s, settings, { ...onYoutube, tabId: 8 }, T0 + 1000).session;
  assert.deepEqual(s.workTab, { tabId: 7 });

  // Away from the keyboard on the work tab: still the work tab.
  s = step(s, settings, { ...work, idle: true }, T0 + 2000).session;
  assert.deepEqual(s.workTab, { tabId: 7 });

  // The work tab itself goes to YouTube: forgotten.
  s = step(s, settings, { ...onYoutube, tabId: 7 }, T0 + 3000).session;
  assert.equal(s.workTab, null);
});

test('a work page is one of the allowed sites, never a browser page', () => {
  const rules = only(['github.com']);
  assert.equal(isWorkUrl('https://gist.github.com/x', rules), true);
  assert.equal(isWorkUrl('https://youtube.com/', rules), false);
  assert.equal(isWorkUrl('chrome://newtab/', rules), false);
  assert.equal(isWorkUrl('', rules), false);
  assert.equal(isWorkUrl('https://github.com/', undefined), false);
});

// ---------- the pause reminder ----------

test('a pause without an end asks once; one with an end never does', () => {
  const s = focusedSession();
  pause(s, null, T0);
  assert.equal(alarmPlan(s)['pause-reminder'], T0 + 15 * MIN);
  const paused = step(s, settings, onGithub, T0).session;
  assert.equal(remindStep(paused, T0 + 14 * MIN).pop, null, 'too early');
  const asked = remindStep(paused, T0 + 15 * MIN);
  assert.equal(asked.pop?.kind, 'pause');
  assert.equal(alarmPlan(asked.session)['pause-reminder'], null);
  assert.equal(remindStep(asked.session, T0 + 60 * MIN).pop, null);

  pause(s, 5, T0);
  assert.deepEqual(alarmPlan(s), { check: s.checkAt, nudge: null, 'break-end': T0 + 5 * MIN, 'pause-reminder': null });
});

test('"the break is over" is said on time, and not when the computer wakes up hours later', () => {
  const s = focusedSession();
  pause(s, 5, T0);
  const paused = step(s, settings, onGithub, T0).session;
  assert.deepEqual(step(paused, settings, onGithub, T0 + 5 * MIN).pops.map((p) => p.kind), ['breakOver']);
  assert.deepEqual(step(paused, settings, onGithub, T0 + 5 * 60 * MIN).pops, []);
});

// ---------- the second review ----------

// P1: someone coming from 0.3.0 has settings without a tone and presets with one list only. Starting
// failed on the missing lists, and with no tone the most nudges allowed was "undefined": none.
test('settings and presets of 0.3.0 start a session and nudge, even if nobody completed them', () => {
  const { blocked, askUnlisted, ...oldPreset } = project;
  const { tone, theme, ...rest } = settings;
  const old = { ...rest, presets: [oldPreset] } as unknown as typeof settings;
  let s = newSession({ task: 'Essay', goalMin: 25 }, oldPreset as typeof project, T0);
  assert.deepEqual(s.preset, { sites: project.sites, blocked: [], askUnlisted: true, countOutsideBrowser: true });
  s = step(s, old, onGithub, T0).session;
  assert.equal(s.status, 'focus');
  s = step(s, old, onYoutube, T0).session;
  assert.equal(s.nudgeAt, T0 + 60_000, 'it had one list, so this is a page of neither');
  const nudge = nudgeStep(s, T0 + 60_000, old.tone);
  assert.equal(nudge.pop?.kind, 'distracted');
  assert.equal(nudgeStep(nudge.session, nudge.session.nudgeAt!, 'shouting' as never).pop?.kind, 'distracted', 'an unknown tone is the normal one');
});

// P2: the length of the entry decided, so a block with its scheme or a longer path beat the "allow".
test('what was allowed for this session beats any block', () => {
  const s = { ...focusedSession(), allowed: ['youtube.com'] };
  for (const block of ['youtube.com', 'https://www.youtube.com/', 'http://youtube.com/watch', 'youtube.com/watch']) {
    const rules = withAllowed({ ...only(['github.com']), blocked: [block] }, s)!;
    const page = { ...onYoutube, url: 'https://www.youtube.com/watch?v=1' };
    assert.equal(decideStatus(s, rules, page, T0), 'focus', block);
    assert.equal(isWorkUrl(page.url, rules), true, block);
    assert.equal(decideStatus({ ...s, allowed: [] }, withAllowed({ ...only(['github.com']), blocked: [block] }, { ...s, allowed: [] }), page, T0), 'distracted', block);
  }
});
