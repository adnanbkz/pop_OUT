import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { react } from '../src/shared/brain.ts';
import { DICT, type Lang } from '../src/shared/i18n.ts';
import './voices.ts';
import { NUDGE_TOAST_LIFETIME_MS, NudgeToastMemory, toastButtons, toastTagFor } from '../src/shared/toast.ts';

test('with the pet on the desktop, it keeps speaking itself', () => {
  for (const kind of ['distracted', 'blocked', 'milestone', 'done', 'breakOver', 'trayHello', 'back', 'motivate', 'test'] as const) {
    assert.equal(toastTagFor(kind, true), null, kind);
  }
});

test('with the pet hidden, nudges and good news become Windows notifications', () => {
  assert.equal(toastTagFor('distracted', false), 'nudge');
  assert.equal(toastTagFor('blocked', false), 'nudge');
  assert.equal(toastTagFor('milestone', false), 'news');
  assert.equal(toastTagFor('done', false), 'news');
  assert.equal(toastTagFor('breakOver', false), 'news');
  assert.equal(toastTagFor('trayHello', false), 'news');
  assert.equal(toastTagFor('test', false), null, 'the test pop shows the pet');
  assert.equal(toastTagFor('motivate', false), null);
  assert.equal(toastTagFor('back', false), null);
});

test('a nudge notification has the same answers as the bubble, in the user\'s language', () => {
  const nudge = react(
    { kind: 'distracted', target: 'YouTube', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 },
    'fr',
  );
  assert.deepEqual(toastButtons(nudge, 'fr'), [
    { id: 'take-back', label: DICT.fr.takeBack },
    { id: 'break5', label: DICT.fr.giveMe5 },
    { id: 'allow-once', label: DICT.fr.itIsWork },
  ]);
  const done = react({ kind: 'done', task: 'Report', goalMin: 25 }, 'en');
  assert.deepEqual(toastButtons(done, 'en'), [], 'good news needs no buttons');
  for (const lang of Object.keys(DICT) as Lang[]) assert.ok(DICT[lang].takeBack.trim(), lang);
});

test('"It is work" on a notification allows what that notification named', () => {
  const memory = new NudgeToastMemory();
  assert.equal(memory.allowTarget(), null, 'nothing shown yet');
  const reddit = react(
    { kind: 'distracted', target: 'Reddit', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 },
    'en',
  );
  memory.shown('nudge', 'distracted', reddit);
  assert.equal(memory.allowTarget(), 'Reddit');

  // Still off track on Reddit, the Instant Shield tucks YouTube away: that notification replaces
  // the Reddit one, and its button must allow YouTube, not Reddit.
  const youtube = react({ kind: 'blocked', target: 'YouTube', task: 'Report' }, 'en');
  assert.ok(toastButtons(youtube, 'en').some((b) => b.id === 'allow-once'));
  memory.shown('nudge', 'blocked', youtube);
  assert.equal(memory.allowTarget(), 'YouTube');

  // Good news is a separate notification: the nudge keeps its target.
  memory.shown('news', 'milestone', react({ kind: 'milestone', percent: 50, leftMin: 12, task: 'Report' }, 'en'));
  assert.equal(memory.allowTarget(), 'YouTube');

  // Taken away: a late click allows nothing.
  assert.equal(memory.close('answered'), true);
  assert.equal(memory.allowTarget(), null);
});

const redditNudge = () =>
  react(
    { kind: 'distracted', target: 'Reddit', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 },
    'en',
  );
const youtubeShield = () => react({ kind: 'blocked', target: 'YouTube', task: 'Report' }, 'en');

test('being back at work takes a distraction notification away', () => {
  const memory = new NudgeToastMemory();
  assert.equal(memory.isOpen(), false, 'nothing shown yet');
  assert.equal(memory.close('back'), false, 'nothing to hide');
  // Good news alone is not a nudge.
  memory.shown('news', 'milestone', react({ kind: 'milestone', percent: 50, leftMin: 12, task: 'Report' }, 'en'));
  assert.equal(memory.isOpen(), false);

  memory.shown(toastTagFor('distracted', false) ?? 'news', 'distracted', redditNudge());
  assert.equal(memory.isOpen(), true);
  assert.equal(memory.close('back'), true, 'back at work: hide it');
  assert.equal(memory.isOpen(), false);
  assert.equal(memory.allowTarget(), null);
});

// The Instant Shield tucks YouTube away and puts the work window back in front, so the very next
// check finds the user at work. Taking the notice away then hid it the moment it went up (final
// review, U3): the user never saw why YouTube vanished, nor its "It is work".
test('an Instant Shield notification stays up when the user is back at work', () => {
  const memory = new NudgeToastMemory();
  memory.shown(toastTagFor('blocked', false) ?? 'news', 'blocked', youtubeShield());
  assert.equal(memory.isOpen(), true, '"welcome back" must not pop the hidden pet out');
  assert.equal(memory.close('back'), false, 'back at work: the notice stays');
  assert.equal(memory.isOpen(), true);
  assert.equal(memory.allowTarget(), 'YouTube', '"It is work" still works');

  // Also when it replaced a distraction nudge; good news leaves it alone.
  memory.removed();
  memory.shown('nudge', 'distracted', redditNudge());
  memory.shown('nudge', 'blocked', youtubeShield());
  memory.shown('news', 'done', react({ kind: 'done', task: 'Report', goalMin: 25 }, 'en'));
  assert.equal(memory.close('back'), false);
  assert.equal(memory.allowTarget(), 'YouTube');

  // Answering it (or pausing, stopping, quitting) takes it away.
  assert.equal(memory.close('answered'), true);
  assert.equal(memory.isOpen(), false);
  assert.equal(memory.allowTarget(), null);

  // A newer distraction nudge replaces the notice, and goes when the user is back.
  memory.shown('nudge', 'blocked', youtubeShield());
  memory.shown('nudge', 'distracted', redditNudge());
  assert.equal(memory.close('back'), true);
});

test('the app treats only "back at work" as back: every other way of closing is an answer', () => {
  const read = (name: string) => readFileSync(new URL(`../src/ui/${name}.ts`, import.meta.url), 'utf8');
  const bubbles = read('bubbles');
  const session = read('session');
  // The check after every window switch, and "welcome back" (shown or skipped).
  assert.match(session, /closeNudge: \(\) => closeNudge\('back'\)/);
  assert.match(
    bubbles,
    /if \(event\.kind === 'back' && !petIsOut\(\) && nudgeToast\.isOpen\(\)\) \{\s*answerNudge\('back'\);/,
  );
  assert.match(bubbles, /const petIsOut = \(\) => app\.state\.settings\.desktopPetEnabled && can\(\)\.floatingPet;/);
  const all = ['app', 'bubbles', 'home', 'session', 'settings', 'shield'].map(read).join('\n');
  assert.equal([...all.matchAll(/(?:closeNudge|answerNudge)\('back'\)/g)].length, 3);
});

// Once the pet was shown again, a Shield notice remembered from while it was hidden swallowed every
// later "welcome back" (the pet's own nudges never replace it). Reaching the goal left the notice up
// next to "You did it!", with an "It is work" that did nothing (final review round 2, U3).
test('showing the pet again, or reaching the goal, takes the nudge notification away', () => {
  const memory = new NudgeToastMemory();
  memory.shown('nudge', 'blocked', youtubeShield());
  assert.equal(memory.close('over'), true, 'a Shield notice goes');
  assert.equal(memory.isOpen(), false);
  assert.equal(memory.allowTarget(), null);
  memory.shown('nudge', 'distracted', redditNudge());
  assert.equal(memory.close('over'), true, 'so does a distraction nudge');
  assert.equal(memory.close('over'), false, 'nothing left to hide');

  const read = (name: string) => readFileSync(new URL(`../src/ui/${name}.ts`, import.meta.url), 'utf8');
  const petSwitch = /function setDesktopPet\(enabled: boolean\): Promise<void> \{([\s\S]*?)\n\}/.exec(read('bubbles'));
  assert.ok(petSwitch, 'setDesktopPet');
  assert.match(petSwitch[1], /if \(enabled && nudgeToast\.close\('over'\)\) void hideToast\('nudge'\);/);
  const finished = /if \(out\.justCompleted\) \{\s*if \(alive\) \{([\s\S]*?)\n {4}\}/.exec(read('session'));
  assert.ok(finished, 'afterCheck files a finished session');
  assert.match(finished[1], /closeNudge\('over'\);/);
});

test('a Shield notice is forgotten once Windows has dropped it', () => {
  let now = 1_000_000;
  const memory = new NudgeToastMemory(() => now);
  memory.shown('nudge', 'blocked', youtubeShield());
  now += NUDGE_TOAST_LIFETIME_MS - 1;
  assert.equal(memory.isOpen(), true, 'still in Action Center');
  assert.equal(memory.close('back'), false);
  assert.equal(memory.allowTarget(), 'YouTube');
  now += 1;
  assert.equal(memory.isOpen(), false, 'gone: "welcome back" is no longer swallowed');
  assert.equal(memory.allowTarget(), null);
  assert.equal(memory.close('answered'), false, 'nothing to hide');

  // A newer notice starts its own lifetime.
  memory.shown('nudge', 'blocked', youtubeShield());
  now += NUDGE_TOAST_LIFETIME_MS / 2;
  assert.equal(memory.isOpen(), true);

  // A distraction nudge waits for the user to come back, however long that takes.
  memory.shown('nudge', 'distracted', redditNudge());
  now += 3 * NUDGE_TOAST_LIFETIME_MS;
  assert.equal(memory.isOpen(), true);
  assert.equal(memory.close('back'), true);
});

test('the nudge lifetime matches the one Windows is given', () => {
  const rust = readFileSync(new URL('../src-tauri/src/notify.rs', import.meta.url), 'utf8');
  const m = /"nudge" => Duration::from_secs\((\d+) \* 60\)/.exec(rust);
  assert.ok(m, 'toast_lifetime("nudge") in notify.rs');
  assert.equal(Number(m[1]) * 60_000, NUDGE_TOAST_LIFETIME_MS);
});

test('Windows lets through every button a notification can have', () => {
  const rust = readFileSync(new URL('../src-tauri/src/notify.rs', import.meta.url), 'utf8');
  const known = [...rust.match(/TOAST_ACTIONS: \[&str; \d+\] = \[([^\]]+)\]/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const ours = readFileSync(new URL('../src/shared/toast.ts', import.meta.url), 'utf8').matchAll(/buttons\.push\(([^;]+);|\{ id: '([\w-]+)'/g);
  const ids = new Set([...ours].flatMap((m) => [...m[0].matchAll(/id: '([\w-]+)'/g)].map((x) => x[1])));
  assert.ok(ids.has('resume') && ids.has('stop') && ids.has('take-back'), [...ids].join());
  assert.deepEqual([...ids].filter((id) => !known.includes(id)), []);
});
