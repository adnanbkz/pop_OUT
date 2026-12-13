// Background script: the only always-available part of pop_OUT.
//
// It does NOT run a loop. The browser wakes it up on events (tab switched,
// URL changed, window focus changed, idle state changed, settings saved, a keyboard shortcut) or on
// one of three one-shot alarms, set only when something is due:
//   - "check": while you're focused, the next minute / milestone / goal,
//   - "nudge": while you're on a distracting site, when the pet should pop out,
//   - "break-end": when a timed break ends.
// It updates the session and goes back to sleep. That is why it costs ~0% CPU.
// The rules themselves live in shared/engine.ts.
import { react, type Event } from './shared/brain';
import {
  alarmPlan,
  creditableMs,
  forgetSites,
  isWorkUrl,
  newSession,
  nudgeStep,
  rulesFor,
  step,
  withAllowed,
  type AlarmPlan,
  type Context,
  FOREVER,
} from './shared/engine';
import { t, tf } from './shared/i18n';
import { hostOf, isBrokenPattern, normalizePattern } from './shared/match';
import { bytesToBase64 } from './shared/pets';
import { addSession, worthCounting } from './shared/stats';
import { dropOldTotals, getPet, getSession, getSettings, getTotals, saveSession, saveSettings, saveTotals } from './shared/storage';
import type { Command, PopMessage, Session, Settings, Status, StoredPet, TabMessage } from './shared/types';

/** The once-a-minute alarm of older versions. Cleared on update. */
const LEGACY_TICK = 'tick';

// Some browsers lack these APIs: Safari has no idle or notifications, Firefox for Android
// has no windows. Read them once and treat them as optional, so a missing one only turns
// off its feature instead of stopping the whole background at load.
const idleApi = chrome.idle as typeof chrome.idle | undefined;
const notifyApi = chrome.notifications as typeof chrome.notifications | undefined;
const windowsApi = chrome.windows as typeof chrome.windows | undefined;
const commandsApi = chrome.commands as typeof chrome.commands | undefined;

// ---------- what is the user looking at right now? ----------

const idleSeconds = (settings: Settings) => Math.max(15, Math.round(settings.idleMinutes * 60));

async function readContext(settings: Settings): Promise<Context> {
  const [win, idleState] = await Promise.all([
    windowsApi?.getLastFocused({ populate: false }).catch(() => undefined),
    idleApi?.queryState(idleSeconds(settings)).catch(() => 'active' as const),
  ]);
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return {
    url: tab?.url ?? '',
    tabId: tab?.id,
    // Without a windows API we can't tell, so assume the browser is in front.
    windowFocused: windowsApi ? !!win?.focused : true,
    idle: (idleState ?? 'active') !== 'active',
  };
}

/**
 * Tell the browser when to report "idle", so the idle event arrives exactly when the
 * user's setting says (the default is 60 s, which didn't match the setting).
 */
function syncIdleInterval(settings: Settings): void {
  try {
    idleApi?.setDetectionInterval?.(idleSeconds(settings));
  } catch {
    // Not supported here: queryState still uses the right threshold on each check.
  }
}

// ---------- the core: called on every event ----------

let queueTail: Promise<unknown> = Promise.resolve();

/**
 * Every piece of work that reads and writes the session goes through this
 * single queue, one at a time. Without it, a nudge that is still drawing the
 * pet could save an old copy of the session after the user pressed Stop.
 * Work inside the queue must call evaluateNow(), never evaluate(), or it
 * would wait for itself.
 */
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const result = queueTail.then(work, work);
  queueTail = result.catch(() => undefined);
  return result;
}

function evaluate(): Promise<void> {
  return enqueue(() => evaluateNow());
}

interface EvalOptions {
  /** Change the session before the rules run (pause, resume, startup). */
  change?: (session: Session, now: number) => void;
  /** The nudge alarm rang: pop out if it's time. */
  nudge?: boolean;
  /** An alarm that just rang. It no longer exists, so set it again if it's still needed. */
  rang?: keyof AlarmPlan;
  /** Set every alarm again, e.g. after a restart or an update that may have lost them. */
  resetAlarms?: boolean;
}

async function evaluateNow(opts: EvalOptions = {}): Promise<void> {
  const stored = await getSession();
  if (!stored || stored.done) return;
  const settings = await getSettings();
  const now = Date.now();

  const start = structuredClone(stored);
  opts.change?.(start, now);
  const ctx = await readContext(settings);
  let { session, pops } = step(start, settings, ctx, now);
  if (opts.nudge) {
    const nudged = nudgeStep(session, now);
    session = nudged.session;
    if (nudged.pop) pops.push(nudged.pop);
  }

  // A nudge offers "Take me back" only if the work tab still makes sense; if not, forget it.
  if (session.workTab && pops.some((e) => e.kind === 'distracted') && !(await workTabNow(session, settings))) {
    session.workTab = null;
  }

  let before: AlarmPlan | null = null;
  if (!opts.resetAlarms) {
    before = alarmPlan(stored);
    if (opts.rang) before[opts.rang] = null;
  }
  await syncAlarms(before, session);
  if (session.done && !stored.done) await recordTotals(session, now);
  // Nothing changed (say, a tab switch while paused): don't write or redraw anything.
  if (JSON.stringify(session) !== JSON.stringify(stored)) {
    await saveSession(session);
    await updateBadge(session);
  }
  for (const event of pops) {
    // A nudge can offer to allow its site for the rest of the session, and to go back to the tab
    // you were working in (unless that's this very tab: you browsed away inside it).
    const work = session.workTab;
    const nudge = { allowHost: event.kind === 'distracted' ? event.site : '', goBack: !!work && work.tabId !== ctx.tabId };
    await pop(settings, ctx, event, event.kind === 'distracted' ? nudge : {});
  }
}

/**
 * The tab "Take me back" leads to, if there still is one: the tab must still exist (it may have been
 * closed) and still show one of the allowed sites (it may have moved on to another site while you
 * were in another tab). Read only when a nudge needs it, never in a loop.
 */
async function workTabNow(session: Session, settings: Settings): Promise<chrome.tabs.Tab | null> {
  const work = session.workTab;
  if (!work) return null;
  const tab = await chrome.tabs.get(work.tabId).catch(() => undefined);
  const rules = withAllowed(rulesFor(session, settings), session);
  return tab?.id !== undefined && isWorkUrl(tab.url ?? '', rules) ? tab : null;
}

/** A session ended (goal reached, or stopped before): add it to today's totals, once. */
async function recordTotals(session: Session, now: number): Promise<void> {
  if (!worthCounting(session)) return;
  try {
    await saveTotals(addSession(await getTotals(), session, now));
  } catch {
    // Storage full (imported pets can fill it): the bars miss a day, but the goal and Stop must
    // still work, so this never stops the session from being saved.
  }
}

/**
 * Make the browser's alarms match what the session needs. Only alarms whose time
 * changed are touched; `before` = null sets all of them again.
 */
async function syncAlarms(before: AlarmPlan | null, session: Session | null): Promise<void> {
  const want = alarmPlan(session);
  const names = Object.keys(want) as (keyof AlarmPlan)[];
  await Promise.all(
    names.map(async (name) => {
      const when = want[name];
      if (before && before[name] === when) return;
      if (when === null) await chrome.alarms.clear(name);
      else await chrome.alarms.create(name, { when });
    }),
  );
}

// ---------- showing the pet ----------

/** The last built-in sheet sent to a page, already turned into a data: URL. */
let inlined: { url: string; data: string } | null = null;

/**
 * Pages get the pet's picture inside the message, never as a link to a file of the extension.
 * Files that pages may load would let any website check whether pop_OUT is installed, so the
 * manifest exposes none (no web_accessible_resources). The background can read its own files.
 */
async function inlineSheet(pet: StoredPet): Promise<StoredPet> {
  if (pet.sheetUrl.startsWith('data:')) return pet; // imported pets are stored this way already
  if (inlined?.url !== pet.sheetUrl) {
    const bytes = new Uint8Array(await (await fetch(pet.sheetUrl)).arrayBuffer());
    const type = pet.sheetUrl.endsWith('.webp') ? 'image/webp' : 'image/png';
    inlined = { url: pet.sheetUrl, data: `data:${type};base64,${bytesToBase64(bytes)}` };
  }
  return { ...pet, sheetUrl: inlined.data };
}

/**
 * Draws the pet without waiting for the page. Injecting into a slow page can take seconds,
 * and pop() is called from inside the session queue: if we waited, tab switches made meanwhile
 * would only be read after the drawing ended. Drawing never touches the session, so it's safe
 * to let it finish on its own.
 */
async function pop(
  settings: Settings,
  ctx: Pick<Context, 'tabId' | 'windowFocused'>,
  event: Event,
  extra: Pick<PopMessage, 'allowHost' | 'goBack'> = {},
): Promise<void> {
  const reaction = react(event, settings.lang);
  const stored = await getPet(settings.petId);
  // If the picture can't be read, the bubble still shows, just without the pet.
  const pet = await inlineSheet(stored).catch(() => stored);
  const lang = settings.lang;
  const labels = {
    first: t(lang, extra.goBack ? 'takeMeBack' : reaction.offerBreak ? 'backToWork' : 'ok'),
    break5: t(lang, 'break5'),
    allow: extra.allowHost ? tf(lang, 'allowSite', { site: extra.allowHost }) : '',
  };
  const msg: PopMessage = { type: 'pop', ...reaction, pet, lang, labels, ...extra };
  // With the browser in the background (Work and Project count time spent in other apps),
  // a pet drawn on the page can't be seen. The goal and the milestones are worth
  // interrupting for, so they also go to a system notification.
  const celebrate = event.kind === 'done' || event.kind === 'milestone';
  void draw(ctx.tabId, msg, reaction.text, celebrate && !ctx.windowFocused);
}

async function draw(tabId: number | undefined, msg: PopMessage, text: string, alsoNotify: boolean): Promise<void> {
  const shown = tabId !== undefined && (await showInTab(tabId, msg));
  if ((!shown || alsoNotify) && notifyApi) {
    // Can't draw on this page (new tab, browser settings, store pages…), or nobody is
    // looking at it: use a system notification, where the browser has them.
    notifyApi.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title: 'pop_OUT',
      message: text,
      silent: true,
    });
  }
}

async function showInTab(tabId: number, msg: PopMessage): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['overlay.js'] });
    await chrome.tabs.sendMessage(tabId, msg);
    return true;
  } catch {
    return false;
  }
}

// ---------- toolbar badge ----------

async function updateBadge(session: Session | null): Promise<void> {
  const colors: Record<Status, string> = {
    focus: '#16a34a',
    distracted: '#dc2626',
    neutral: '#6b7280',
    idle: '#6b7280',
    paused: '#ca8a04',
  };
  let text = '';
  let color = colors.neutral;
  if (session) {
    const left = Math.max(0, Math.ceil((session.goalMin * 60_000 - session.focusedMs) / 60_000));
    text = session.done ? '✓' : String(left);
    color = session.done ? colors.focus : colors[session.status];
  }
  // Firefox for Android has no badge: the timer still works without it.
  try {
    await chrome.action.setBadgeText({ text });
    if (session) await chrome.action.setBadgeBackgroundColor({ color });
  } catch {
    // No badge on this browser.
  }
}

// ---------- commands from the popup / overlay ----------

/** A message from the pet's bubble inside a web page, rather than from pop_OUT's own pages. */
function fromWebPage(sender: chrome.runtime.MessageSender): boolean {
  return !!sender.tab && !(sender.url ?? '').startsWith(chrome.runtime.getURL(''));
}

/**
 * Stop counting a site as a distraction (the pet's "Allow" button, or "Add to preset" in the popup).
 * The bubble lives inside a web page, so for a message from a tab the site is read from that tab:
 * the page itself can never choose what gets allowed.
 */
async function allowHost(cmd: Extract<Command, { type: 'allow-host' }>, sender: chrome.runtime.MessageSender): Promise<void> {
  const fromPage = fromWebPage(sender);
  const host = fromPage ? hostOf(sender.tab?.url ?? '') : normalizePattern(cmd.host);
  if (!host || isBrokenPattern(host)) return;
  const stored = await getSession();
  if (!stored || stored.done) return;
  let forSession = true;
  if (cmd.toPreset && !fromPage) {
    const settings = await getSettings();
    const preset = settings.presets.find((p) => p.id === stored.presetId);
    // A preset deleted meanwhile: allow the site for this session instead.
    if (preset) {
      if (!preset.sites.includes(host)) preset.sites.push(host);
      await saveSettings(settings);
      forSession = false;
    }
  }
  await evaluateNow({
    change: (s) => {
      if (forSession && !s.allowed?.includes(host)) s.allowed = [...(s.allowed ?? []), host];
      // The user chose to stay here, so no "welcome back" as if they had left the site.
      s.streakNudges = 0;
    },
  });
}

async function handleNow(cmd: Command, sender: chrome.runtime.MessageSender = {}): Promise<void> {
  switch (cmd.type) {
    case 'start': {
      const settings = await getSettings();
      const preset = settings.presets.find((p) => p.id === cmd.presetId);
      // A preset deleted in Settings while the popup was open: say so instead of
      // starting a session that could never count anything.
      if (!preset) throw new Error('unknown-preset');
      await saveSession(newSession(cmd, preset, Date.now()));
      syncIdleInterval(settings);
      await evaluateNow({ resetAlarms: true });
      break;
    }
    case 'stop': {
      // A session stopped before its goal still counts in the totals, up to this moment. A finished
      // one was counted when it reached the goal ("New session" also sends stop).
      const stored = await getSession();
      if (stored && !stored.done) {
        const now = Date.now();
        const focusedMs = Math.min(stored.goalMin * 60_000, stored.focusedMs + creditableMs(stored, now));
        await recordTotals({ ...stored, focusedMs }, now);
      }
      await syncAlarms(null, null);
      await saveSession(null);
      await updateBadge(null);
      break;
    }
    case 'pause':
      // The rules bank the focus time up to now first, then see the pause.
      await evaluateNow({
        change: (s, now) => {
          s.pausedUntil = cmd.minutes ? now + cmd.minutes * 60_000 : FOREVER;
        },
      });
      break;
    case 'resume':
      await evaluateNow({
        change: (s) => {
          s.pausedUntil = null;
        },
      });
      break;
    case 'test-pop': {
      const settings = await getSettings();
      const ctx = await readContext(settings);
      const fake = (await getSession()) ?? ({ task: t(settings.lang, 'yourTask') } as Session);
      // No "Allow" button: a test must not change what counts.
      await pop(settings, ctx, {
        kind: 'distracted',
        site: hostOf(ctx.url) || 'example.com',
        task: fake.task,
        streakNudges: 0,
        visits: 1,
        focusedMin: 0,
      });
      break;
    }
    case 'allow-host':
      await allowHost(cmd, sender);
      break;
    case 'back-to-work': {
      const stored = await getSession();
      // Checked again: the tab may have been closed or moved on since the pet offered it.
      const work = stored && !stored.done ? await workTabNow(stored, await getSettings()) : null;
      if (work?.id === undefined) break; // nowhere to go back to; the bubble has closed anyway
      try {
        const shown = await chrome.tabs.update(work.id, { active: true });
        // Bring its window to the front too: the one the tab is in now, as it may have been
        // dragged to another window since you worked in it.
        const windowId = shown?.windowId ?? work.windowId;
        if (windowId >= 0) await windowsApi?.update(windowId, { focused: true });
      } catch {
        // Closed in the instant between the check and the click: nothing to do.
      }
      break;
    }
  }
}

/** The pause shortcut: pause a running session, or resume a paused one. With no session, nothing to do. */
async function togglePause(): Promise<void> {
  const s = await getSession();
  if (!s || s.done) return;
  // Read from the break's end, not the status: a break that just ended may not be checked yet.
  const paused = s.pausedUntil !== null && s.pausedUntil > Date.now();
  await handleNow(paused ? { type: 'resume' } : { type: 'pause', minutes: null });
}

/** Browser restarted: the time it was closed isn't focus, and old alarms may be gone. */
async function startupNow(): Promise<void> {
  await dropOldTotals(Date.now()); // "kept 14 days" must hold even if no session ended since
  // A finished session was only kept to show "Goal reached!". After a restart it has
  // served its purpose, so it's deleted instead of staying in storage indefinitely.
  if ((await getSession())?.done) {
    await saveSession(null);
    await updateBadge(null);
    return;
  }
  await evaluateNow({
    resetAlarms: true,
    change: (s, now) => {
      s.lastTick = now;
      // Start from a clean slate, so a distracting site restored with the tabs
      // gets a fresh grace period instead of an instant nudge.
      s.status = 'neutral';
      s.nudgeAt = null;
      s.streakNudges = 0;
      s.checkAt = null;
      // Tab ids start over in a new browser run, so the old work tab's id may now belong to any
      // restored tab. It's set again as soon as you're on an allowed page.
      s.workTab = null;
    },
  });
  await updateBadge(await getSession()); // the badge isn't kept across restarts
}

/** Extension updated (or reloaded): alarms may be gone, but the session keeps running. */
async function updatedNow(): Promise<void> {
  await chrome.alarms.clear(LEGACY_TICK);
  // Someone updating already uses pop_OUT: the welcome card in Settings is for new installs only.
  const { welcomed } = await chrome.storage.local.get('welcomed');
  if (!welcomed) await chrome.storage.local.set({ welcomed: true });
  await dropOldTotals(Date.now());
  // Older versions kept the visited sites in a finished session: wipe them now.
  const stored = await getSession();
  if (stored?.done && (stored.currentHost || Object.keys(stored.distractions ?? {}).length)) {
    await saveSession(forgetSites(stored));
  }
  await evaluateNow({ resetAlarms: true });
  await updateBadge(await getSession()); // reloading resets the badge
}

// ---------- wiring: every listener is registered at top level ----------
// The essential ones come first, so they exist even if an optional API below is missing.

chrome.runtime.onMessage.addListener((cmd: Command, sender, reply) => {
  // The test pop-up only reads settings and draws, so it doesn't need to wait in the session queue.
  const run = cmd.type === 'test-pop' ? handleNow(cmd, sender) : enqueue(() => handleNow(cmd, sender));
  run.then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e) }));
  return true; // async reply
});

chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === LEGACY_TICK) void chrome.alarms.clear(LEGACY_TICK);
  if (!(name in alarmPlan(null))) return;
  const rang = name as keyof AlarmPlan;
  void enqueue(() => evaluateNow({ rang, nudge: rang === 'nudge' }));
});

chrome.runtime.onStartup.addListener(() => {
  void getSettings().then(syncIdleInterval);
  void enqueue(startupNow);
});

chrome.runtime.onInstalled.addListener((details) => {
  void getSettings().then(syncIdleInterval);
  if (details.reason === 'install') void chrome.runtime.openOptionsPage();
  // A browser update ("chrome_update") comes with a restart, which onStartup handles.
  if (details.reason === 'update') void enqueue(updatedNow);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  void getSettings().then(syncIdleInterval);
  void evaluate(); // a preset edit can change what counts right now
});

chrome.tabs.onActivated.addListener(() => void evaluate());
chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (tab.active && info.url) void evaluate();
});
windowsApi?.onFocusChanged.addListener(() => void evaluate());
// Keyboard shortcuts. Opening the popup (_execute_action) is handled by the browser itself.
commandsApi?.onCommand.addListener((command) => {
  if (command === 'toggle-pause') {
    void enqueue(togglePause);
    return;
  }
  // Move to the pet's buttons (see focusBubble in overlay.ts).
  if (command !== 'focus-pet') return;
  void chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(async ([tab]) => {
    if (tab?.id === undefined) return;
    const msg: TabMessage = { type: 'focus-pet' };
    await chrome.tabs.sendMessage(tab.id, msg).catch(() => undefined); // no pet on this page
  });
});
idleApi?.onStateChanged.addListener(() => void evaluate());
