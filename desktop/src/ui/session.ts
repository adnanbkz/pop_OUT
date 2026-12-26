// The running session: starting, pausing, checking the window in front, and ending it.
// Nothing here runs on a clock of its own: the system tells us when the window changes, and one timer
// waits for the next moment something can happen (a nudge, a milestone, the end).
import {
  addTask,
  allowTargetInSession,
  checkpointSession,
  cleanTasks,
  createSession,
  creditTask,
  daysInARow,
  focusForHistoryMs,
  focusOnDayMs,
  forgetPast,
  forgetSessionHistory,
  liveFocusedMs,
  localDateKey,
  MAX_TRAY_RECENT,
  mergeSessionIntoHistory,
  nextDeadlineMs,
  pauseSession,
  recentToStart,
  rememberTask,
  resetForNewSession,
  resumeSession,
  setTaskDone,
  shortTask,
  teachPreset,
  withoutMissingPresets,
} from '../../../crates/popout-wasm/core.ts';
import { addToFeats, forgetCounts, type Days } from '../../../pets/achievements.ts';
import { forgetHours, growTogether, leavePet } from '../../../pets/growth.ts';
import {
  enforceWindowShield,
  getActiveWindow,
  isTauriEnv,
  recordAllowedWindow,
  returnToWork,
  setGlobalHotkeys,
  updateTrayState,
  watchUserReturn,
} from '../shared/bridge.ts';
import { Evaluator, type EvaluationResult } from '../shared/evaluation.ts';
import { refusedCombos } from '../shared/hotkeys.ts';
import type { Key } from '../shared/i18n.ts';
import { can, isManual } from '../shared/platform.ts';
import { setAmbientSound, stopAmbient } from '../shared/sound.ts';
import { saveActiveSession } from '../shared/storage.ts';
import type { ActiveWindow, Session } from '../shared/types.ts';
import { newsOf } from './achievements.ts';
import { app, aroundFeats, chosenPet, diaryDays, draw, lang, mustStay, persist, persistForgetting, running, say, settingsHere, tr, type Notice } from './app-state.ts';
import {
  answerNudge,
  closeAnyBubble,
  closeNudge,
  closePauseQuestion,
  forgetHeld,
  hasHeld,
  keepNudge,
  motivate,
  nudgeInWindow,
  nudgeToast,
  releaseHeldNews,
  resetPetPosition,
  setDesktopPet,
  setNudge,
  speak,
  syncMotivationTimer,
  syncPet,
  takeLesson,
  testBubble,
} from './bubbles.ts';
import { narrowShield, removeShield, shieldBusy, shieldForNewSession, shieldInUse } from './shield.ts';

export const today = () => localDateKey(Date.now());
export const newId = () => crypto.randomUUID();

// ---------- Saving the running session ----------

/** Between real changes (status, nudge, pause) the session is saved at most once a minute. */
const CHECKPOINT_MS = 60_000;
let lastSaveAt = 0;

/** Null clears it. Notes whether the network block is on: the next launch turns it on only if it was. */
export function writeSession(session: Session | null): Promise<void> {
  lastSaveAt = Date.now();
  return saveActiveSession(session, app.shield.osActive, app.unsaved);
}

/** So a crash, a reboot or an update can resume the session. */
export function saveCheckpoint(force: boolean): void {
  if (force || Date.now() - lastSaveAt >= CHECKPOINT_MS) void writeSession(running());
}

/** Count the minutes up to now (or up to `at`, when the PC goes to sleep) and save them. */
export async function bankMinutes(at = Date.now()): Promise<void> {
  if (!running()) return;
  app.session = checkpointSession(app.session as Session, app.state.settings, at);
  await writeSession(app.session);
}

/** When the last "ten minutes more" began. Its length is not the one to offer the next time. */
let extraStart = 0;

/** Add an ended session to the diary and to its task, and clear its file. */
export async function bankSession(s: Session, completed: boolean, at: number): Promise<void> {
  const { state } = app;
  const oldest = state.history[0]?.date;
  const before = diaryDays();
  state.history = mergeSessionIntoHistory(state.history, s, completed, at);
  if (s.taskId) {
    const day = localDateKey(at);
    const [all, today] = [focusForHistoryMs(s, completed), focusOnDayMs(s, completed, day)];
    const usual = s.startedAt === extraStart ? state.tasks?.find((task) => task.id === s.taskId)?.goalMin : undefined;
    const tasks = creditTask(state.tasks ?? [], s.taskId, all, s.presetId, usual ?? s.goalMin, day, today);
    // A profile deleted meanwhile must not come back on its task: its id holds its name.
    state.tasks = withoutMissingPresets({ ...state, tasks }, state.settings.presets).tasks;
  }
  growPets(s, focusForHistoryMs(s, completed), at);
  countFeats(s, completed, before, at);
  // Saved together with the diary, so a crash before the file is cleared can't count it twice.
  state.lastBankedSessionStart = s.startedAt;
  // Saving takes it out of the session's file. If that fails it stays there, as over, for the next start.
  app.unsaved = [...app.unsaved, { session: s, completed }];
  await persist();
  // The day that made room for this one must not stay in the backup copy.
  if (oldest && state.history[0]?.date !== oldest) await persistForgetting();
}

function seeFeats(): void {
  app.view = 'diary';
  draw();
  document.getElementById('feats')?.scrollIntoView?.();
}

function seePets(): void {
  app.view = 'pets';
  draw();
}

/** Before another pet comes: in the middle of a session, the minutes until now stay with this one. */
export function petLeaves(): void {
  const s = running();
  if (!s) return;
  const { state } = app;
  // Only to count: the session itself goes on as it was.
  const focused = focusForHistoryMs(checkpointSession(s, state.settings, Date.now()));
  state.together = leavePet(state.together, s.startedAt, chosenPet().id, focused);
}

/** Each pet that was there grows with its part of the session, and may evolve. The window says it of the one that is there. */
function growPets(s: Session, focused: number, at: number): void {
  const { state } = app;
  const pet = chosenPet();
  const { growth, evolved } = growTogether(state.growth ?? {}, state.together, {
    session: s.startedAt,
    pet: pet.id,
    focused,
    days: daysInARow(state.history, at),
    ours: app.pets.map((p) => p.id),
  });
  state.growth = growth;
  delete state.together;
  if (evolved.includes(pet.id) && !mustStay(app.notice)) {
    app.notice = { key: 'petEvolved', vars: { name: pet.name }, action: { label: 'petEvolvedSee', run: seePets } };
  }
}

/** After the pets have grown, since some achievements are about them. A pet that has just evolved is told first. */
function countFeats(s: Session, completed: boolean, before: Days, at: number): void {
  const { state } = app;
  // Those from before "Delete my diary" are gone, as in the history.
  const nudges = s.totalNudges - (s.forgottenNudges ?? 0);
  const { feats, won } = addToFeats(state.feats, { ms: focusForHistoryMs(s, completed), finished: completed, nudges, before }, aroundFeats(at));
  state.feats = feats;
  if (!won.length || mustStay(app.notice)) return;
  const news: Notice = { ...newsOf(won, { tr }), action: { label: 'featsSee', run: seeFeats } };
  app.notice = app.notice?.key === 'petEvolved' ? { ...app.notice, next: news } : news;
}

/** Takes out the tasks finished more than 7 days ago. True when there were some. */
function dropOldTasks(): boolean {
  const { state } = app;
  const kept = cleanTasks(state.tasks, Date.now());
  if (kept.length === (state.tasks?.length ?? 0)) return false;
  state.tasks = kept;
  return true;
}

/**
 * Starting does this too, but pop_OUT can stay open for weeks. So it is done again at moments that
 * happen anyway (somebody looks at the window, the computer wakes): no timer for it.
 */
export async function forgetOldTasks(): Promise<void> {
  if (!dropOldTasks()) return;
  draw('home');
  await persistForgetting();
}

// ---------- Checking the window in front ----------

let deadline: number | undefined;
let watchingReturn = false;
/** The rules give new objects every time, so what is inside is what counts. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The page in a browser has no windows to watch: ui/preview.ts puts its own here. */
let windowSource: () => Promise<ActiveWindow | null> = () => getActiveWindow().catch(() => app.latestWindow);
export function simulateWindow(source: () => ActiveWindow): void {
  windowSource = async () => source();
}

/** How many times the system has said by itself which window is in front. */
let told = 0;

/** The system says it by itself. */
export function windowCameToFront(win: ActiveWindow): void {
  told += 1;
  app.latestWindow = win;
  if (running()) void check(true);
}

/**
 * Asks the system. Its answer and what it says by itself can cross on their way, and then nothing here
 * tells which of the two is older: asking again does. The system says each thing once, so what is wrong
 * here would stay wrong until the person changes windows.
 */
export async function askWhatIsInFront(): Promise<void> {
  let before: number;
  let win: ActiveWindow | null;
  do {
    before = told;
    win = await windowSource();
  } while (told !== before);
  app.latestWindow = win;
}

const evaluator = new Evaluator({
  now: () => Date.now(),
  getSession: () => app.session,
  setSession: (next) => {
    app.session = next;
  },
  settings: settingsHere,
  readWindow: async (fromOsEvent, checkIdle) => {
    // The system is asked only at a deadline that needs it or when nothing is known yet.
    if (!isTauriEnv() || (!fromOsEvent && (checkIdle || !app.latestWindow))) await askWhatIsInFront();
    return app.latestWindow;
  },
  recordAllowed: () => void recordAllowedWindow(),
  enforceShield: (intercept, closeApp) => enforceWindowShield(intercept.processName, closeApp),
  showEvent: async (event) => void (await speak(event)),
  // The user is on track: a distraction nudge goes, a Shield notification stays (see toast.ts).
  closeNudge: () => closeNudge('back'),
});

export function check(fromOsEvent: boolean, checkIdle = false): Promise<void> {
  return evaluator.run(fromOsEvent, checkIdle, afterCheck).then(() => undefined);
}

/** What to do with a finished check: file a completed session, save, plan the next check. */
async function afterCheck({ before, out, now, alive }: EvaluationResult): Promise<void> {
  const { session } = app;
  if (out.justCompleted) {
    if (alive) {
      planNextCheck();
      stopAmbient();
      // A nudge still up has nothing left to answer. "You did it!" is another notification and stays.
      closeNudge('over');
    }
    // Filed even if the user already pressed another button: the goal was reached. And before
    // removing the network block, which can wait on a question from Windows.
    await bankSession(out.session, true, now);
    if (app.shield.osActive && !shieldInUse()) void removeShield('sessionEnd');
  } else if (alive && session) {
    // A break of five minutes ends on its own: the sound comes back with it.
    if (before.status === 'paused' && session.status !== 'paused') playAmbient();
    // Switching between two work apps changes nothing worth a write; once a minute covers it.
    saveCheckpoint(
      out.events.length > 0 ||
        before.status !== session.status ||
        !same(before.distractions, session.distractions) ||
        before.tempAllowed.length !== session.tempAllowed.length,
    );
    planNextCheck();
    if (hasHeld() && out.events.length === 0) await releaseHeldNews();
  }
  syncMotivationTimer();
  if (alive) refresh();
}

export function planNextCheck(): void {
  clearTimeout(deadline);
  deadline = undefined;
  const session = running();
  const next = session && nextDeadlineMs(session, app.state.settings, app.latestWindow, Date.now());
  // A timer that fires late after sleep needs no special case: the rules skip any gap longer than
  // the deadlines they plan (see maxObservedGapMs).
  if (next) deadline = window.setTimeout(() => void check(false, next.checkIdle), next.delayMs);
  // A forgotten pause with nobody at the computer has no next moment: the question waits for them.
  const waiting = session?.status === 'paused' && !next && !session.pauseReminded;
  watchReturn(session?.status === 'idle' || waiting);
}

/** Listen for "the user is back" only while they are away, so nothing listens to the mouse otherwise. */
function watchReturn(want: boolean): void {
  if (want === watchingReturn) return;
  watchingReturn = want;
  void watchUserReturn(want);
}

/** The system says somebody touched the mouse or unlocked the computer. */
export function userReturned(): void {
  if (watchingReturn) void check(false, true);
}

/** Something changed: the page, the pet and the tray say so. */
export function refresh(): void {
  keepNudge();
  draw();
  syncPet();
  syncTray();
}

// ---------- Starting ----------

export interface Start {
  task: string;
  presetId: string;
  goalMin: number;
}

/** `extra`: a few minutes more of what was being done, and not the length the person likes. */
export async function startSession({ task, presetId: wanted, goalMin }: Start, extra = false): Promise<void> {
  // Not while a session runs or Windows is still being asked about the network block.
  if (shieldBusy() || running()) return;
  const now = Date.now();
  const { state } = app;
  const { presets } = state.settings;
  // "Almost" can come after the profile was deleted. Then it is the first one, as on the home page.
  const presetId = (presets.find((p) => p.id === wanted) ?? presets[0]).id;
  const forgetting = dropOldTasks();
  const added = addTask(state.tasks ?? [], { id: newId(), text: task }, today());
  if (added) state.tasks = added.tasks;
  state.lastPresetId = presetId;
  if (extra) extraStart = now;
  else {
    state.lastGoalMin = goalMin;
    state.recentTasks = rememberTask(state.recentTasks, { task, presetId, goalMin });
  }
  app.ending = null;
  if (app.notice && isAboutSession(app.notice)) app.notice = null;
  await (forgetting ? persistForgetting() : persist());

  const preset = state.settings.presets.find((p) => p.id === presetId);
  app.session = createSession(presetId, task, goalMin, now, preset, added?.task.id);
  playAmbient();
  forgetHeld();
  resetForNewSession();
  await shieldForNewSession(presetId, now, goalMin);
  await askWhatIsInFront();
  await check(true);
  saveCheckpoint(true);
  planNextCheck();
  syncTray(true);
}

/** From the tray: the same task, profile and length as the last time. */
async function startRecent(index: number): Promise<void> {
  const saved = app.state.recentTasks?.[index];
  const next = saved ? recentToStart(saved, app.state.settings.presets) : null;
  if (!next || running() || shieldBusy()) return;
  if (app.session) leave();
  await startSession(next);
}

export function playAmbient(): void {
  const { ambientSound, ambientVolume } = app.state.settings;
  const session = running();
  if (ambientSound !== 'off' && session && session.status !== 'paused') setAmbientSound(ambientSound, ambientVolume);
  else stopAmbient();
}

// ---------- During ----------

function afterPause(): void {
  closePauseQuestion();
  playAmbient();
  saveCheckpoint(true);
  syncMotivationTimer();
  planNextCheck();
  refresh();
  syncTray(true);
}

/** `pause`: what the button said. The break may have ended on its own while it was pressed. */
export function togglePause(pause?: boolean): void {
  const session = running();
  if (!session) return;
  const now = Date.now();
  const paused = session.status === 'paused';
  if (pause === paused) return;
  app.session = paused ? resumeSession(session, now) : pauseSession(session, null, now, app.state.settings.idleMinutes);
  if (!paused) closeNudge();
  afterPause();
  // Going on from the tray or the pet's menu fires no window event, so look at the window now
  // instead of waiting for the next change of app.
  if (paused) void check(false, true);
}

export function takeBreak(min = 5): void {
  const session = running();
  if (!session) return;
  app.session = pauseSession(session, min, Date.now(), app.state.settings.idleMinutes);
  closeNudge();
  afterPause();
}

export function allowForSession(target: string): void {
  const session = running();
  if (!session) return;
  app.session = allowTargetInSession(session, target);
  // With its window already put away nothing else changes, so the look that follows would save nothing.
  saveCheckpoint(true);
  void check(true);
}

/** "Always allow in {profile}": add the app or site to the profile, then look at the window again. */
async function allowForever(target: string): Promise<void> {
  const learn = takeLesson(target);
  const { presets } = app.state.settings;
  const at = learn ? presets.findIndex((p) => p.id === learn.presetId) : -1;
  if (!learn || at < 0) {
    // Nothing to learn (an older nudge, or the profile is gone): still allow it for this session.
    allowForSession(target);
    return;
  }
  presets[at] = teachPreset(presets[at], learn.entries, 'allow');
  await profileChanged();
}

/** A profile changed: save it and apply it to the running session at once. */
export async function profileChanged(): Promise<void> {
  await persist();
  draw();
  if (!running()) return;
  void check(true);
  void narrowShield();
}

/** Said about a session: old news once it is over. */
export const isAboutSession = (notice: Notice): boolean => /^(sessionRestored|back)/.test(notice.key);

const BACK_TROUBLE = { same: 'backSameWindow', gone: 'backNoWindow', refused: 'backRefused' } as const;

async function takeBack(): Promise<void> {
  answerNudge();
  // The test bubble has the same button, and nowhere to go back to.
  if (!running() || !can().goBack) return;
  const went = await returnToWork();
  // The work is another tab of this same browser window, or its window was closed: we can't go there.
  if (went !== 'done') say({ key: BACK_TROUBLE[went] });
}

// ---------- Ending ----------

/** The user leaves (`stopped`) or says it is done before the time is up (`finished`). */
export async function endSession(kind: 'finished' | 'stopped', reply?: Key): Promise<void> {
  const session = running();
  if (!session) return;
  const now = Date.now();
  stopAmbient();
  // Whatever the pet was saying was about a session that is over.
  closeAnyBubble();
  // End and file it first: removing the network block can wait on a question from Windows, and the
  // session must not keep reacting to window changes (or lose its minutes) meanwhile.
  const ended = checkpointSession(session, app.state.settings, now);
  app.session = null;
  forgetHeld();
  planNextCheck();
  syncMotivationTimer();
  // Less than a minute is a slip of the hand, not a finished session.
  const completed = kind === 'finished' && ended.focusedMs >= 60_000;
  if (kind === 'finished' && ended.taskId) app.state.tasks = setTaskDone(app.state.tasks ?? [], ended.taskId, true, now);
  await bankSession(ended, completed, now);
  app.ending = {
    kind,
    task: ended.task,
    taskId: ended.taskId,
    presetId: ended.presetId,
    focusedMs: ended.focusedMs,
    reply,
  };
  refresh();
  syncTray(true);
  if (app.shield.osActive) await removeShield('sessionEnd');
}

/** After the time is up: did you finish it? */
export async function answerFinish(answer: 'yes' | 'almost' | 'later'): Promise<void> {
  const session = app.session;
  if (!session?.done) return;
  if (answer === 'yes' && session.taskId) {
    app.state.tasks = setTaskDone(app.state.tasks ?? [], session.taskId, true, Date.now());
    await persist();
  }
  leave();
  if (answer === 'almost') await startSession({ task: session.task, presetId: session.presetId, goalMin: 10 }, true);
}

/** Back to the start: the page has nothing more to say about the last session. */
export function leave(): void {
  if (running()) return;
  app.session = null;
  app.ending = null;
  refresh();
  syncTray(true);
}

/**
 * "Delete my diary": the days, the recent tasks, the finished ones and what the running session has
 * gathered until now. What is still to do stays on the list: that is not the past.
 */
export function forgetDiary(): Promise<void> {
  // A check may be about to file a session that reached its goal: deleted before that, it would be back.
  return evaluator.between(deleteDiary);
}

async function deleteDiary(): Promise<void> {
  const { state } = app;
  state.feats = forgetCounts(state.feats, aroundFeats(Date.now()));
  state.history = [];
  state.recentTasks = [];
  state.tasks = forgetPast(state.tasks ?? []);
  state.growth = forgetHours(state.growth ?? {});
  delete state.together;
  app.unsaved = [];
  // It would add its minutes and detours from before when it ends.
  if (running()) app.session = forgetSessionHistory(running() as Session, state.settings, Date.now());
  await writeSession(running());
  // No older copy (state.json.bak, a damaged file kept aside) may keep what was just deleted.
  await persistForgetting(true);
  refresh();
  syncTray(true);
}

// ---------- Tray, shortcuts and answers from outside ----------

/** "On task" is something only a system that sees the apps can say. */
export const statusWords = (s: Session): Key => (s.status === 'focus' && isManual() ? 'whereManual' : `status_${s.status}`);

let lastTraySync = 0;
let lastTrayMenu = '';

/** The minutes left can wait. What the menu offers (Pause, Resume or a new start) never does. */
export function syncTray(force = false): void {
  const now = Date.now();
  const { session, state } = app;
  const live = running();
  const paused = live?.status === 'paused';
  const menu = `${live !== null}|${paused}`;
  if (!isTauriEnv() || (!force && menu === lastTrayMenu && now - lastTraySync < 15_000)) return;
  lastTraySync = now;
  lastTrayMenu = menu;
  const recent = live
    ? []
    : (state.recentTasks ?? [])
        .slice(0, MAX_TRAY_RECENT)
        .map((r) => tr('trayStartRecent', { task: shortTask(r.task), min: r.goalMin }));
  let tip = `pop_OUT · ${tr('tagline')}`;
  if (session?.done) tip = `pop_OUT · ${tr('status_done')}`;
  if (live) {
    const left = live.goalMin * 60_000 - liveFocusedMs(live, now, state.settings.idleMinutes);
    tip = `pop_OUT · ${tr('trayLeft', { min: Math.max(0, Math.ceil(left / 60_000)) })} · ${tr(statusWords(live))}`;
  }
  // The system draws the tray's menu, and an old one could show the marks of Arabic (isolate) as boxes.
  const plain = (text: string) => text.replace(/[\u2068\u2069]/g, '');
  void updateTrayState(plain(tip), lang(), paused, live !== null, nudgeInWindow() !== null, recent.map(plain), state.settings.hotkeys);
}

/** Combinations the system refused the last time (another app has them). */
export let refusedHotkeys: string[] = [];

let applying = Promise.resolve();

/** One at a time and in order: the last one asked for is the one that stays, with its own answer. */
export function applyHotkeys(): Promise<void> {
  applying = applying.then(async () => {
    const mode = app.state.settings.hotkeys;
    refusedHotkeys = refusedCombos(mode, await setGlobalHotkeys(mode));
    draw('settings');
    syncTray(true);
  });
  return applying;
}

/** An answer or an order from the pet, a notification, the tray or this window. */
export function act(action: string, target: string | null = null): void {
  if (action.startsWith('start:')) void startRecent(Number(action.slice('start:'.length)));
  switch (action) {
    case 'dismiss':
    case 'dismiss-nudge':
      answerNudge();
      break;
    case 'take-back':
      void takeBack();
      break;
    case 'break5':
      takeBreak();
      break;
    case 'resume':
      if (running()?.status === 'paused') togglePause();
      break;
    case 'toggle-pause':
      togglePause();
      break;
    case 'stop':
      void endSession('stopped');
      break;
    case 'allow-once':
      setNudge(null);
      closeNudge();
      if (target) allowForSession(target);
      break;
    case 'always-allow':
      setNudge(null);
      closeNudge();
      if (target) void allowForever(target);
      break;
    case 'motivate-now':
      void motivate('user');
      break;
    case 'reset-pos':
      void resetPetPosition();
      break;
    case 'hide-pet':
      void setDesktopPet(false);
      break;
    case 'toggle-pet':
      void setDesktopPet(!app.state.settings.desktopPetEnabled);
      break;
    case 'test-pop':
      void testBubble();
      break;
    case 'dismiss-bubble':
      closeAnyBubble();
      break;
    case 'restore-shield':
      void removeShield('userRestore');
      break;
  }
}

/** A notification's buttons answer what that notification named. */
export function actFromToast(action: string): void {
  act(action, nudgeToast.allowTarget());
}
