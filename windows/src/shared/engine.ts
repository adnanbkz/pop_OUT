// Pure, deterministic focus session engine + local analytics aggregator.
// No DOM, no timers, no side effects — returns structured events for the UI / overlay / tray.
import type { BrainEvent } from './brain.ts';
import { detectLang } from './i18n.ts';
import {
  defaultPresets,
  evaluateActiveWindow,
  isBrowserProcess,
  isSafeDetourLabel,
  normalizeEntry,
  OTHER_LEGACY_KEY,
} from './match.ts';
import { isProtectedProcess } from './shield.ts';
import { addToTimeline, cleanTimeline } from './timeline.ts';
import type { ActiveWindow, DailyStat, Lang, Preset, Session, Settings, Status } from './types.ts';

export function defaultSettings(lang: Lang = detectLang()): Settings {
  return {
    lang,
    theme: 'auto',
    petId: 'mofle',
    presets: defaultPresets(lang),
    graceSeconds: 30,
    nudgeRepeatSeconds: 120,
    idleMinutes: 5,
    overlayCorner: 'bottom-right',
    desktopPetEnabled: true,
    petSize: 'sm',
    petPosition: null,
    motivationIntervalMin: 15,
    motivationPhrases: [],
    tone: 'normal',
    soundEnabled: true,
    ambientSound: 'off',
    ambientVolume: 0.35,
    blockMode: 'shield',
    shieldCloseApps: false,
    minimizeToTray: true,
    launchAtStartup: false,
    hotkeys: 'off',
  };
}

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

export function createSession(
  presetId: string,
  task: string,
  goalMin: number,
  now: number,
  preset?: Preset,
): Session {
  return {
    presetId,
    presetSnapshot: preset ? clonePreset(preset) : undefined,
    task: task.trim() || '…',
    goalMin: Math.max(1, Math.min(600, Math.round(goalMin))),
    focusedMs: 0,
    distractedMs: 0,
    status: 'neutral',
    since: now,
    lastTick: now,
    startedAt: now,
    currentTarget: '',
    currentProcess: '',
    currentTitle: '',
    distractions: {},
    shieldBlocks: 0,
    tempAllowed: [],
    streakNudges: 0,
    totalNudges: 0,
    lastNudgeAt: null,
    lastMilestone: 0,
    pausedUntil: null,
    done: false,
  };
}

function clonePreset(p: Preset): Preset {
  return {
    ...p,
    apps: [...p.apps],
    browserKeywords: [...p.browserKeywords],
    blockedKeywords: [...p.blockedKeywords],
    blockedIps: [...(p.blockedIps ?? [])],
  };
}

export function pauseSession(
  session: Session,
  minutes: number | null,
  now: number,
  idleMinutes = DEFAULT_IDLE_MINUTES,
): Session {
  const banked = bankTime(session, now, 0, idleMinutes);
  return {
    ...banked,
    status: 'paused',
    since: now,
    pausedUntil: minutes ? now + minutes * 60_000 : Number.MAX_SAFE_INTEGER,
    ...FRESH_DETOUR,
  };
}

/** The detour is over: the next distraction starts again with the full grace period. */
const FRESH_DETOUR = { driftMs: 0, onTaskMs: 0, lastDetour: undefined, streakNudges: 0, lastNudgeAt: null } as const;

/** Real work needed to end a detour. Less than this is a peek at the work window between two distractions. */
export const BACK_ON_TRACK_MS = 20_000;

/** Unanswered nudges in one detour before the pet stops asking and just waits. */
export const MAX_NUDGES = 3;

/** After a hop, the new window gets this long before a nudge that was already due. */
const HOP_SETTLE_MS = 5_000;

export function resumeSession(session: Session, now: number): Session {
  return {
    ...session,
    // Not banked as time (a pause never counts), but shown on the recap bar as a break.
    timeline:
      session.status === 'paused'
        ? addToTimeline(session.timeline, 'paused', now - session.lastTick)
        : session.timeline,
    pausedUntil: null,
    lastTick: now,
    status: 'neutral',
    since: now,
  };
}

export function allowTargetInSession(session: Session, target: string): Session {
  const clean = target.trim();
  if (!clean) return session;
  if (session.tempAllowed.some((x) => x.toLowerCase() === clean.toLowerCase())) return session;
  return {
    ...session,
    tempAllowed: [...session.tempAllowed, clean],
  };
}

const DEFAULT_IDLE_MINUTES = 5;

/**
 * Time with no input that counts as "nobody there". Never more than half the session, or a short
 * one could reach its goal with an empty chair before the usual five minutes are up.
 */
export function idleThresholdMs(session: Session, settings: Settings): number {
  return Math.min(Math.max(1, settings.idleMinutes) * 60_000, Math.max(60_000, session.goalMin * 30_000));
}

/** A break that ended longer ago than this (the PC slept through it) gets no "break's over". */
const BREAK_OVER_FRESH_MS = 120_000;

/**
 * Longest gap between two evaluations that can still be real, watched activity.
 * While focused or distracted the app always has an idle check scheduled at most
 * idleMinutes away, so a longer gap means the PC slept (or the app was frozen):
 * nobody saw that time, so it must not count. The extra 90 s absorbs late timers.
 */
export function maxObservedGapMs(idleMinutes: number): number {
  return Math.max(1, idleMinutes) * 60_000 + 90_000;
}

function bankTime(
  session: Session,
  now: number,
  excludeInactiveMs = 0,
  idleMinutes = DEFAULT_IDLE_MINUTES,
): Session {
  const rawDelta = Math.max(0, now - session.lastTick);
  const delta = Math.max(0, rawDelta - Math.max(0, excludeInactiveMs));
  if (delta > maxObservedGapMs(idleMinutes)) {
    // Longer than anything we could have watched: the PC slept or the app was frozen.
    // Skip the whole span rather than guess how much of it was work. A pause is the exception
    // for the recap bar: the user chose it, so however long it ran, it was a break.
    const timeline = session.status === 'paused' ? addToTimeline(session.timeline, 'paused', rawDelta) : session.timeline;
    return { ...session, lastTick: now, timeline };
  }
  // The recap bar: this stretch in its status, then the part with no input as time away
  // (all of it is the break while paused).
  const timeline =
    session.status === 'paused'
      ? addToTimeline(session.timeline, 'paused', rawDelta)
      : addToTimeline(addToTimeline(session.timeline, session.status, delta), 'idle', rawDelta - delta);
  if (session.status === 'focus') {
    const onTaskMs = (session.onTaskMs ?? 0) + delta;
    return { ...creditFocus(session, session.lastTick, delta), onTaskMs, lastTick: now, timeline };
  }
  const distracted = session.status === 'distracted' ? delta : 0;
  return {
    ...session,
    distractedMs: session.distractedMs + distracted,
    driftMs: (session.driftMs ?? 0) + distracted,
    lastTick: now,
    timeline,
  };
}

/**
 * Add `ms` of focus that started at `startAt`. Never goes past the goal, and keeps the per-day
 * buckets in step so a session that crosses midnight is filed under the right days.
 */
function creditFocus(session: Session, startAt: number, ms: number): Session {
  const credit = Math.min(Math.max(0, ms), Math.max(0, session.goalMin * 60_000 - session.focusedMs));
  if (credit <= 0) return session;
  const byDay = { ...(session.focusByDay ?? {}) };
  for (const [key, part] of splitAcrossDays(startAt, credit)) {
    byDay[key] = (byDay[key] ?? 0) + part;
  }
  return { ...session, focusedMs: session.focusedMs + credit, focusByDay: byDay };
}

/** Split the span [start, start + ms) at local midnights into (YYYY-MM-DD, ms) parts. */
export function splitAcrossDays(start: number, ms: number): Array<[string, number]> {
  const parts: Array<[string, number]> = [];
  let cursor = start;
  let left = Math.max(0, ms);
  while (left > 0) {
    const d = new Date(cursor);
    // Local midnight of the next calendar day (DST-safe: built from calendar fields, not +24 h).
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const part = Math.min(left, Math.max(1, nextMidnight - cursor));
    parts.push([localDateKey(cursor), part]);
    cursor += part;
    left -= part;
  }
  return parts;
}

/**
 * Evaluate the latest active Windows foreground app & idle state and advance the session.
 * Emits zero or more BrainEvents (distracted nudge, welcome back, milestone, done).
 */
export function evaluateTick(
  prevSession: Session,
  settings: Settings,
  win: ActiveWindow | null,
  now: number,
): EngineOutput {
  if (prevSession.done) {
    return { session: prevSession, events: [], justCompleted: false, shieldIntercept: null, recordAllowed: false };
  }

  // Exclude idle time (no input past the threshold) before banking, and skip gaps longer than
  // any deadline we schedule (sleep/suspend). Waking the PC must never count the night as focus,
  // whichever path (timer or OS window event) runs the first evaluation after wake.
  const idleThresholdSec = idleThresholdMs(prevSession, settings) / 1000;
  const excludeInactiveMs = win && win.idleSeconds >= idleThresholdSec ? win.idleSeconds * 1000 : 0;
  let s = bankTime(prevSession, now, excludeInactiveMs, settings.idleMinutes);
  const events: BrainEvent[] = [];

  // Auto-resume timed breaks (e.g. 5-minute break finished). The check is scheduled for the
  // moment it ends; one that ended long ago (the PC slept through it) gets no "break's over".
  const breakEndedAt = s.pausedUntil !== null && s.pausedUntil <= now ? s.pausedUntil : null;
  if (breakEndedAt !== null) {
    s.pausedUntil = null;
  }

  // Live edits to the preset apply at once; if it was deleted, keep using the copy from the start
  // instead of falling into 'neutral' with no deadline (a session frozen on "Waiting").
  const preset = settings.presets.find((p) => p.id === s.presetId) ?? s.presetSnapshot;
  let nextStatus: Status = 'neutral';
  let nextTarget = s.currentTarget;
  let nextStatsKey = '';
  let nextProc = win?.processName ?? s.currentProcess;
  let nextTitle = win?.windowTitle ?? s.currentTitle;
  let explicitlyBlocked = false;

  if (s.pausedUntil !== null && s.pausedUntil > now) {
    nextStatus = 'paused';
  } else if (win && win.idleSeconds >= idleThresholdSec) {
    nextStatus = 'idle';
  } else if (!preset || !win) {
    nextStatus = 'neutral';
  } else {
    const res = evaluateActiveWindow(win, preset, s.tempAllowed);
    nextStatus = res.verdict;
    nextTarget = res.target;
    nextStatsKey = res.statsKey;
    explicitlyBlocked = res.explicitlyBlocked;
  }

  const shieldIntercept: ShieldIntercept | null =
    explicitlyBlocked &&
    settings.blockMode !== 'nudge' &&
    win &&
    win.processName &&
    !isProtectedProcess(win.processName)
      ? {
          processName: win.processName,
          target: nextTarget,
          isBrowser: isBrowserProcess(win.processName),
        }
      : null;

  const recordAllowed = Boolean(nextStatus === 'focus' && win && !win.isSelf && win.processName);

  const prevStatus = s.status;
  const targetChanged = nextStatus === 'distracted' && nextTarget !== s.currentTarget;
  const goalMs = s.goalMin * 60_000;

  // Back from idle: nothing was banked while idle, but the user has certainly been active since
  // their last input, so count that slice. (Usually ~0: the mouse, unlock and window events
  // report a return within a second; this covers a keyboard-only return in the same window.)
  if (prevStatus === 'idle' && nextStatus === 'focus' && win) {
    const activeMs = Math.min(win.idleSeconds * 1000, now - prevSession.lastTick);
    s = creditFocus(s, now - activeMs, activeMs);
  }
  s.idleChecks = nextStatus === 'idle' && prevStatus === 'idle' ? (s.idleChecks ?? 0) + 1 : 0;

  if (nextStatus !== prevStatus || targetChanged) {
    // Hopping from one distraction to the next (or through Alt-Tab, the taskbar or a glance at
    // the work window) is one detour: the grace period and the nudges carry on. Only real work
    // or time away ends it.
    if ((s.onTaskMs ?? 0) >= BACK_ON_TRACK_MS || nextStatus === 'idle') s = { ...s, ...FRESH_DETOUR };
    s = { ...s, since: now };
    const newVisit = nextStatus === 'distracted' && nextTarget !== s.lastDetour;
    if (nextStatus === 'distracted') s.onTaskMs = 0;
    if (newVisit) {
      s.lastDetour = nextTarget;
      // Saved stats count the privacy-safe name; the live "N times" nudge counts the exact target.
      const counts = { ...s.distractions };
      const key = nextStatsKey || OTHER_LEGACY_KEY;
      counts[key] = (counts[key] ?? 0) + 1;
      s.distractions = counts;
      const visits = { ...(s.targetVisits ?? {}) };
      visits[nextTarget] = (visits[nextTarget] ?? 0) + 1;
      s.targetVisits = visits;
    }
    if (nextStatus === 'focus') {
      s.lastDetour = undefined;
      // 'back' also closes the nudge bubble.
      if (s.pendingBack) {
        events.push({
          kind: 'back',
          task: s.task,
          leftMin: Math.max(1, Math.ceil((goalMs - s.focusedMs) / 60_000)),
        });
        s.pendingBack = false;
      }
    }
  }

  s.status = nextStatus;
  s.currentTarget = nextTarget;
  s.currentProcess = nextProc;
  s.currentTitle = nextTitle;

  // A timed break just ran out and the user is at the PC: say so, unless "welcome back" already did.
  if (
    breakEndedAt !== null &&
    now - breakEndedAt <= BREAK_OVER_FRESH_MS &&
    nextStatus !== 'idle' &&
    !events.some((e) => e.kind === 'back')
  ) {
    events.push({
      kind: 'breakOver',
      task: s.task,
      leftMin: Math.max(1, Math.ceil((goalMs - s.focusedMs) / 60_000)),
    });
  }

  // Distraction nudge scheduling (grace period + repeat interval)
  if (s.status === 'distracted') {
    const waitMs = msUntilNudge(s, settings, now);

    if (waitMs !== null && waitMs <= 0) {
      events.push({
        kind: 'distracted',
        target: s.currentTarget,
        task: s.task,
        streakNudges: s.streakNudges,
        visits: s.targetVisits?.[s.currentTarget] ?? 1,
        focusedMin: Math.floor(s.focusedMs / 60_000),
      });
      s.streakNudges += 1;
      s.totalNudges += 1;
      s.lastNudgeAt = now;
      s.pendingBack = true;
    }
  }

  // Milestones and goal completion
  let justCompleted = false;
  if (s.focusedMs >= goalMs) {
    s.done = true;
    justCompleted = true;
    events.push({ kind: 'done', task: s.task, goalMin: s.goalMin });
  } else {
    const milestone = Math.floor((s.focusedMs / goalMs) * 4); // 0..3
    if (milestone > s.lastMilestone && s.status === 'focus') {
      s.lastMilestone = milestone;
      events.push({
        kind: 'milestone',
        percent: milestone * 25,
        leftMin: Math.max(1, Math.ceil((goalMs - s.focusedMs) / 60_000)),
        task: s.task,
      });
    }
  }

  // The goal is reached: what the person opens now is their own business.
  return { session: s, events, justCompleted, shieldIntercept: justCompleted ? null : shieldIntercept, recordAllowed };
}

/** Time until the next nudge is due (negative when late), or null when none is coming. */
function msUntilNudge(session: Session, settings: Settings, now: number): number | null {
  if (session.done || session.status !== 'distracted' || session.streakNudges >= MAX_NUDGES) return null;
  if (session.lastNudgeAt === null) {
    const graceMs = Math.max(5, settings.graceSeconds) * 1000;
    return graceMs - (session.driftMs ?? 0) - Math.max(0, now - session.lastTick);
  }
  const repeatMs = Math.max(15, settings.nudgeRepeatSeconds) * 1000;
  return Math.max(session.lastNudgeAt + repeatMs, session.since + HOP_SETTLE_MS) - now;
}

/** Seconds remaining until the next distraction pet pop-out (null if not counting down). */
export function secondsUntilNudge(session: Session, settings: Settings, now: number): number | null {
  const waitMs = msUntilNudge(session, settings, now);
  return waitMs === null ? null : Math.max(0, Math.ceil(waitMs / 1000));
}

/** Fallback idle re-checks: 30 s, 60 s, then every 2 min (bounds the time a keyboard-only return can go uncounted). */
export const IDLE_RECHECK_MS = [30_000, 60_000, 120_000];

export interface ScheduledDeadline {
  delayMs: number;
  checkIdle: boolean;
}

/**
 * Compute the next exact event-driven deadline (nudge, milestone, goal completion,
 * timed break end, or idle threshold check) so pop_OUT needs zero background polling.
 */
export function nextDeadlineMs(
  session: Session,
  settings: Settings,
  win: ActiveWindow | null,
  now: number,
): ScheduledDeadline | null {
  if (session.done) return null;

  if (session.status === 'paused') {
    if (session.pausedUntil === null || session.pausedUntil >= Number.MAX_SAFE_INTEGER / 2) {
      return null; // Indefinite pause: wake only on manual resume
    }
    return { delayMs: Math.max(250, session.pausedUntil - now), checkIdle: false };
  }

  const lastIdleMs = Math.max(0, (win?.idleSeconds ?? 0) * 1000);
  // Focus and distraction both keep an idle check within idleMinutes. That notices a user who
  // walked away (no endless nudges to an empty chair) and bounds the gap maxObservedGapMs relies on.
  const remainingToIdle = Math.max(1_000, idleThresholdMs(session, settings) - lastIdleMs);

  // Every check below asks Windows how long the PC has been untouched. Trusting the last window
  // event instead let a short session finish, and the pet keep nudging, with nobody there.
  if (session.status === 'distracted') {
    const waitMs = msUntilNudge(session, settings, now);
    return { delayMs: waitMs === null ? remainingToIdle : Math.min(Math.max(250, waitMs), remainingToIdle), checkIdle: true };
  }

  if (session.status === 'idle') {
    // Windows reports a return by mouse, unlock or window switch as an event. This slow check
    // is only the fallback for typing in the same window, so it backs off while nobody is there.
    const step = IDLE_RECHECK_MS[Math.min(session.idleChecks ?? 0, IDLE_RECHECK_MS.length - 1)];
    return { delayMs: step, checkIdle: true };
  }

  if (session.status === 'focus') {
    const goalMs = session.goalMin * 60_000;
    const live = liveFocusedMs(session, now, settings.idleMinutes);
    const remainingToGoal = Math.max(250, goalMs - live);
    const nextMsIdx = session.lastMilestone + 1;
    const nextMilestoneTarget = nextMsIdx <= 3 ? (goalMs * nextMsIdx) / 4 : goalMs;
    const remainingToMilestone = Math.max(250, nextMilestoneTarget - live);

    const soonest = Math.min(remainingToGoal, remainingToMilestone, remainingToIdle);
    return { delayMs: soonest, checkIdle: true };
  }

  return null;
}

export function liveFocusedMs(session: Session, now: number, idleMinutes = DEFAULT_IDLE_MINUTES): number {
  if (session.done) return session.goalMin * 60_000;
  const gap = Math.max(0, now - session.lastTick);
  // Same rule as banking: right after a wake, don't show the sleep as focus.
  const extra = session.status === 'focus' && gap <= maxObservedGapMs(idleMinutes) ? gap : 0;
  return Math.min(session.goalMin * 60_000, session.focusedMs + extra);
}

/**
 * Bank time up to `at` without re-evaluating the window. Used just before the PC sleeps or
 * the app quits, so the minutes up to that moment are kept and saved.
 */
export function checkpointSession(session: Session, settings: Settings, at: number): Session {
  if (session.done || at <= session.lastTick) return session;
  return bankTime(session, at, 0, settings.idleMinutes);
}

/** After a wake from sleep: the time since the last bank was not watched, so count none of it. */
export function skipUnobservedTime(session: Session, now: number): Session {
  if (session.done || now <= session.lastTick) return session;
  return { ...session, lastTick: now };
}

/**
 * How long after the last save a session can still be picked up on the next launch (a crash,
 * a reboot, an update, or quitting by mistake). After that it is banked into history instead,
 * under the day it last ran.
 */
export const RESUME_WINDOW_MS = 60 * 60_000;

/**
 * What goes into session.json. The active app, site and window title stay in memory only (a
 * title can be a page, a document or an email subject); the first check after a restart reads
 * the window again. Distraction counts are kept (their keys never come from a title). An item
 * allowed for this session is kept only when it is a well-known site or app: anything else may be
 * a title, even one that ends in .exe, so after a restart it asks again instead.
 * `networkBlockOn`: whether the network block is on right now (see Session.networkBlockOn).
 */
export function sessionForDisk(session: Session, networkBlockOn = false): Session {
  const { targetVisits: _visits, lastDetour: _detour, ...rest } = session;
  return {
    ...rest,
    currentTarget: '',
    currentProcess: '',
    currentTitle: '',
    tempAllowed: session.tempAllowed.filter(isSafeDetourLabel),
    networkBlockOn,
  };
}

export interface RestoredSession {
  /** Session to continue, or null. */
  session: Session | null;
  /** Session that ran too long ago to continue: merge it into history and drop it. */
  bank: Session | null;
  /**
   * Something was saved but there is nothing to resume or bank (already banked, finished, or not
   * a session): delete the file, so the task name and detours in it don't stay on disk.
   */
  discard: boolean;
}

function looksLikeSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<Session>;
  return (
    typeof s.presetId === 'string' &&
    typeof s.task === 'string' &&
    typeof s.goalMin === 'number' &&
    typeof s.focusedMs === 'number' &&
    typeof s.distractedMs === 'number' &&
    typeof s.lastTick === 'number' &&
    typeof s.startedAt === 'number' &&
    typeof s.status === 'string' &&
    Array.isArray(s.tempAllowed) &&
    typeof s.distractions === 'object' &&
    s.distractions !== null
  );
}

/**
 * Decide what to do with the session saved by the previous run. The time the app was closed
 * was not watched, so it never counts: a resumed session starts counting again from `now`.
 */
export function restoreSession(saved: unknown, now: number, lastBankedStart?: number): RestoredSession {
  const nothing = { session: null, bank: null, discard: saved !== null && saved !== undefined };
  if (!looksLikeSession(saved) || saved.done) return nothing;
  // Already merged into history (the app stopped between saving history and clearing the file).
  if (saved.startedAt === lastBankedStart) return nothing;
  const gap = now - saved.lastTick;
  if (gap > RESUME_WINDOW_MS || gap < -RESUME_WINDOW_MS) return { session: null, bank: saved, discard: false };
  return {
    session: {
      ...saved,
      timeline: cleanTimeline(saved.timeline),
      // Paused (or on a break) stays paused; anything else is re-checked against the window.
      status: saved.status === 'paused' ? 'paused' : 'neutral',
      since: now,
      lastTick: now,
      ...FRESH_DETOUR,
      pendingBack: false,
    },
    bank: null,
    discard: false,
  };
}

export function focusScorePercent(session: Session): number {
  const total = session.focusedMs + session.distractedMs;
  if (total <= 0) return 100;
  return Math.round((session.focusedMs / total) * 100);
}

export function localDateKey(now: number): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Date key `daysAgo` calendar days before `now`. Steps by calendar fields, not 24 h blocks,
 * because days around a DST change are 23 or 25 hours long.
 */
export function localDateKeyDaysAgo(now: number, daysAgo: number): string {
  const d = new Date(now);
  // Noon avoids the rare zones where a DST jump skips local midnight.
  return localDateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, 12).getTime());
}

/**
 * Older versions counted an unknown tab under its page title. Keep the detours that are safe
 * (well-known sites and apps, entries on the user's lists, the "other" buckets) and fold the rest
 * into one "other" count, so no page title stays in the saved history.
 */
export function scrubLegacyDistractions(history: DailyStat[], presets: Preset[]): DailyStat[] {
  const listed = new Set<string>();
  for (const p of presets) {
    for (const entry of [...p.apps, ...p.browserKeywords, ...p.blockedKeywords]) listed.add(normalizeEntry(entry));
  }
  return history.map((day) => {
    const distractions: Record<string, number> = {};
    for (const [name, count] of Object.entries(day.distractions ?? {})) {
      const key = isSafeDetourLabel(name) || listed.has(normalizeEntry(name)) ? name : OTHER_LEGACY_KEY;
      distractions[key] = (distractions[key] ?? 0) + count;
    }
    return { ...day, distractions };
  });
}

/**
 * "Reset local history" while a session runs. The session goes on, and its time still counts
 * toward the goal, but nothing it gathered before the reset may reach the new history: the
 * minutes up to now are banked and marked as forgotten, and its detour counts, per-day focus,
 * timeline and nudge count start again from zero (session.json is rewritten with this too).
 */
export function forgetSessionHistory(session: Session, settings: Settings, now: number): Session {
  const banked = checkpointSession(session, settings, now);
  const { targetVisits: _visits, ...rest } = banked;
  return {
    ...rest,
    distractions: {},
    focusByDay: {},
    timeline: [],
    forgottenFocusMs: banked.focusedMs,
    forgottenNudges: banked.totalNudges,
  };
}

/** A count saved in session.json, read defensively: within 0..max, 0 if missing or not a number. */
function savedCount(value: unknown, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(0, value), Math.max(0, max)) : 0;
}

/** Shorter unfinished sessions are not worth a line in the stats (a misclick, a quick test). */
const MIN_SAVED_FOCUS_MS = 15_000;

/**
 * The focus time a session adds to the saved stats when it is banked: none of what came before a
 * "Reset local history" in this session, and nothing for a short unfinished one. What the app
 * tells the user was saved comes from here too, so the two always agree.
 */
export function focusForHistoryMs(session: Session, completed = false): number {
  const focusedMs = session.focusedMs - savedCount(session.forgottenFocusMs, session.focusedMs);
  return focusedMs < MIN_SAVED_FOCUS_MS && !completed ? 0 : focusedMs;
}

/** The part of focusForHistoryMs that belongs to `day`, the one the session ended on. */
export function focusOnDayMs(session: Session, completed: boolean, day: string): number {
  const before = Object.entries(session.focusByDay ?? {}).reduce((sum, [date, ms]) => (date === day ? sum : sum + ms), 0);
  return Math.max(0, focusForHistoryMs(session, completed) - before);
}

export function mergeSessionIntoHistory(
  history: DailyStat[],
  session: Session,
  completed: boolean,
  now: number,
): DailyStat[] {
  // Focus and nudges from before a "Reset local history" in this session are never added.
  const focusedMs = focusForHistoryMs(session, completed);
  const nudges = session.totalNudges - savedCount(session.forgottenNudges, session.totalNudges);
  if (focusedMs === 0 && !completed) return history;
  const key = localDateKey(now);
  const copy = history.map((d) => ({ ...d, distractions: { ...d.distractions } }));
  const entryFor = (date: string): DailyStat => {
    let found = copy.find((d) => d.date === date);
    if (!found) {
      found = { date, focusedMs: 0, sessionsCompleted: 0, nudges: 0, distractions: {} };
      copy.push(found);
    }
    return found;
  };

  // Focus goes to the day it happened on (a 23:00-01:00 session counts on both days).
  // Anything not tracked per day (older saved sessions) goes to the day the session ended.
  const byDay: Record<string, number> = { ...(session.focusByDay ?? {}) };
  const tracked = Object.values(byDay).reduce((sum, ms) => sum + ms, 0);
  if (focusedMs > tracked) byDay[key] = (byDay[key] ?? 0) + (focusedMs - tracked);
  for (const [date, ms] of Object.entries(byDay)) {
    if (ms > 0) entryFor(date).focusedMs += ms;
  }

  const entry = entryFor(key);
  if (completed) entry.sessionsCompleted += 1;
  entry.nudges += nudges;
  for (const [k, v] of Object.entries(session.distractions)) {
    entry.distractions[k] = (entry.distractions[k] ?? 0) + v;
  }
  // Keep last 60 days to keep local storage tiny
  copy.sort((a, b) => a.date.localeCompare(b.date));
  return copy.slice(-60);
}

export interface InsightsSummary {
  todayMin: number;
  weekMin: number;
  streakDays: number;
  sessionsDone: number;
  last7Days: Array<{ date: string; label: string; minutes: number; isToday: boolean }>;
  topDistractions: Array<{ name: string; count: number }>;
}

export function computeInsights(history: DailyStat[], now: number): InsightsSummary {
  const byDate = new Map(history.map((d) => [d.date, d]));
  const todayKey = localDateKey(now);
  const todayMin = Math.round((byDate.get(todayKey)?.focusedMs ?? 0) / 60_000);

  const last7Days: InsightsSummary['last7Days'] = [];
  let weekMin = 0;
  let sessionsDone = 0;
  const distTotals: Record<string, number> = {};

  for (let i = 6; i >= 0; i--) {
    const key = localDateKeyDaysAgo(now, i);
    const stat = byDate.get(key);
    const minutes = Math.round((stat?.focusedMs ?? 0) / 60_000);
    weekMin += minutes;
    sessionsDone += stat?.sessionsCompleted ?? 0;
    if (stat) {
      for (const [name, count] of Object.entries(stat.distractions)) {
        distTotals[name] = (distTotals[name] ?? 0) + count;
      }
    }
    last7Days.push({
      date: key,
      label: key.slice(5), // MM-DD
      minutes,
      isToday: i === 0,
    });
  }

  // Compute current consecutive day streak (>= 1 focused min per day)
  let streakDays = 0;
  for (let i = 0; i < 60; i++) {
    const key = localDateKeyDaysAgo(now, i);
    const mins = Math.round((byDate.get(key)?.focusedMs ?? 0) / 60_000);
    if (mins > 0) {
      streakDays += 1;
    } else if (i === 0) {
      // Allow today to still be 0 if yesterday had an active streak
      continue;
    } else {
      break;
    }
  }

  const topDistractions = Object.entries(distTotals)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return { todayMin, weekMin, streakDays, sessionsDone, last7Days, topDistractions };
}
