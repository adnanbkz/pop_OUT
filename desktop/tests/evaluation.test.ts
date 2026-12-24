import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { react, type BrainEvent } from '../src/shared/brain.ts';
import { createSerialQueue, Evaluator, PET_WINDOW_TITLE, type EvaluationHost, type EvaluationResult } from '../src/shared/evaluation.ts';
import { NudgeToastMemory, toastTagFor, type NudgeCloseReason } from '../src/shared/toast.ts';
import type { ActiveWindow, Session } from '../src/shared/types.ts';
import { createSession, defaultSettings, markAsleep, resetForNewSession } from './core.ts';

const t0 = 1_700_000_000_000;

function win(processName: string, windowTitle: string): ActiveWindow {
  return { processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: t0 };
}
const code = win('Code.exe', 'main.rs - Visual Studio Code');
const youtube = win('chrome.exe', 'lofi beats - YouTube - Google Chrome');

/** Let queued promise jobs run until `cond` holds (the check is then waiting on Windows). */
async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 50 && !cond(); i++) await Promise.resolve();
  assert.ok(cond(), 'condition never became true');
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** A fake app: the session lives here, Windows answers from `window`, bubbles are recorded. */
function fakeHost(start: Session | null) {
  resetForNewSession(); // as the app does: the rules remember the window they put away last
  const h = {
    clock: t0,
    session: start,
    window: code as ActiveWindow | null,
    settings: { ...defaultSettings('en'), graceSeconds: 5 },
    shown: [] as BrainEvent[],
    enforced: 0,
    reads: 0,
    closes: 0,
    /** When set, readWindow waits for this before answering. */
    gate: null as Promise<void> | null,
    onShow: null as ((ev: BrainEvent) => void) | null,
  };
  const host: EvaluationHost = {
    now: () => h.clock,
    getSession: () => h.session,
    setSession: (s) => {
      h.session = s;
    },
    settings: () => h.settings,
    readWindow: async () => {
      h.reads += 1;
      if (h.gate) await h.gate;
      return h.window;
    },
    recordAllowed: () => {},
    enforceShield: async () => {
      h.enforced += 1;
      return true;
    },
    showEvent: async (ev) => {
      h.shown.push(ev);
      h.onShow?.(ev);
    },
    closeNudge: () => {
      h.closes += 1;
    },
  };
  return { h, host };
}

test('ending the session while Windows is answering: no crash and no bubble', async () => {
  const { h, host } = fakeHost(createSession('project', 'Report', 25, t0));
  const ev = new Evaluator(host);
  const wait = deferred<void>();
  h.gate = wait.promise;
  h.window = youtube;
  h.clock = t0 + 60_000;
  const pending = ev.run(false, true);
  await until(() => h.reads === 1);
  h.session = null; // Stop pressed while the check waits on Windows
  wait.resolve();
  assert.equal(await pending, null);
  assert.equal(h.shown.length, 0);
  assert.equal(h.session, null);
});

test('a new session started meanwhile is not touched by the old check', async () => {
  const { h, host } = fakeHost(createSession('project', 'Old', 25, t0));
  const ev = new Evaluator(host);
  const wait = deferred<void>();
  h.gate = wait.promise;
  const pending = ev.run(false, true);
  await until(() => h.reads === 1);
  const fresh = createSession('project', 'New', 25, t0 + 5_000);
  h.session = fresh;
  wait.resolve();
  assert.equal(await pending, null);
  assert.equal(h.session, fresh, 'the new session object is left alone');
});

test('checks run one at a time, and a burst of window events needs one more check', async () => {
  const { h, host } = fakeHost(createSession('project', 'Report', 25, t0));
  const ev = new Evaluator(host);
  const wait = deferred<void>();
  h.gate = wait.promise;
  const first = ev.run(false, true);
  const burst = [ev.run(true, false), ev.run(true, false), ev.run(true, false)];
  await Promise.resolve();
  assert.equal(h.reads, 1, 'the burst waits for the running check');
  h.gate = null;
  wait.resolve();
  await Promise.all([first, ...burst]);
  assert.equal(h.reads, 2, 'three queued window events were folded into one check');
  assert.equal(burst[0], burst[2]);
});

test('Stop pressed while a bubble opens: the rest of that check is not shown', async () => {
  const { h, host } = fakeHost(createSession('project', 'Report', 25, t0));
  const ev = new Evaluator(host);
  h.window = youtube;
  await ev.run(true, false); // off track: the Instant Shield tucks YouTube away
  assert.deepEqual(h.shown.map((e) => e.kind), ['blocked']);
  // Still there after the grace period: this check has a "blocked" bubble and a nudge to show.
  h.clock = t0 + 6_000;
  h.onShow = () => {
    h.session = null; // the user presses Stop right as the first bubble shows
  };
  const r = await ev.run(true, false);
  assert.ok(r);
  assert.ok(r.out.events.some((e) => e.kind === 'distracted'), 'a nudge was due');
  assert.deepEqual(h.shown.map((e) => e.kind), ['blocked', 'blocked'], 'the nudge was not shown after Stop');
  assert.equal(r.alive, false);
});

test('the Instant Shield minimizes the same blocked window once, then again after a pause', async () => {
  const { h, host } = fakeHost(createSession('project', 'Report', 25, t0));
  const ev = new Evaluator(host);
  h.window = youtube;
  await ev.run(true, false);
  h.clock += 1_000;
  await ev.run(true, false);
  assert.equal(h.enforced, 1, 'Windows sent two events for the same window');
  assert.equal(h.session?.shieldBlocks, 1);
  assert.equal(h.shown.filter((e) => e.kind === 'blocked').length, 1);
  h.clock += 3_000;
  await ev.run(true, false);
  assert.equal(h.enforced, 2, 'opened again later: blocked again');
  resetForNewSession();
  await ev.run(true, false);
  assert.equal(h.enforced, 3);
});

test('after a wake the sleep is skipped, even when a window event is the first check', async () => {
  const { h, host } = fakeHost(createSession('project', 'Report', 600, t0));
  const ev = new Evaluator(host);
  await ev.run(true, false);
  assert.equal(h.session?.status, 'focus');
  h.clock = t0 + 60_000;
  markAsleep();
  h.clock = t0 + 3 * 60_000; // two minutes asleep (short enough to look like real time)
  await ev.run(true, false);
  assert.equal(h.session?.focusedMs, 0, 'the sleep did not count');
});

/**
 * The app as app.ts wires it, with the desktop pet hidden (until `setPet(true)`): nudges and
 * Instant Shield notices go out as one Windows notification, "welcome back" only takes that
 * notification away while the pet is hidden (the hidden pet never pops out), and a check that finds
 * the user on track closes a nudge. Showing the pet again (setDesktopPetEnabled) and reaching the
 * goal (afterEvaluation) take the notification away. When the Shield tucks a window away, it puts
 * `afterShield` in front the way win32.rs does (minimize, then SetForegroundWindow on the last
 * allowed window), and Windows reports that as a window change. `calls` is what Windows was asked
 * to show or hide.
 */
function petApp(afterShield: ActiveWindow, start = createSession('project', 'Report', 25, t0)) {
  const { h, host } = fakeHost(start);
  const memory = new NudgeToastMemory(() => h.clock);
  const calls: string[] = [];
  const windowEvents: Promise<unknown>[] = [];
  let petVisible = false;
  const closeToast = (reason: NudgeCloseReason) => {
    if (memory.close(reason)) calls.push('hide_toast:nudge');
  };
  const after = ({ out, alive }: EvaluationResult) => {
    if (out.justCompleted && alive) closeToast('over');
  };
  const ev: Evaluator = new Evaluator({
    ...host,
    enforceShield: async () => {
      h.enforced += 1;
      h.window = afterShield;
      windowEvents.push(ev.run(true, false, after));
      return true;
    },
    showEvent: async (event) => {
      h.shown.push(event);
      if (event.kind === 'back' && !petVisible && memory.isOpen()) {
        closeToast('back');
        return;
      }
      const tag = toastTagFor(event.kind, petVisible);
      if (!tag) {
        calls.push(`show_overlay:${event.kind}`);
        return;
      }
      calls.push(`show_toast:${tag}:${event.kind}`);
      memory.shown(tag, event.kind, react(event, 'en', () => 0));
    },
    closeNudge: () => closeToast('back'),
  });
  /** Windows reports a window change and the app checks it (and whatever the Shield did). */
  const switchTo = async (next: ActiveWindow) => {
    h.window = next;
    await ev.run(true, false, after);
    await Promise.all(windowEvents.splice(0));
  };
  /** A check on a deadline (the grace period ending, the goal). */
  const tick = () => ev.run(false, false, after);
  /** The tray's "Show pet" or the toolbar button (setDesktopPetEnabled). */
  const setPet = (visible: boolean) => {
    petVisible = visible;
    if (visible) closeToast('over');
  };
  return { h, ev, memory, calls, switchTo, tick, setPet };
}

/** On no list, so the pet waits twice the grace period (5 s here) before it asks. */
const sports = win('chrome.exe', 'Big match tonight - Acme Sports - Google Chrome');
const desktop = win('explorer.exe', '');

test('pet hidden: the Shield notice stays up after the Shield puts the work window back', async () => {
  for (const afterShield of [code, desktop]) {
    const { h, memory, calls, switchTo } = petApp(afterShield);
    await switchTo(code);
    h.clock += 60_000;
    await switchTo(youtube); // tucked away; work (or the desktop) comes back to the front
    assert.equal(h.enforced, 1);
    assert.notEqual(h.session?.status, 'distracted', afterShield.processName);
    assert.deepEqual(calls, ['show_toast:nudge:blocked'], `${afterShield.processName}: not hidden, no pet`);
    assert.equal(memory.allowTarget(), 'YouTube', '"Allow this session" still allows YouTube');
  }
});

test('pet hidden: a Shield notice that replaced a nudge stays up, and the pet stays hidden', async () => {
  const { h, ev, memory, calls, switchTo } = petApp(code);
  await switchTo(code);
  h.clock += 60_000;
  await switchTo(sports);
  h.clock += 11_000; // past the grace period: nudged
  await ev.run(false, false);
  h.clock += 1_000;
  await switchTo(youtube);
  assert.ok(h.shown.some((e) => e.kind === 'back'), 'the Shield put the user back at work');
  assert.deepEqual(calls, ['show_toast:nudge:distracted', 'show_toast:nudge:blocked']);
  assert.equal(memory.allowTarget(), 'YouTube');
});

test('pet hidden: going back to work after a nudge takes the nudge away', async () => {
  const { h, ev, memory, calls, switchTo } = petApp(code);
  await switchTo(code);
  h.clock += 60_000;
  await switchTo(sports);
  h.clock += 11_000;
  await ev.run(false, false);
  h.clock += 1_000;
  await switchTo(code);
  assert.deepEqual(calls, ['show_toast:nudge:distracted', 'hide_toast:nudge']);
  assert.equal(memory.isOpen(), false);
});

// The pet's own nudges don't go through the notification, so a Shield notice remembered from while
// the pet was hidden swallowed every later "welcome back" once the pet was shown again (final
// review round 2, U3).
test('a Shield notice from while the pet was hidden does not silence the shown pet', async () => {
  const { h, memory, calls, switchTo, tick, setPet } = petApp(code);
  await switchTo(code);
  h.clock += 60_000;
  await switchTo(youtube);
  assert.deepEqual(calls, ['show_toast:nudge:blocked']);
  setPet(true);
  assert.deepEqual(calls.splice(0), ['show_toast:nudge:blocked', 'hide_toast:nudge'], 'the notice goes with it');
  assert.equal(memory.isOpen(), false);
  for (const round of [1, 2]) {
    h.clock += 60_000;
    await switchTo(sports);
    h.clock += 11_000; // past the grace period: the pet nudges
    await tick();
    h.clock += 1_000;
    await switchTo(code);
    assert.deepEqual(calls.splice(0), ['show_overlay:distracted', 'show_overlay:back'], `round ${round}`);
  }
});

test('reaching the goal takes a Shield notice away; "You did it!" stays', async () => {
  const start = { ...createSession('project', 'Report', 25, t0), focusedMs: 25 * 60_000 - 30_000, lastMilestone: 3 };
  const { h, memory, calls, switchTo, tick } = petApp(code, start);
  await switchTo(code);
  h.clock += 5_000;
  await switchTo(youtube);
  assert.equal(memory.allowTarget(), 'YouTube');
  h.clock += 60_000;
  await tick();
  assert.equal(h.session?.done, true);
  assert.deepEqual(calls, ['show_toast:nudge:blocked', 'show_toast:news:done', 'hide_toast:nudge']);
  assert.equal(memory.allowTarget(), null, '"Allow this session" has no session left to allow');
});

test('a failed job does not block the queue', async () => {
  const enqueue = createSerialQueue();
  const order: string[] = [];
  const a = enqueue(async () => {
    order.push('a');
    throw new Error('boom');
  });
  const b = enqueue(async () => {
    order.push('b');
    return 2;
  });
  await assert.rejects(a);
  assert.equal(await b, 2);
  assert.deepEqual(order, ['a', 'b']);
});

test('pressing the bubble does not close it: the window in front is then the pet', async () => {
  const { h, host } = fakeHost(createSession('project', 'Report', 25, t0));
  h.settings.blockMode = 'nudge';
  const ev = new Evaluator(host);
  h.window = youtube;
  await ev.run(true, false);
  h.clock += 5_000;
  await ev.run(false, false);
  assert.deepEqual(h.shown.map((e) => e.kind), ['distracted']);
  assert.equal(h.closes, 0);

  // The mouse button is down on "Take me back": Windows puts the pet's window in front.
  h.clock += 500;
  h.window = { ...win('pop-out-windows.exe', PET_WINDOW_TITLE), isSelf: true };
  await ev.run(true, false);
  assert.equal(h.closes, 0, 'the bubble went away before the button came up, and the click with it');

  // Anywhere else the nudge is over: at work, and in the main window, which has its own copy.
  h.window = { ...win('pop-out-windows.exe', 'pop_OUT'), isSelf: true };
  await ev.run(true, false);
  assert.equal(h.closes, 1);
  h.window = code;
  await ev.run(true, false);
  assert.equal(h.shown.at(-1)?.kind, 'back');
});

test('the title that tells the pet apart is the one its window has', () => {
  const conf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8')) as {
    app: { windows: Array<{ label: string; title: string }> };
  };
  assert.equal(conf.app.windows.find((w) => w.label === 'overlay')?.title, PET_WINDOW_TITLE);
});
