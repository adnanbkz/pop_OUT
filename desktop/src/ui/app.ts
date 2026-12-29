// The main window: the bar with the tabs, what needs to be read above the page, and the start-up.
import {
  checkpointSession,
  focusForHistoryMs,
  initCore,
  markAsleep,
  restoredSessionShieldPlan,
  restoreSession,
  scrubLegacyDistractions,
} from '../../../crates/popout-wasm/core.ts';
import type { PetBook } from '../../../pets/player.ts';
import { loadLines } from '../shared/brain.ts';
import {
  closeOrHideWindow,
  exitReady,
  getPlatform,
  getShieldStatus,
  getAutostart,
  hideToTray,
  isCompactWindow,
  isTauriEnv,
  launchedAtLogin,
  onActiveWindowChanged,
  onAppExiting,
  onOverlayAction,
  onPetMoved,
  onPlatformChanged,
  onPowerResume,
  onPowerSuspend,
  onToastAction,
  onTrayCommand,
  onUserReturned,
  setCompactWindowMode,
  setMinimizeToTrayPref,
  setAutostart,
  showMainWindow,
  stayedHidden,
} from '../shared/bridge.ts';
import { debounce } from '../shared/debounce.ts';
import { isRtl, type Key } from '../shared/i18n.ts';
import { withCurrentPets } from '../shared/pets.ts';
import { fitPixels } from '../shared/pixel.ts';
import { blockModeHere, can, onMac, setPlatform, type PlatformInfo } from '../shared/platform.ts';
import { endedInFile, loadActiveSession, loadPersistedState } from '../shared/storage.ts';
import type { Session } from '../shared/types.ts';
import { app, draw, drawTop, drawWith, keepStillWhilePressed, lang, mustStay, persist, persistForgetting, resolvedTheme, running, saveOwed, say, setPetBook, tr, whenDressed, type View } from './app-state.ts';
import { clearToasts, holdPets, nudgeInWindow, sendPetAgain, speak, syncPet, whenNudgeChanges } from './bubbles.ts';
import { cannotStart } from './cannot-start.ts';
import { $, button, h, icon, iconButton, ignoreSecondClicks, swap, type IconName } from './dom.ts';
import { drawCompact, form, tick } from './home.ts';
import {
  act,
  actFromToast,
  applyHotkeys,
  askWhatIsInFront,
  bankMinutes,
  bankSession,
  check,
  forgetOldTasks,
  isAboutSession,
  playAmbient,
  saveCheckpoint,
  syncTray,
  userReturned,
  windowCameToFront,
  writeSession,
} from './session.ts';
import { removeShield, shieldInUse, shieldMessage, turnOnShield, whenShieldChanges } from './shield.ts';
import './pets.ts';
import './playground.ts';
import './profiles.ts';
import './diary.ts';
import './settings.ts';

// ---------- The bar ----------

const TABS: Array<{ view: View; icon: IconName; key: Key }> = [
  { view: 'home', icon: 'home', key: 'navHome' },
  { view: 'pets', icon: 'paw', key: 'navPets' },
  { view: 'play', icon: 'heart', key: 'navPlay' },
  { view: 'profiles', icon: 'shield', key: 'navPresets' },
  { view: 'diary', icon: 'diary', key: 'navDiary' },
  { view: 'settings', icon: 'gear', key: 'navSettings' },
];

function open(view: View): void {
  app.view = view;
  draw();
  void readAutostart();
}

/** Task Manager can switch it too. Asked when somebody is about to look at our switch. */
async function readAutostart(): Promise<void> {
  if (app.view !== 'settings' || !isTauriEnv() || !can().autostart) return;
  const on = await getAutostart();
  if (on === app.state.settings.launchAtStartup) return;
  app.state.settings.launchAtStartup = on;
  draw('settings');
}

async function setCompact(on: boolean): Promise<void> {
  app.compact = on;
  await setCompactWindowMode(on);
  draw();
}

/** The buttons a window has, in the place and the order people know from the rest of their windows. */
function windowButtons(): HTMLElement {
  const hide: Key = can().tray ? 'winTray' : 'winMinimize';
  const all = [
    h('button', { 'aria-label': tr('winSmall'), title: tr('winSmall'), 'data-k': 'win-', onclick: () => void setCompact(true) }, icon('small')),
    h('button', { 'aria-label': tr(hide), title: tr(hide), 'data-k': 'win_', onclick: () => void hideToTray() }, icon('minus')),
    h('button', { 'aria-label': tr('winClose'), title: tr('winClose'), 'data-k': 'winx', onclick: () => void closeOrHideWindow() }, icon('close')),
  ];
  return h('div.wins', {}, onMac() ? all.reverse() : all);
}

function bar(): HTMLElement[] {
  const parts = [
    h('span.logo', { 'data-tauri-drag-region': '' }, 'pop', h('b', {}, '_'), 'OUT'),
    h(
      'nav.tabs',
      { 'aria-label': tr('navMain'), 'data-tauri-drag-region': '' },
      TABS.map((t) =>
        h(
          'button.tab',
          { 'aria-current': t.view === app.view ? 'page' : null, title: tr(t.key), 'data-k': `tab:${t.view}`, onclick: () => open(t.view) },
          icon(t.icon),
          h('span', {}, tr(t.key)),
        ),
      ),
    ),
  ];
  return onMac() ? [windowButtons(), ...parts] : [...parts, windowButtons()];
}

// ---------- What needs to be read ----------

/** The nudge, for people who came to the window instead of answering the pet. */
function nudgeStrip(): HTMLElement | null {
  const nudge = nudgeInWindow();
  if (!nudge) return null;
  const target = nudge.allowTarget;
  return h(
    'section.strip.warn',
    { role: 'alert', tabIndex: -1, id: 'nudge' },
    icon('bell'),
    h(
      'div.grow',
      {},
      h('p', {}, nudge.text),
      h(
        'div.row.wrap',
        {},
        button('main tiny', tr('takeBack'), () => act('take-back'), { 'data-k': 'nudge-back' }),
        nudge.offerBreak && button('tiny', tr('giveMe5'), () => act('break5'), { 'data-k': 'nudge-break' }),
        target && button('tiny', tr('itIsWork'), () => act('allow-once', target), { 'data-k': 'nudge-once' }),
        target && nudge.alwaysAllowLabel && button('tiny', nudge.alwaysAllowLabel, () => act('always-allow', target), { 'data-k': 'nudge-always' }),
      ),
    ),
    iconButton('close', tr('close'), () => act('dismiss-nudge'), 'tiny plain', { 'data-k': 'nudge-x' }),
  );
}

function shieldStrip(): HTMLElement | null {
  const message = shieldMessage();
  return (
    message &&
    h(
      'section.strip',
      { role: 'status' },
      icon('lock'),
      h('p.grow', {}, tr(message.key)),
      message.restore && button('main tiny', tr('shieldRestore'), () => void removeShield('userRestore'), { 'data-k': 'shield' }),
    )
  );
}

function noticeStrip(): HTMLElement | null {
  const { notice } = app;
  // What it said about the session is old news once the session is over.
  if (!notice || (!running() && isAboutSession(notice))) return null;
  const { action } = notice;
  return h(
    'section.strip',
    { role: 'status' },
    icon('info'),
    h('p.grow', {}, tr(notice.key, notice.vars)),
    action && button('main tiny', tr(action.label), () => (say(null), action.run()), { 'data-k': 'notice' }),
    iconButton('close', tr('close'), () => say(null), 'tiny plain', { 'data-k': 'notice-x' }),
  );
}

/** The time is up and Today asks how it went: said on the other pages too, or nobody there would know. */
function doneStrip(): HTMLElement | null {
  const { session, view } = app;
  if (!session?.done || view === 'home') return null;
  return h(
    'section.strip',
    { role: 'status' },
    icon('check'),
    h('p.grow', {}, tr('finishAsk', { task: session.task })),
    button('main tiny', tr('navHome'), () => open('home'), { 'data-k': 'done' }),
  );
}

function drawFrame(): void {
  const root = document.documentElement;
  root.lang = lang();
  root.dir = isRtl(lang()) ? 'rtl' : 'ltr';
  root.dataset.theme = resolvedTheme();
  $('app').classList.toggle('compact', app.compact);
  // A session that starts or ends with the window in front fires no event of its own.
  syncClock();
  if (app.compact) {
    drawCompact($('view'), () => void setCompact(false));
    return;
  }
  swap($('bar'), bar());
  // One at a time, the most urgent first: the pet should not be pushed off the page.
  // The end of the session goes with any of them: it is never on the page the pet is on.
  swap($('strips'), nudgeStrip() ?? shieldStrip() ?? noticeStrip(), doneStrip());
}
drawWith('frame', drawFrame);

// ---------- While the window is on screen ----------

let clock: number | undefined;

/** The numbers move once a second, and only while somebody can see them. */
function syncClock(): void {
  const want = !document.hidden && running() !== null;
  if (want === (clock !== undefined)) return;
  clearInterval(clock);
  clock = want ? window.setInterval(tick, 1000) : undefined;
  if (want) tick();
}

let nudgeFocused = false;

function onAttention(): void {
  holdPets(document.hidden || !document.hasFocus());
  syncClock();
  // Somebody who arrives with Alt-Tab after a nudge finds the keyboard on it, once per nudge.
  if (!nudgeInWindow()) nudgeFocused = false;
  else if (!nudgeFocused && document.hasFocus()) {
    nudgeFocused = true;
    document.getElementById('nudge')?.focus();
  }
}

function listen(): void {
  ignoreSecondClicks();
  keepStillWhilePressed();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void forgetOldTasks();
      draw();
    }
    onAttention();
  });
  window.addEventListener('blur', onAttention);
  window.addEventListener('focus', () => {
    onAttention();
    void readAutostart();
  });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || (onMac() && e.metaKey)) || e.altKey) return;
    if (e.key >= '1' && e.key <= String(TABS.length)) {
      e.preventDefault();
      open(TABS[Number(e.key) - 1].view);
    } else if (e.key.toLowerCase() === 'm' && e.ctrlKey) {
      // Not Cmd+M: on a Mac that minimizes any window.
      e.preventDefault();
      void setCompact(!app.compact);
    }
  });
  document.addEventListener('contextmenu', (e) => {
    // The browser's menu ("Back", "Reload", "Print"...) has no place in an app. It stays where one can paste.
    if (!(e.target as Element).closest('input')) e.preventDefault();
  });
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (app.state.settings.theme !== 'auto') return;
    draw();
    syncPet();
  });
  // A reload of the page: count the minutes up to now. In a browser this is all there is.
  window.addEventListener('pagehide', () => {
    void savePosition.flush();
    void bankMinutes();
  });
}

/** The pet was dragged: its new place is saved once, when it has stopped moving. */
const savePosition = debounce(() => persist(), 500);

/** Settings says it too, so it does not take the place of what the person has to know about their own data. */
function sayPetFailed(): void {
  if (!mustStay(app.notice)) app.notice = { key: 'petFailed' };
}

/** What can be done here, as the system says it now. */
function canDo(info: PlatformInfo | null): void {
  const late = info?.hotkeys && !can().hotkeys;
  if (info?.petFailed && !can().petFailed) sayPetFailed();
  setPlatform(info);
  // Until now this desktop could have none.
  if (late && app.state.settings.hotkeys !== 'off') void applyHotkeys();
}

async function listenToSystem(): Promise<void> {
  await onPlatformChanged((info) => {
    canDo(info);
    draw();
    syncPet(true);
    syncTray(true);
    if (running()) void check(false, true);
  });
  // What changed since the first question, with nobody listening yet: a Linux desktop answers little by
  // little while it starts. Nothing is drawn yet, so it is enough to know it.
  canDo(await getPlatform());
  await onActiveWindowChanged(windowCameToFront);
  await onTrayCommand((cmd) => act(cmd));
  await onToastAction((action) => actFromToast(action));
  await onPetMoved((pos) => {
    app.state.settings.petPosition = pos;
    savePosition();
  });
  await onPowerSuspend((at) => {
    if (!running()) return;
    // Keep the minutes up to the moment the PC went to sleep, and save them.
    app.session = checkpointSession(app.session as Session, app.state.settings, at);
    markAsleep();
    saveCheckpoint(true);
  });
  await onPowerResume(() => {
    void forgetOldTasks();
    if (running()) void check(false, true);
  });
  await onUserReturned(userReturned);
  await onAppExiting(async () => {
    // A failed save must not stop the rest: the app quits anyway if exitReady() is late.
    await savePosition.flush()?.catch(() => {});
    await bankMinutes();
    // One more try for what could not be saved: a deletion, for one, would be loaded again at the next start.
    if (saveOwed()) await persist();
    // A nudge notification can name a page: none stays behind in the system's list.
    await clearToasts();
    await exitReady();
  });
}

// ---------- Start-up ----------

/** Older versions saved unknown tabs under the title of the page: take those names out, once. */
async function scrubOldHistory(): Promise<void> {
  const { state } = app;
  if (state.historyFormat === 2) return;
  const had = state.history.length > 0;
  state.history = scrubLegacyDistractions(state.history, state.settings.presets);
  state.historyFormat = 2;
  if (!had) return;
  // Twice, so the backup copy (the save before this one) has no titles either.
  await persist();
  await persist();
}

/** The session the last run left behind (a crash, a restart, an update, Quit). */
async function pickUpSession(): Promise<void> {
  const saved = await loadActiveSession();
  const last = app.state.lastBankedSessionStart;
  const left = restoreSession(saved, Date.now(), last);
  if (left.session) app.session = left.session;
  for (const { session, completed } of endedInFile(saved, last)) await bankSession(session, completed, session.lastTick);
  if (left.bank) {
    // Only what reaches the diary: minutes from before "Delete my diary" never do.
    const min = Math.floor(focusForHistoryMs(left.bank) / 60_000);
    await bankSession(left.bank, false, left.bank.lastTick);
    if (min >= 1) app.notice ??= { key: 'sessionBanked', vars: { min } };
  } else if (left.session) {
    app.notice ??= { key: 'sessionRestored' };
  } else if (left.discard) {
    // Already counted, finished or not a session: the task and detours in it must not stay on disk.
    await writeSession(null);
  }
}

/** Everybody who had pop_OUT before keeps their pet; they are told once that there are more. */
async function introducePets(): Promise<void> {
  const { state } = app;
  if (state.metMofle) return;
  state.metMofle = true;
  app.notice ??= { key: 'newPets', vars: { n: app.pets.length }, action: { label: 'newPetsSee', run: () => open('pets') } };
  await persist();
}

/** The rules come first: without them not even the saved settings can be read. */
async function startRules(): Promise<void> {
  const file = await fetch('popout.wasm');
  if (!file.ok) throw new Error(`popout.wasm: ${file.status}`);
  await initCore(await file.arrayBuffer());
}

async function init(): Promise<void> {
  fitPixels();
  setPlatform(await getPlatform());
  try {
    await startRules();
  } catch (error) {
    await cannotStart(error);
    return;
  }
  const [loaded, book] = await Promise.all([
    loadPersistedState(),
    fetch('art/pets.json').then((r) => r.json() as Promise<PetBook>),
  ]);
  setPetBook(book);
  app.state = withCurrentPets(loaded.state, book.pets.map((p) => p.id));
  await loadLines(lang()).catch(() => {});
  if (loaded.recovery) app.notice = { key: loaded.recovery === 'reset' ? 'stateReset' : 'stateRestored' };
  // It was given up while this page was not here to hear it (src-tauri/src/revive.rs).
  if (can().petFailed) sayPetFailed();
  app.shield = await getShieldStatus();
  app.compact = await isCompactWindow();

  await scrubOldHistory();
  await pickUpSession();
  await introducePets();
  // Too old to keep: gone from here, and now from the disk, or the next save would still leave them in the backup copy.
  if (loaded.dropped) await persistForgetting();

  const { state } = app;
  form.presetId = state.lastPresetId;
  form.goalMin = state.lastGoalMin || 25;

  whenNudgeChanges(() => {
    drawTop();
    onAttention();
    syncTray(true);
  });
  whenDressed(() => {
    draw();
    syncPet();
  });
  whenShieldChanges(() => saveCheckpoint(true));
  await onOverlayAction(({ action, target }) => (action === 'ready' ? sendPetAgain() : act(action, target)));
  if (isTauriEnv()) {
    state.settings.launchAtStartup = await getAutostart();
    // Written again so it has --autostart (older versions left it out) and the program of today. Not on
    // Linux: there it is a file the person may have changed (to start later, say), it was never without
    // the word, and Rust puts right the one whose program is gone.
    if (state.settings.launchAtStartup && can().system !== 'linux') void setAutostart(true);
    await setMinimizeToTrayPref(state.settings.minimizeToTray);
    if (can().hotkeys && state.settings.hotkeys !== 'off') void applyHotkeys();
    await listenToSystem();
  } else {
    await import('./preview.ts').then((m) => m.startPreview());
  }

  listen();
  draw();
  syncPet(true);
  syncTray(true);
  onAttention();

  // A crash or a forced quit can leave the network block on with no session using it: remove it
  // (Windows asks once). If the person says no, the strip above keeps a button for it.
  if (app.shield.osActive && !shieldInUse()) void removeShield('leftover');

  if (running()) {
    playAmbient();
    if (isTauriEnv()) await askWhatIsInFront();
    await check(true);
    syncTray(true);
  }
  await blockAgainOrSayHello();
}

/**
 * Quitting took the network block away. A session picked back up (after the check above, which may
 * have just finished it) needs it again, so Windows asks once more, and we say why.
 */
async function blockAgainOrSayHello(): Promise<void> {
  const { session, state } = app;
  const { settings } = state;
  const preset = session ? (settings.presets.find((p) => p.id === session.presetId) ?? session.presetSnapshot) : undefined;
  const plan = restoredSessionShieldPlan(session, blockModeHere(settings.blockMode), app.shield.osActive, preset, Date.now());
  const atLogin = await launchedAtLogin();
  if (plan) {
    if (app.notice?.key === 'sessionRestored') say({ key: 'sessionRestoredBlock' });
    // With the window in the tray, the question would come out of nowhere.
    if (await stayedHidden()) await showMainWindow();
    void turnOnShield(plan);
  } else if (atLogin && !state.trayHelloShown && (await speak({ kind: 'trayHello' }))) {
    // Only now: a hello that could not be shown is for the next time.
    state.trayHelloShown = true;
    await persist();
  }
}

void init();
