// Background script: the only always-available part of pop_OUT.
//
// It does NOT run a loop. The browser wakes it up on events (tab switched,
// URL changed, window focus changed, idle state changed, settings saved, a keyboard shortcut) or on
// one of four one-shot alarms, set only when something is due:
//   - "check": while you're focused, the next minute / milestone / goal,
//   - "nudge": while you're on a distracting site, when the pet should pop out,
//   - "break-end": when a timed break ends,
//   - "pause-reminder": 15 minutes into a pause without an end, once.
// It updates the session and goes back to sleep. That is why it costs ~0% CPU.
// The rules themselves live in shared/engine.ts.
import { forgetHours, growTogether, leavePet } from '../../pets/growth.ts';
import type { Pet } from '../../pets/player.ts';
import { linesOf, react, type Event } from './shared/brain';
import { daysInARow } from './shared/diary';
import {
  alarmPlan,
  bank,
  endDetour,
  forgetSites,
  idleAfterMs,
  isWorkUrl,
  newSession,
  nudgeStep,
  pause,
  remindStep,
  rulesFor,
  step,
  withAllowed,
  type AlarmPlan,
  type Context,
} from './shared/engine';
import { deleteAccount, exportAccount, forgetSynced, sendCode, signIn, signOut, syncAccount, type AccountReply } from './shared/account';
import { syncBoard } from './shared/board';
import { ownBase64 } from './shared/files';
import { presetLabel, t } from './shared/i18n';
import { hostOf, isBrokenPattern, normalizePattern } from './shared/match';
import { popMessage, type Offers } from './shared/message';
import { cleanSettings } from './shared/clean';
import { getPet, ourPets, renameClashingPets } from './shared/petstore';
import { withSite } from './shared/presets';
import { addSession, dayKey, minutesByDay, newInSession, worthCounting } from './shared/stats';
import {
  dropOld,
  getGrowth,
  getNote,
  getSession,
  getSettings,
  getTasks,
  getTogether,
  getTotals,
  saveGrowth,
  saveSession,
  saveSettings,
  saveTasks,
  saveTogether,
  saveTotals,
  setNote,
} from './shared/storage';
import { addTask, creditTask, forgetPast, forgetProfile, removeTask, setTaskDone } from './shared/today';
import type { AccountCommand, Answer, Command, PopMessage, Session, Settings, Status, TabMessage } from './shared/types';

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

const idleSeconds = (settings: Settings, session: Session | null) => Math.round(idleAfterMs(session, settings.idleMinutes) / 1000);

async function readContext(settings: Settings, session: Session | null): Promise<Context> {
  const [win, idleState] = await Promise.all([
    windowsApi?.getLastFocused({ populate: false }).catch(() => undefined),
    idleApi?.queryState(idleSeconds(settings, session)).catch(() => 'active' as const),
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
 * Tell the browser when to report "idle", so the event arrives exactly when this session counts somebody
 * as away (the browser's own 60 s didn't match). It stays like that when the session ends: nothing looks
 * at it until the next one, which sets its own.
 */
function syncIdleInterval(settings: Settings, session: Session | null): void {
  try {
    idleApi?.setDetectionInterval?.(idleSeconds(settings, session));
  } catch {
    // Not supported here: queryState still uses the right threshold on each check.
  }
}

/** The same, from what is saved. In the queue, so it never reads the session before a new one is there. */
const syncIdle = () => enqueue(async () => syncIdleInterval(await getSettings(), await getSession()));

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
  /**
   * An alarm that just rang. It no longer exists, so it's set again if it's still needed. For
   * "nudge" and "pause-reminder" the pet also speaks, if it's really time.
   */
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
  const ctx = await readContext(settings, stored);
  let { session, pops } = step(start, settings, ctx, now);
  if (opts.rang === 'nudge' || opts.rang === 'pause-reminder') {
    const said = opts.rang === 'nudge' ? nudgeStep(session, now, settings.tone) : remindStep(session, now);
    session = said.session;
    if (said.pop) pops.push(said.pop);
  }

  // A nudge offers "Take me back" only if the work tab still makes sense; if not, forget it.
  if (session.workTab && pops.some((e) => e.kind === 'distracted') && !(await workTabNow(session, settings))) {
    session.workTab = null;
  }

  // What asks something is good for this moment only: the worker listens to this bubble and no other.
  const question = pops.find((e) => e.kind === 'distracted' || e.kind === 'pause');
  if (question && ctx.tabId !== undefined) {
    const host = question.kind === 'distracted' ? session.currentHost : null;
    session.bubble = { stamp: `${session.startedAt}-${now}`, tabId: ctx.tabId, host };
  }

  let before: AlarmPlan | null = null;
  if (!opts.resetAlarms) {
    before = alarmPlan(stored);
    if (opts.rang) before[opts.rang] = null;
  }
  await syncAlarms(before, session);
  if (session.done && !stored.done) await record(session, now);
  // Nothing changed (say, a tab switch while paused): don't write or redraw anything.
  if (JSON.stringify(session) !== JSON.stringify(stored)) {
    await saveSession(session);
    await updateBadge(session);
  }
  // A new one in the same tab takes the place of the old one by itself.
  if (stored.bubble?.tabId !== session.bubble?.tabId) closeBubble(stored.bubble);
  for (const event of pops) {
    // A nudge can offer to say that its site goes with the task, now or always, and to go back to
    // the tab you were working in (unless that's this very tab: you browsed away inside it).
    const work = session.workTab;
    const preset = settings.presets.find((p) => p.id === session.presetId);
    const nudge: Offers = {
      allowHost: session.currentHost,
      goBack: !!work && work.tabId !== ctx.tabId,
      presetName: preset && presetLabel(preset, settings.lang),
    };
    await pop(settings, ctx, event, event.kind === 'distracted' ? nudge : {}, event === question ? session.bubble?.stamp : undefined);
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

/** A session ended (goal reached, or left before): add it to the diary and to its task, once. */
async function record(session: Session, now: number): Promise<void> {
  if (!worthCounting(session)) return;
  try {
    await saveTotals(addSession(await getTotals(), session, now));
    const { focusedMs } = newInSession(session);
    if (session.taskId && focusedMs > 0) {
      const today = dayKey(now);
      const dayMs = minutesByDay(session, now)[today];
      const tasks = creditTask(await getTasks(), session.taskId, focusedMs, session.presetId, session.goalMin, today, dayMs);
      // A profile deleted during the session must not come back on its task: its id holds its name.
      const isLeft = (await getSettings()).presets.some((p) => p.id === session.presetId);
      await saveTasks(isLeft ? tasks : forgetProfile(tasks, session.presetId));
    }
    void syncBoard(); // nobody waits for the internet; without a group it does nothing
    await growPets(session, focusedMs, now);
    void syncAccount(enqueue); // the same: nobody waits, and without an account it does nothing
  } catch {
    // Storage full (imported pets can fill it): the diary misses a session, but the goal and Stop
    // must still work, so this never stops the session from being saved.
  }
}

/** Each pet that was there grows with its part, and may evolve. The popup says so of the one that is there. */
async function growPets(session: Session, focusedMs: number, now: number): Promise<void> {
  const { petId } = await getSettings();
  const { growth, evolved } = growTogether(await getGrowth(), await getTogether(), {
    session: session.startedAt,
    pet: petId,
    focused: focusedMs,
    days: daysInARow(await getTotals(), now),
    ours: (await ourPets()).map((p) => p.id),
  });
  await saveGrowth(growth);
  await saveTogether(null);
  if (evolved.includes(petId)) await setNote('evolved', petId);
}

/** Another pet comes in the middle of a session: the minutes until now stay with the one that was there. */
async function petLeft(id: string, at: number): Promise<void> {
  const session = await getSession();
  if (!session || session.done) return;
  bank(session, at); // only to count: the session is not saved from here
  await saveTogether(leavePet(await getTogether(), session.startedAt, id, newInSession(session).focusedMs));
}

/** A session shorter than this isn't a finished one, whatever the task says. */
const REAL_SESSION_MS = 60_000;

/**
 * End the session that is running, if there is one. It counts up to this moment. One whose time was
 * up is already in the diary. Returns it as it ended.
 */
async function endSession(finished = false): Promise<Session | null> {
  const stored = await getSession();
  if (stored && !stored.done) {
    const now = Date.now();
    bank(stored, now);
    stored.focusedMs = Math.min(stored.goalMin * 60_000, stored.focusedMs);
    await record({ ...stored, done: finished && stored.focusedMs >= REAL_SESSION_MS }, now);
  }
  await syncAlarms(null, null);
  await saveSession(null);
  await updateBadge(null);
  closeBubble(stored?.bubble);
  return stored;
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

/** The last of our pictures sent to a page, already turned into a data: URL. */
let inlined: { url: string; data: string } | null = null;
let letters: Promise<string> | null = null;

/**
 * Pages get the pet's picture inside the message, never as a link to a file of the extension.
 * Files that pages may load would let any website check whether pop_OUT is installed, so the
 * manifest exposes none (no web_accessible_resources). The background can read its own files.
 */
async function forPage(pet: Pet): Promise<Pet> {
  const { id, name, builtin, sheet, clips, signature } = pet;
  const small = { id, name, builtin, sheet, clips, signature };
  if (sheet.url.startsWith('data:')) return small; // imported pets are stored this way already
  if (inlined?.url !== sheet.url) {
    inlined = { url: sheet.url, data: `data:image/png;base64,${await ownBase64(sheet.url.slice(1))}` };
  }
  return { ...small, sheet: { ...sheet, url: inlined.data } };
}

/** The pixel letters. Without them the bubble uses the system's. */
function lettersForPage(): Promise<string> {
  letters ??= ownBase64('fonts/Jersey10.woff2');
  return letters.catch(() => {
    letters = null;
    return '';
  });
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
  offers: Offers = {},
  stamp?: string,
): Promise<void> {
  const pet = await getPet(settings.petId).catch(() => null);
  const lines = await linesOf(settings.lang).catch(() => ({}));
  const reaction = react(event, settings.lang, lines, { voice: pet?.voice, tone: settings.tone });
  // Without its words a reminder still has to be clear; good news can go unsaid.
  if (!reaction.text && reaction.kind !== 'news') reaction.text = t(settings.lang, 'homeAstray');
  if (!reaction.text) return;
  const [drawn, font] = await Promise.all([pet && forPage(pet).catch(() => null), lettersForPage()]);
  const msg: PopMessage = { ...popMessage(event, reaction, settings, offers), pet: drawn, font, stamp };
  // With the browser in the background (a profile can count time spent in other apps), a pet drawn
  // on the page can't be seen. News that is worth interrupting for also goes to a notification.
  const worth = ['done', 'milestone', 'breakOver', 'pause'].includes(event.kind);
  void draw(ctx.tabId, msg, reaction.text, worth && !ctx.windowFocused);
}

async function draw(tabId: number | undefined, msg: PopMessage, text: string, alsoNotify: boolean): Promise<void> {
  const shown = tabId !== undefined && (await showInTab(tabId, msg));
  // Things may have changed while it was being drawn, when there was nothing on the page to close yet.
  if (shown && msg.stamp && (await getSession())?.bubble?.stamp !== msg.stamp) closeBubble({ tabId, stamp: msg.stamp });
  if ((!shown || alsoNotify) && notifyApi) {
    // Can't draw on this page (new tab, browser settings, store pages…), or nobody is
    // looking at it: use a system notification, where the browser has them.
    const iconUrl = chrome.runtime.getURL('icons/icon-128.png');
    const note = { type: 'basic' as const, iconUrl, title: 'pop_OUT', message: text };
    // Firefox refuses the whole notification when it finds an option it does not know, and this is one.
    notifyApi.create(iconUrl.startsWith('moz-extension:') ? note : { ...note, silent: true });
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

/** Takes away a bubble whose moment has passed. Not waited for, like drawing it. */
function closeBubble(bubble: { tabId: number; stamp: string } | undefined): void {
  if (!bubble) return;
  const msg: TabMessage = { type: 'close-pet', stamp: bubble.stamp };
  chrome.tabs.sendMessage(bubble.tabId, msg).catch(() => undefined); // the page, or the tab, is gone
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

/** All that a bubble can ask for. Tasks, the diary and new sessions belong to pop_OUT's own pages. */
const FROM_BUBBLE: Command['type'][] = ['pause', 'resume', 'stop', 'allow-host', 'back-to-work'];

/**
 * Stop counting a site as a distraction (the pet's "It's for the task" and "Always goes with").
 * The bubble lives inside a web page, so for a message from a tab the site is read from that tab:
 * the page itself can never choose what gets allowed.
 */
async function allowHost(cmd: Extract<Command, { type: 'allow-host' }>, sender: chrome.runtime.MessageSender): Promise<void> {
  const fromPage = fromWebPage(sender);
  const page = fromPage ? (sender.tab?.url ?? '') : '';
  const host = fromPage ? hostOf(page) : normalizePattern(cmd.host);
  if (!host || isBrokenPattern(host)) return;
  const stored = await getSession();
  if (!stored || stored.done) return;
  let forSession = true;
  // "Always" changes the profile. From a page, only while the pet is asking about that very site.
  const asked = stored.status === 'distracted' && stored.streakNudges > 0 && stored.currentHost === host;
  if (cmd.toPreset && (!fromPage || asked)) {
    const settings = await getSettings();
    const at = settings.presets.findIndex((p) => p.id === stored.presetId);
    // A profile deleted meanwhile: allow the site for this session instead.
    if (at >= 0) {
      settings.presets[at] = withSite(settings.presets[at], 'sites', host, page || `https://${host}/`);
      await saveSettings(settings);
      forSession = false;
    }
  }
  await evaluateNow({
    change: (s, now) => {
      if (forSession && !s.allowed?.includes(host)) s.allowed = [...(s.allowed ?? []), host];
      // It was no detour. The user stays here, so no "welcome back" as if they had left the site.
      endDetour(s);
      s.since = now;
      delete s.welcome;
    },
  });
}

async function start(cmd: Pick<Extract<Command, { type: 'start' }>, 'task' | 'presetId' | 'goalMin'>): Promise<void> {
  const settings = await getSettings();
  const preset = settings.presets.find((p) => p.id === cmd.presetId);
  // A profile deleted in Settings while the popup was open: say so instead of
  // starting a session that could never count anything.
  if (!preset) throw new Error('unknown-preset');
  // Another window's popup may have started one: its minutes are not lost.
  if (await getSession()) await endSession();
  const now = Date.now();
  const session = newSession(cmd, preset, now);
  const tasks = await getTasks();
  // On the list of the day, so the minutes add up. A full list doesn't stop anyone from working.
  const added = addTask(tasks, { id: crypto.randomUUID(), text: cmd.task }, dayKey(now));
  if (added) {
    session.taskId = added.task.id;
    if (added.tasks !== tasks) await saveTasks(added.tasks).catch(() => undefined);
  }
  await saveSession(session);
  syncIdleInterval(settings, session);
  await evaluateNow({ resetAlarms: true });
}

async function finishTask(id: string | undefined): Promise<void> {
  if (id) await saveTasks(setTaskDone(await getTasks(), id, true, Date.now()));
}

/** "Delete my diary": the days, the finished tasks, and what the running session had so far. */
async function forgetDiary(): Promise<void> {
  await evaluateNow({
    change: (s, now) => {
      bank(s, now);
      s.lastTick = now;
      s.forgotten = { focusedMs: s.focusedMs, nudges: s.totalNudges, comebacks: s.comebacks ?? 0 };
      s.focusByDay = {};
    },
  });
  // The words somebody wrote go first: once the minutes are gone, all of it is.
  await saveTasks(forgetPast(await getTasks()));
  await saveTotals(null);
  await saveGrowth(forgetHours(await getGrowth()));
  await saveTogether(null);
  await forgetSynced();
  void syncBoard(); // the minutes go from the leaderboard too
  void syncAccount(enqueue); // and from the account
}

/** The optional account (see account.ts). Not in the queue: the clock can't wait for the internet. */
function accountNow(cmd: AccountCommand): Promise<AccountReply> {
  switch (cmd.type) {
    case 'account-code':
      return sendCode(cmd.email);
    case 'account-enter':
      return signIn(cmd.email, cmd.code, enqueue);
    case 'account-sync':
      return syncAccount(enqueue);
    case 'account-export':
      return exportAccount();
    case 'account-leave':
      return signOut(enqueue);
    case 'account-delete':
      return deleteAccount();
  }
}

const aboutAccount = (cmd: Answer): cmd is AccountCommand => cmd.type.startsWith('account-');

async function handleNow(cmd: Answer, sender: chrome.runtime.MessageSender = {}): Promise<void> {
  if (fromWebPage(sender)) {
    const now = (await getSession())?.bubble?.stamp;
    if (!now || cmd.stamp !== now || !FROM_BUBBLE.includes(cmd.type)) return;
  }
  switch (cmd.type) {
    case 'start':
      await start(cmd);
      break;
    case 'stop':
      await endSession();
      break;
    case 'finish':
      await finishTask((await endSession(true))?.taskId);
      break;
    case 'answer-finish': {
      const ended = await getSession();
      if (!ended?.done) break; // answered already, in another window
      if (cmd.answer === 'almost') await start({ task: ended.task, presetId: ended.presetId, goalMin: 10 });
      else await endSession();
      if (cmd.answer === 'yes') await finishTask(ended.taskId);
      break;
    }
    case 'pause':
      // The rules bank the focus time up to now first, then see the pause.
      await evaluateNow({ change: (s, now) => pause(s, cmd.minutes, now) });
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
      const session = await getSession();
      const ctx = await readContext(settings, session);
      const task = session?.task ?? t(settings.lang, 'testTask');
      await pop(settings, ctx, { kind: 'test', site: hostOf(ctx.url) || 'youtube.com', task }, { allowHost: 'youtube.com' });
      break;
    }
    case 'allow-host':
      await allowHost(cmd, sender);
      break;
    case 'task-add': {
      const added = addTask(await getTasks(), { id: crypto.randomUUID(), text: cmd.text }, dayKey(Date.now()));
      if (!added) throw new Error('list-full');
      await saveTasks(added.tasks);
      break;
    }
    case 'task-done':
      await saveTasks(setTaskDone(await getTasks(), cmd.id, cmd.done, Date.now()));
      break;
    case 'task-remove':
      await saveTasks(removeTask(await getTasks(), cmd.id));
      break;
    case 'forget-diary':
      await forgetDiary();
      break;
    case 'forget-profile': {
      const tasks = await getTasks();
      if (tasks.some((t) => t.presetId === cmd.id)) await saveTasks(forgetProfile(tasks, cmd.id));
      break;
    }
    case 'drop-old':
      await dropOld(Date.now());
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

/**
 * A session with no news for this long is from another day, not one to go on with. The desktop app
 * says one hour, but it saves the session as it quits. Here nothing is written during a pause, so its
 * last news can be hours old in a browser that was closed a minute ago.
 */
const OLD_SESSION_MS = 12 * 60 * 60_000;

/** Ends a session left halfway days ago: its minutes go to the day they were worked on. */
async function endOldSession(): Promise<void> {
  const s = await getSession();
  if (!s || s.done) return;
  const lastNews = Math.max(s.startedAt, s.since, s.lastTick);
  if (Date.now() - lastNews < OLD_SESSION_MS) return;
  await record(s, lastNews);
  await syncAlarms(null, null);
  await saveSession(null);
  await updateBadge(null);
}

/** Browser restarted: the time it was closed isn't focus, and old alarms may be gone. */
async function startupNow(): Promise<void> {
  await endOldSession();
  await dropOld(Date.now()); // "kept 14 days" must hold even if no session ended since
  // A finished session was only kept to ask "Did you finish it?". After a restart it has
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
      endDetour(s);
      delete s.welcome;
      delete s.bubble;
      s.checkAt = null;
      // Tab ids start over in a new browser run, so the old work tab's id may now belong to any
      // restored tab. It's set again as soon as you're on an allowed page.
      s.workTab = null;
    },
  });
  await updateBadge(await getSession()); // the badge isn't kept across restarts
}

/** The look of this version: 1 was the first one (up to 0.3), 2 brought 120 pets. */
const LOOK = 2;

/** Coming from an older version: the pet the person had stays, in its new drawing. */
async function updateLook(): Promise<void> {
  const { settings } = await chrome.storage.local.get('settings');
  const petId = await renameClashingPets(settings?.petId).catch(() => undefined);
  if (petId) await saveSettings({ ...settings, petId });
  if ((await getNote<number>('look')) === LOOK) return;
  // Never chose one: it was Pip then, and it still is.
  if (!settings?.petId) await chrome.storage.local.set({ settings: { ...settings, petId: 'pip' } });
  await chrome.storage.local.set({ look: LOOK, petNews: true });
}

/** Extension updated (or reloaded): alarms may be gone, but the session keeps running. */
async function updatedNow(): Promise<void> {
  await chrome.alarms.clear(LEGACY_TICK);
  // Someone updating already uses pop_OUT: the welcome card in Settings is for new installs only.
  if (!(await getNote('welcomed'))) await setNote('welcomed', true);
  await updateLook();
  await dropOld(Date.now());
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

chrome.runtime.onMessage.addListener((cmd: Answer, sender, reply) => {
  if (aboutAccount(cmd)) {
    if (fromWebPage(sender)) return false;
    accountNow(cmd).then(reply, () => reply({ trouble: 'offline' } satisfies AccountReply));
    return true;
  }
  // The test pop-up only reads settings and draws, so it doesn't need to wait in the session queue.
  const run = cmd.type === 'test-pop' ? handleNow(cmd, sender) : enqueue(() => handleNow(cmd, sender));
  run.then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e) }));
  return true; // async reply
});

chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === LEGACY_TICK) void chrome.alarms.clear(LEGACY_TICK);
  if (!(name in alarmPlan(null))) return;
  const rang = name as keyof AlarmPlan;
  void enqueue(() => evaluateNow({ rang }));
});

chrome.runtime.onStartup.addListener(() => {
  void syncIdle();
  void enqueue(startupNow);
  void syncAccount(enqueue); // what was done in another browser
});

chrome.runtime.onInstalled.addListener((details) => {
  void syncIdle();
  if (details.reason === 'install') {
    void setNote('look', LOOK);
    void chrome.runtime.openOptionsPage();
  }
  // A browser update ("chrome_update") comes with a restart, which onStartup handles.
  if (details.reason === 'update') void enqueue(updatedNow);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  void syncIdle();
  const [before, after] = [changes.settings.oldValue, changes.settings.newValue].map((s) => cleanSettings(s).petId);
  const now = Date.now();
  if (before !== after) void enqueue(() => petLeft(before, now));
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
