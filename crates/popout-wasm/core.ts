// The shared rules of pop_OUT (crates/popout-core), with the names and types they had in TypeScript.
//
//   await initCore(bytes);                    once, with the contents of popout.wasm
//   const out = evaluateTick(session, settings, win, Date.now());
//
// Values are copied in and out as JSON: what you pass is never changed, and what you get is new.
// Nothing here loads anything: the app passes the bytes, which travel inside its own bundle.
import type { BrainEvent } from '../../windows/src/shared/brain.ts';
import type {
  ActiveWindow,
  BlockMode,
  DailyStat,
  Lang,
  Preset,
  RecentTask,
  Sees,
  Session,
  Settings,
  ShieldPlan,
  ShieldStatus,
  Status,
  Task,
  Tone,
} from '../../windows/src/shared/types.ts';

export type { ActiveWindow, BrainEvent, DailyStat, Preset, RecentTask, Session, Settings, ShieldPlan, ShieldStatus, Status, Task, Tone };

// ---------- the door to the library ----------

interface Exports {
  memory: WebAssembly.Memory;
  reserve(length: number): number;
  call(): number;
  answer_at(): number;
}

let core: Exports | null = null;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function initCore(bytes: BufferSource): Promise<void> {
  // The file imports nothing: it could not reach the network or the screen even if it wanted to.
  const { instance } = await WebAssembly.instantiate(bytes, {});
  core = instance.exports as unknown as Exports;
  sentZone = '';
}

function ask(question: string): unknown {
  if (!core) throw new Error('call initCore() before using the rules');
  const bytes = encoder.encode(question);
  const at = core.reserve(bytes.length);
  // A new view every time: the memory can move when it grows.
  new Uint8Array(core.memory.buffer, at, bytes.length).set(bytes);
  const length = core.call();
  const answer = decoder.decode(new Uint8Array(core.memory.buffer, core.answer_at(), Math.abs(length)));
  if (length < 0) throw new Error(answer);
  return JSON.parse(answer);
}

/**
 * Half an emoji, left by cutting a text in the middle of it, is not valid outside JavaScript.
 * JSON.stringify writes it as \ud83d and a whole one as it is, so only halves are found here. The
 * other escapes are matched too, to tell it from a text that has those same letters after a \.
 */
const mended = (json: string) => json.replace(/\\(ud[89a-f][0-9a-f]{2}|.)/g, (escape, what: string) => (what.length > 1 ? '\ufffd' : escape));

/** Calls a rule by its name. The functions below are the same with types. */
export function call(name: string, args: unknown[]): unknown {
  const question = JSON.stringify([name, ...args]);
  return ask(question.includes('\\ud') ? mended(question) : question);
}

// ---------- the local time zone ----------

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** JavaScript has no dates after this (year 275760), less the days that useZone looks ahead. */
const LAST_MOMENT = 8.64e15 - 500 * DAY;
let sentZone = '';

const minutesAhead = (at: number) => -new Date(at).getTimezoneOffset();

/**
 * Tells the library how the local clock runs around these moments. Asking the system costs almost
 * nothing, so it is done every time: the user can travel or change the clock with the app open.
 * Days further back need no table, because they are counted on the calendar.
 */
function useZone(from: number, to = from): void {
  // A damaged moment has no date, and looking for its clock change would never end.
  if (!(Math.abs(from) < LAST_MOMENT && Math.abs(to) < LAST_MOMENT)) return;
  const start = Math.floor(from / DAY) * DAY - DAY;
  const end = Math.min(to, from + 400 * DAY) + 2 * DAY;
  const changes = [[start, minutesAhead(start)]];
  for (let day = start; day < end; day += DAY) {
    let [low, high] = [day, day + DAY];
    if (minutesAhead(low) === minutesAhead(high)) continue;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (minutesAhead(middle) === minutesAhead(low)) low = middle;
      else high = middle;
    }
    changes.push([high, minutesAhead(high)]);
  }
  const zone = JSON.stringify(changes);
  if (zone === sentZone) return;
  ask(`["setZone",${zone}]`);
  sentZone = zone;
}

// ---------- constants ----------
// The same as in the library; a test compares them (test.mjs).

export const BACK_ON_TRACK_MS = 20_000;
export const MAX_NUDGES = 3;
export const MAX_NUDGES_SOFT = 2;
export const UNLISTED_GRACE = 2;
export const PAUSE_REMINDER_MS = 15 * 60_000;
export const IDLE_RECHECK_MS = [30_000, 60_000, 120_000];
export const RESUME_WINDOW_MS = HOUR;
export const INTERCEPT_REPEAT_MS = 2_500;
export const SHIELD_PLAN_MARGIN_MS = 5 * 60_000;
export const TIMELINE_LIMIT = 200;
export const RECENT_LIMIT = 5;
export const MAX_TRAY_RECENT = 3;
export const MAX_TASK_TEXT = 90;
export const MAX_OPEN_TASKS = 20;
export const OTHER_SITE_KEY = '@other-site';
export const OTHER_APP_KEY = '@other-app';
export const OTHER_LEGACY_KEY = '@other';

// ---------- sessions ----------

export interface ShieldIntercept {
  processName: string;
  target: string;
  isBrowser: boolean;
}

export interface EngineOutput {
  session: Session;
  events: BrainEvent[];
  justCompleted: boolean;
  shieldIntercept: ShieldIntercept | null;
  recordAllowed: boolean;
}

export interface ScheduledDeadline {
  delayMs: number;
  checkIdle: boolean;
}

export interface RestoredSession {
  session: Session | null;
  bank: Session | null;
  discard: boolean;
}

/** Only what the rules read, and only the preset in use: the rest would travel for nothing. */
function needed(settings: Settings, session?: Session | null): object {
  const { graceSeconds, nudgeRepeatSeconds, idleMinutes, blockMode, tone, desktopPetEnabled, motivationIntervalMin } = settings;
  const preset = session && settings.presets.find((p) => p.id === session.presetId);
  const presets = preset ? [preset] : [];
  return { graceSeconds, nudgeRepeatSeconds, idleMinutes, blockMode, tone, desktopPetEnabled, motivationIntervalMin, presets };
}

/** The settings of somebody new. */
export const defaultSettings = (lang: Lang) => call('defaultSettings', [lang]) as Settings;

export const createSession = (presetId: string, task: string, goalMin: number, now: number, preset?: Preset, taskId?: string) =>
  call('createSession', [presetId, task, goalMin, now, preset, taskId]) as Session;

export function pauseSession(session: Session, minutes: number | null, now: number, idleMinutes?: number): Session {
  useZone(session.lastTick, now);
  return call('pauseSession', [session, minutes, now, idleMinutes]) as Session;
}

export const resumeSession = (session: Session, now: number) => call('resumeSession', [session, now]) as Session;
export const allowTargetInSession = (session: Session, target: string) => call('allowTargetInSession', [session, target]) as Session;
export const idleThresholdMs = (session: Session, settings: Settings) => call('idleThresholdMs', [session, needed(settings)]) as number;
export const maxObservedGapMs = (idleMinutes: number) => call('maxObservedGapMs', [idleMinutes]) as number;

export function evaluateTick(session: Session, settings: Settings, win: ActiveWindow | null, now: number): EngineOutput {
  useZone(session.lastTick, now);
  return call('evaluateTick', [session, needed(settings, session), win, now]) as EngineOutput;
}

export const secondsUntilNudge = (session: Session, settings: Settings, now: number) =>
  call('secondsUntilNudge', [session, needed(settings), now]) as number | null;
export const nextDeadlineMs = (session: Session, settings: Settings, win: ActiveWindow | null, now: number) =>
  call('nextDeadlineMs', [session, needed(settings), win, now]) as ScheduledDeadline | null;
export const liveFocusedMs = (session: Session, now: number, idleMinutes?: number) =>
  call('liveFocusedMs', [session, now, idleMinutes]) as number;

export function checkpointSession(session: Session, settings: Settings, at: number): Session {
  useZone(session.lastTick, at);
  return call('checkpointSession', [session, needed(settings), at]) as Session;
}

export const skipUnobservedTime = (session: Session, now: number) => call('skipUnobservedTime', [session, now]) as Session;
export const sessionForDisk = (session: Session, networkBlockOn = false) => call('sessionForDisk', [session, networkBlockOn]) as Session;
export const restoreSession = (saved: unknown, now: number, lastBankedStart?: number) =>
  call('restoreSession', [saved, now, lastBankedStart]) as RestoredSession;
export const focusScorePercent = (session: Session) => call('focusScorePercent', [session]) as number;

/**
 * The end of a session before its goal, with the time up to now counted. `focusedMs` is what the
 * task gets: the same as the statistics, so nothing for a misclick.
 */
export function stopSession(session: Session, settings: Settings, now: number) {
  useZone(session.lastTick, now);
  return call('stopSession', [session, needed(settings), now]) as { session: Session; focusedMs: number; taskId?: string };
}

/** The tone of settings saved by any version. */
export const toneOfSaved = (settings: unknown) => call('toneOfSaved', [settings]) as Tone;

// ---------- one check, with what it remembers from the last one ----------

export const markAsleep = () => void call('markAsleep', []);
export const resetForNewSession = () => void call('resetForNewSession', []);

/** `enforce`: put the window of `out.shieldIntercept` away now. Null when the session is over. */
export function checkWindow(session: Session, settings: Settings, win: ActiveWindow | null, now: number) {
  useZone(session.lastTick, now);
  return call('checkWindow', [session, needed(settings, session), win, now]) as { before: Session; out: EngineOutput; enforce: boolean } | null;
}

/** After putting it away: the session with one more, and what the pet says. */
export const countShieldBlock = (session: Session, intercept: ShieldIntercept) =>
  call('countShieldBlock', [session, intercept]) as [Session, BrainEvent];

// ---------- the calendar and the statistics ----------

export interface InsightsSummary {
  todayMin: number;
  weekMin: number;
  streakDays: number;
  sessionsDone: number;
  last7Days: Array<{ date: string; label: string; minutes: number; isToday: boolean }>;
  topDistractions: Array<{ name: string; count: number }>;
}

export interface DiaryDay {
  date: string;
  minutes: number;
  when: 'past' | 'today' | 'future';
}

export interface DiaryWeek {
  days: DiaryDay[];
  minutes: number;
  sessions: number;
  detours: Array<{ name: string; count: number }>;
  older: boolean;
}

/** The last 60 days, today last. `repaired`: missed, but it does not break the row. */
export interface Diary {
  chain: number;
  days: Array<{ date: string; minutes: number; sessions: number; good: boolean; repaired?: boolean }>;
}

function callAt(now: number, name: string, args: unknown[]): unknown {
  useZone(now);
  return call(name, args);
}

export const localDateKey = (now: number) => callAt(now, 'localDateKey', [now]) as string;
export const localDateKeyDaysAgo = (now: number, daysAgo: number) => callAt(now, 'localDateKeyDaysAgo', [now, daysAgo]) as string;

export function splitAcrossDays(start: number, ms: number): Array<[string, number]> {
  useZone(start, start + ms);
  return call('splitAcrossDays', [start, ms]) as Array<[string, number]>;
}

export const scrubLegacyDistractions = (history: DailyStat[], presets: Preset[]) =>
  call('scrubLegacyDistractions', [history, presets]) as DailyStat[];

export function forgetSessionHistory(session: Session, settings: Settings, now: number): Session {
  useZone(session.lastTick, now);
  return call('forgetSessionHistory', [session, needed(settings), now]) as Session;
}

export const focusForHistoryMs = (session: Session, completed = false) => call('focusForHistoryMs', [session, completed]) as number;
export const focusOnDayMs = (session: Session, completed: boolean, day: string) => call('focusOnDayMs', [session, completed, day]) as number;
export const mergeSessionIntoHistory = (history: DailyStat[], session: Session, completed: boolean, now: number) =>
  callAt(now, 'mergeSessionIntoHistory', [history, session, completed, now]) as DailyStat[];
export const computeInsights = (history: DailyStat[], now: number) => callAt(now, 'computeInsights', [history, now]) as InsightsSummary;
export const weekOf = (history: DailyStat[], now: number, weeksAgo: number, firstDay: number) =>
  callAt(now, 'weekOf', [history, now, weeksAgo, firstDay]) as DiaryWeek;
export const daysInARow = (history: DailyStat[], now: number) => callAt(now, 'daysInARow', [history, now]) as number;
export const computeDiary = (history: DailyStat[], now: number) => callAt(now, 'computeDiary', [history, now]) as Diary;

// ---------- tasks of the day ----------

/** `day`: YYYY-MM-DD, local. */
export function todayList(tasks: Task[], day: string): Task[] {
  const [year, month, date] = day.split('-').map(Number);
  useZone(new Date(year, month - 1, date, 12).getTime());
  return call('todayList', [tasks, day]) as Task[];
}

export const addTask = (tasks: Task[], task: { id: string; text: string }, day: string) =>
  call('addTask', [tasks, task, day]) as { tasks: Task[]; task: Task } | null;
export const setTaskDone = (tasks: Task[], id: string, done: boolean, now: number) => call('setTaskDone', [tasks, id, done, now]) as Task[];
export const renameTask = (tasks: Task[], id: string, text: string) => call('renameTask', [tasks, id, text]) as Task[];
export const removeTask = (tasks: Task[], id: string) => call('removeTask', [tasks, id]) as Task[];
export const moveTask = (tasks: Task[], id: string, to: number) => call('moveTask', [tasks, id, to]) as Task[];
export const creditTask = (tasks: Task[], id: string, focusedMs: number, presetId: string, goalMin: number, day: string, dayMs = focusedMs) =>
  call('creditTask', [tasks, id, focusedMs, presetId, goalMin, day, dayMs]) as Task[];
export const workedOnDay = (task: Task, day: string) => call('workedOnDay', [task, day]) as number;
export const forgetPast = (tasks: Task[]) => call('forgetPast', [tasks]) as Task[];
export const cleanTasks = (raw: unknown, now: number) => call('cleanTasks', [raw, now]) as Task[];
export const carriedDays = (task: Task, day: string) => call('carriedDays', [task, day]) as number;
/** `again`: offer a session this many minutes long to finish it. */
export const answerFinish = (tasks: Task[], id: string, answer: 'yes' | 'almost' | 'later', now: number) =>
  call('answerFinish', [tasks, id, answer, now]) as { tasks: Task[]; again?: number };

// ---------- windows and presets ----------

export type WindowVerdict = 'focus' | 'distracted' | 'neutral';

export interface WindowEvaluation {
  verdict: WindowVerdict;
  target: string;
  statsKey: string;
  explicitlyBlocked: boolean;
  /** Unlisted: on no list, so the preset's "allow unknown" switches decided. */
  reason: 'allowed' | 'blocked' | 'unlisted' | 'neutral';
}

export interface PresetEntries {
  apps: string[];
  sites: string[];
}

export const normalizeEntry = (raw: string) => call('normalizeEntry', [raw]) as string;
export const normalizeProcess = (process: string) => call('normalizeProcess', [process]) as string;
export const isBrowserProcess = (process: string) => call('isBrowserProcess', [process]) as boolean;
/** `preset`: its site names are never taken for the name of an Edge profile. */
export const cleanBrowserTitle = (title: string, preset?: Preset) => call('cleanBrowserTitle', [title, preset]) as string;
export const isNeutralWindow = (win: ActiveWindow, preset?: Preset) => call('isNeutralWindow', [win, preset]) as boolean;
export const friendlyTarget = (win: ActiveWindow, preset?: Preset) => call('friendlyTarget', [win, preset]) as string;
export const evaluateActiveWindow = (win: ActiveWindow, preset: Preset, tempAllowed: string[] = []) =>
  call('evaluateActiveWindow', [win, preset, tempAllowed]) as WindowEvaluation;
export const isSafeDetourLabel = (name: string) => call('isSafeDetourLabel', [name]) as boolean;
export const defaultPresets = (lang: Lang) => call('defaultPresets', [lang]) as Preset[];
/** `sees`: how much the system told about that window (see ActiveWindow). */
export const entriesForWindow = (processName: string, windowTitle: string, preset?: Preset, sees?: Sees) =>
  call('entriesForWindow', [processName, windowTitle, preset, sees]) as PresetEntries | null;
export const entriesForDetour = (name: string) => call('entriesForDetour', [name]) as PresetEntries | null;
export const sameEntry = (a: string, b: string) => call('sameEntry', [a, b]) as boolean;
export const teachPreset = (preset: Preset, entries: PresetEntries, as: 'allow' | 'block') => call('teachPreset', [preset, entries, as]) as Preset;
export const presetTreats = (preset: Preset, entries: PresetEntries) => call('presetTreats', [preset, entries]) as 'allow' | 'block' | null;
/** For tests: forget the names of Edge profiles learned so far. */
export const forgetLearnedBrowserProfiles = () => void call('forgetLearnedBrowserProfiles', []);

// ---------- Focus Shield ----------

export type IpValidationResult =
  | { ok: true; normalized: string; family: 'v4' | 'v6'; isCidr: boolean }
  | { ok: false; reason: 'invalid' | 'protected_local' | 'too_broad' };

export const isProtectedProcess = (process: string) => call('isProtectedProcess', [process]) as boolean;
export const isProtectedDomain = (domain: string) => call('isProtectedDomain', [domain]) as boolean;
export const validateIpOrCidr = (raw: string) => call('validateIpOrCidr', [raw]) as IpValidationResult;
export const extractBlockDomains = (blockedKeywords: string[]) => call('extractBlockDomains', [blockedKeywords]) as string[];
export const buildShieldPlan = (preset: Preset, expiresAtMs: number) => call('buildShieldPlan', [preset, expiresAtMs]) as ShieldPlan;
export const sessionShieldPlan = (preset: Preset, now: number, leftMs: number) =>
  call('sessionShieldPlan', [preset, now, leftMs]) as ShieldPlan | null;
export const restoredSessionShieldPlan = (session: Session | null, blockMode: BlockMode, osActive: boolean, preset: Preset | undefined, now: number) =>
  call('restoredSessionShieldPlan', [session, blockMode, osActive, preset, now]) as ShieldPlan | null;
export const shieldPlanAfterTeaching = (installed: ShieldStatus, preset: Preset, fallbackExpiresAtMs: number) =>
  call('shieldPlanAfterTeaching', [installed, preset, fallbackExpiresAtMs]) as ShieldPlan | null;

// ---------- the bar at the end, recent tasks and bubbles ----------

export type Segment = [Status, number];
export type RecapKind = 'focus' | 'drift' | 'away';

export interface Recap {
  parts: Array<{ kind: RecapKind; ms: number }>;
  focusPct: number;
  driftPct: number;
  awayPct: number;
}

export const addToTimeline = (timeline: Segment[] | undefined, status: Status, ms: number) =>
  call('addToTimeline', [timeline, status, ms]) as Segment[];
export const cleanTimeline = (raw: unknown) => call('cleanTimeline', [raw]) as Segment[];
export const recapKind = (status: Status) => call('recapKind', [status]) as RecapKind;
export const recapOf = (timeline: Segment[] | undefined) => call('recapOf', [timeline]) as Recap | null;
export const topDetour = (distractions: Record<string, number>) => call('topDetour', [distractions]) as string | null;

export const rememberTask = (list: RecentTask[] | undefined, next: RecentTask) => call('rememberTask', [list, next]) as RecentTask[];
export const cleanRecentTasks = (raw: unknown) => call('cleanRecentTasks', [raw]) as RecentTask[];
export const recentToStart = (recent: RecentTask, presets: Preset[]) => call('recentToStart', [recent, presets]) as RecentTask | null;
export const shortTask = (task: string, max?: number) => call('shortTask', [task, max]) as string;

/** Everything else in `saved` stays as it is. */
export function withoutMissingPresets<T extends { lastPresetId: string; recentTasks?: RecentTask[]; tasks?: Task[] }>(
  saved: T,
  presets: Preset[],
): T {
  const { lastPresetId, recentTasks, tasks } = saved;
  return { ...saved, ...(call('withoutMissingPresets', [{ lastPresetId, recentTasks, tasks }, presets]) as object) };
}

export interface BubblePlan {
  show: boolean;
  hold: boolean;
  allowWalk: boolean;
}

export interface NudgeMirror {
  text: string;
  offerBreak: boolean;
  allowTarget: string | null;
  alwaysAllowLabel?: string | null;
}

export const keepNudgeMirror = (mirror: NudgeMirror | null, session: Session | null) =>
  call('keepNudgeMirror', [mirror, session]) ? mirror : null;
export const needsBusyCheck = (kind: BrainEvent['kind'], wantsWalk: boolean) => call('needsBusyCheck', [kind, wantsWalk]) as boolean;
export const planBubble = (kind: BrainEvent['kind'], busy: boolean, userAsked: boolean) => call('planBubble', [kind, busy, userAsked]) as BubblePlan;
export const releaseHeld = (held: BrainEvent | null, session: Session | null) =>
  call('releaseHeld', [held, session]) as { show: BrainEvent | null; keep: boolean };
export const wantsMotivationTimer = (settings: Settings, session: Session | null) =>
  call('wantsMotivationTimer', [needed(settings), session]) as boolean;
export const mayShowScheduledMotivation = (settings: Settings, session: Session | null) =>
  call('mayShowScheduledMotivation', [needed(settings), session]) as boolean;
