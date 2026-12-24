// The timer's rules, as plain functions: no browser calls, no clock of their own.
//
// background.ts reads the browser (active tab, idle state, the time), asks these
// functions what the session looks like now, then does what the answer says:
// save it, set or clear alarms, show the pet. Because nothing here touches the
// browser, tests can replay a whole session (hours of it, sleeps included)
// with a fake clock in a few milliseconds.
import type { Event } from './brain';
import { bestMatch, hostOf, isFileUrl, isNeutralUrl, matchesAny } from './match';
import { splitAcrossDays } from './stats';
import type { Preset, PresetRules, Session, Settings, Status, Tone } from './types';

/** Browsers don't fire an alarm sooner than 30 s after it is set (Chrome 120+ for published extensions). */
export const MIN_ALARM_MS = 30_000;
/** Extra time an alarm may need to wake the background on a busy machine. */
export const LATE_MARGIN_MS = 30_000;
/** While you stay on a distracting site, the pet comes back this often. */
export const RENUDGE_MS = 2 * 60_000;
/** A detour only through pages of neither list gets this many times longer, and a question. As in every app. */
export const UNLISTED_GRACE = 2;
/** This much work ends a detour. Less is a blink: the reminders already said still count. As in every app. */
export const BACK_ON_TRACK_MS = 20_000;
/** After this many nudges in one detour the pet lets you be. */
export const MAX_NUDGES: Record<Tone, number> = { soft: 2, normal: 3 };
/** A pause without an end: after this long the pet asks, once, if you want to carry on. */
export const PAUSE_REMINDER_MS = 15 * 60_000;
/** Later than this, "the break is over" is old news (the computer was asleep), so it isn't said. */
const BREAK_OVER_LATE_MS = 2 * 60_000;
/** An indefinite pause ("Pause" in the popup) is stored as this end time. */
export const FOREVER = Number.MAX_SAFE_INTEGER;

/** What the user is looking at right now, as read by background.ts. */
export interface Context {
  url: string;
  windowFocused: boolean;
  idle: boolean;
  /** The active tab, when the browser says. */
  tabId?: number;
}

export interface StepResult {
  session: Session;
  /** What the pet should say, in order. Usually empty. */
  pops: Event[];
}

export function newSession(cmd: { task: string; goalMin: number }, preset: Preset, now: number): Session {
  return {
    presetId: preset.id,
    task: cmd.task.trim() || '…',
    goalMin: Math.max(1, Math.min(600, Math.round(cmd.goalMin) || 25)),
    focusedMs: 0,
    status: 'neutral',
    since: now,
    lastTick: now,
    startedAt: now,
    currentHost: '',
    distractions: {},
    streakNudges: 0,
    totalNudges: 0,
    comebacks: 0,
    lastMilestone: 0,
    pausedUntil: null,
    done: false,
    preset: rulesOf(preset),
    nudgeAt: null,
    checkAt: null,
  };
}

/** Presets saved by version 0.3 had one list: clean.ts completes them, and this doesn't rely on it. */
function rulesOf({ sites, blocked, askUnlisted, countOutsideBrowser }: Preset): PresetRules {
  return {
    sites: [...(sites ?? [])],
    blocked: [...(blocked ?? [])],
    askUnlisted: askUnlisted ?? true,
    countOutsideBrowser: Boolean(countOutsideBrowser),
  };
}

/** An unknown tone (a newer version's, or none in old settings) must not leave the pet silent. */
const maxNudges = (tone: Tone | undefined) => MAX_NUDGES[tone ?? 'normal'] ?? MAX_NUDGES.normal;

/**
 * The preset as it is in Settings now, so edits apply straight away.
 * If it was deleted, the copy taken at start keeps the session working.
 */
export function rulesFor(session: Session, settings: Settings): PresetRules | undefined {
  const live = settings.presets.find((p) => p.id === session.presetId);
  return live ? rulesOf(live) : session.preset;
}

/** A profile's rules in this session. `allowed` goes before both lists: it is what you just said. */
export interface SessionRules extends PresetRules {
  allowed?: string[];
}

/**
 * Without input for this long, nobody is there: the minutes chosen, but never more than half the session,
 * or a short one could reach its goal with an empty chair. As in the rules of the desktop app; Android
 * doesn't have it, because a phone only says when its screen goes off.
 */
export function idleAfterMs(session: Pick<Session, 'goalMin'> | null, idleMinutes: number): number {
  const chosen = Math.max(1, idleMinutes) * 60_000;
  return session ? Math.min(chosen, Math.max(60_000, session.goalMin * 30_000)) : chosen;
}

/** What a page is for this session: work, a distraction, or on neither list (undefined). */
function listed(url: string, rules: SessionRules): 'work' | 'distraction' | undefined {
  if (matchesAny(url, rules.allowed ?? [])) return 'work';
  const good = bestMatch(url, rules.sites);
  // Sessions saved by older versions carry rules with one list only.
  const bad = bestMatch(url, rules.blocked ?? []);
  if (!good && !bad) return undefined;
  return good >= bad ? 'work' : 'distraction';
}

/** A page that counts as work: on the good list, or on none when the profile lets those be. */
export function isWorkUrl(url: string, rules: SessionRules | undefined): boolean {
  if (!rules || isNeutralUrl(url)) return false;
  const what = listed(url, rules);
  return what === 'work' || (!what && rules.askUnlisted === false && !isFileUrl(url));
}

/** The pet has to ask about this page: it is on neither list. */
function mustAsk(url: string, rules: SessionRules | undefined): boolean {
  return !!rules && listed(url, rules) === undefined;
}

export function decideStatus(session: Session, rules: SessionRules | undefined, ctx: Context, now: number): Status {
  if (session.pausedUntil !== null && session.pausedUntil > now) return 'paused';
  if (ctx.idle) return 'idle';
  if (!rules) return 'neutral';
  if (!ctx.windowFocused) return rules.countOutsideBrowser ? 'focus' : 'neutral';
  if (isNeutralUrl(ctx.url)) return 'neutral';
  const allowed = isWorkUrl(ctx.url, rules);
  // A local file (a PDF, notes) has no site name. It counts when the good list names its
  // folder; otherwise it's neutral, because pop_OUT can't tell a lecture PDF from a meme.
  if (isFileUrl(ctx.url)) return allowed ? 'focus' : 'neutral';
  return allowed ? 'focus' : 'distracted';
}

/**
 * Focus time earned since the last check.
 *
 * While you're focused there is always an alarm due within about a minute (checkAt).
 * If far more time than that has passed, the alarm couldn't ring: the computer was
 * asleep or the browser was suspended. Then we only count up to the moment the alarm
 * was due (the most you could have worked before the machine slept), never the hours
 * of sleep.
 */
export function creditableMs(session: Session, now: number): number {
  if (session.status !== 'focus') return 0;
  const gap = Math.max(0, now - session.lastTick);
  const due = session.checkAt != null ? Math.max(0, session.checkAt - session.lastTick) : 60_000;
  // The browser may fire an alarm up to 30 s after it was set even if it was due sooner.
  const latest = Math.max(due, MIN_ALARM_MS) + LATE_MARGIN_MS;
  return gap <= latest ? gap : due;
}

/** Add the time earned since the last check to the session, up to its goal, and to the days it was earned on. */
export function bank(session: Session, now: number): void {
  const ms = Math.min(creditableMs(session, now), session.goalMin * 60_000 - session.focusedMs);
  if (ms <= 0) return;
  session.focusedMs += ms;
  session.focusByDay = { ...session.focusByDay };
  for (const [day, part] of splitAcrossDays(session.lastTick, ms)) {
    session.focusByDay[day] = (session.focusByDay[day] ?? 0) + part;
  }
}

/** Time off task in this detour. A new tab, or a moment of work in the middle, is not part of it. */
export function driftMs(session: Session, now: number): number {
  return (session.driftMs ?? 0) + (session.status === 'distracted' ? Math.max(0, now - session.since) : 0);
}

/** The next distraction starts from nothing: all the time before the first reminder, and all the reminders. */
export function endDetour(session: Session): void {
  delete session.driftMs;
  delete session.workMs;
  delete session.listed;
  delete session.nudgedAt;
  session.streakNudges = 0;
  session.nudgeAt = null;
}

/** Counts what has just passed, before `status` begins. Enough work, a break or nobody there end the detour. */
function followDetour(s: Session, status: Status, now: number): void {
  if (s.status === 'distracted') {
    // The nudge alarm could not ring, so the computer slept: that is not time off task.
    const slept = s.nudgeAt != null && now > s.nudgeAt + LATE_MARGIN_MS;
    if (slept || status !== 'distracted') s.driftMs = driftMs(s, slept ? s.nudgeAt! : now);
    if (slept) s.since = now;
  }
  if (s.driftMs === undefined && !s.streakNudges) return;
  const workMs = (s.workMs ?? 0) + (s.status === 'focus' ? now - s.since : 0);
  if (workMs >= BACK_ON_TRACK_MS || status === 'idle' || status === 'paused') endDetour(s);
  else if (s.status === 'focus' && status !== 'focus') s.workMs = workMs;
}

/** When the pet should speak in this detour, or null if it has already said all it had to. */
function nudgeDue(s: Session, settings: Settings, now: number): number | null {
  if (s.streakNudges >= maxNudges(settings.tone)) return null;
  // Without nudgedAt an older version saved it: the reminder it had already planned stays where it is.
  if (s.streakNudges > 0) return s.nudgedAt === undefined ? (s.nudgeAt ?? now + RENUDGE_MS) : s.nudgedAt + RENUDGE_MS;
  return now + settings.graceSeconds * 1000 * (s.listed ? 1 : UNLISTED_GRACE) - driftMs(s, now);
}

/**
 * When to look at the timer again: the moment the badge's "minutes left" drops,
 * the next 25 % milestone, or the goal, whichever comes first. Only while focused:
 * in every other status the timer stands still, so nothing needs to wake up.
 */
export function nextCheckAt(session: Session, now: number): number | null {
  if (session.done || session.status !== 'focus') return null;
  const goalMs = session.goalMin * 60_000;
  const left = goalMs - session.focusedMs;
  if (left <= 0) return now;
  // In the last minute, aim straight at the goal. A check in between would push the next
  // one 30 s further (the browser's minimum), and the goal would be reached late.
  if (left <= 2 * MIN_ALARM_MS) return now + left;
  const toMinute = left % 60_000 || 60_000;
  const quarter = goalMs / 4;
  const toMilestone = (Math.floor(session.focusedMs / quarter) + 1) * quarter - session.focusedMs;
  return now + Math.min(toMinute, toMilestone);
}

/**
 * The names of the distracting sites are only kept while the session runs, so the pet can say
 * "that's 3 times on youtube.com". Once it's over they have no use, so they're wiped, and so
 * are the sites allowed for this session only.
 */
export function forgetSites(session: Session): Session {
  return { ...session, distractions: {}, currentHost: '', allowed: [] };
}

/** The profile's rules plus the sites allowed for this session only ("It's for the task"). */
export function withAllowed(rules: PresetRules | undefined, session: Session): SessionRules | undefined {
  return rules && session.allowed?.length ? { ...rules, allowed: session.allowed } : rules;
}

/** The bubble on some page still says what is true. A new tab changes nothing, as with the detour. */
function bubbleHolds({ bubble, status, currentHost }: Session): boolean {
  if (bubble?.host == null) return status === 'paused';
  return status === 'neutral' || (status === 'distracted' && currentHost === bubble.host);
}

/** Bring the session up to date with what the user is doing now. */
export function step(prev: Session, settings: Settings, ctx: Context, now: number): StepResult {
  const s = structuredClone(prev);
  const pops: Event[] = [];
  if (s.done) return { session: s, pops };
  const goalMs = s.goalMin * 60_000;

  // 1. Bank the focus time since the last check (never sleep time, see creditableMs).
  bank(s, now);
  if (s.pausedUntil !== null && s.pausedUntil <= now) {
    if (now - s.pausedUntil <= BREAK_OVER_LATE_MS && !ctx.idle) {
      pops.push({ kind: 'breakOver', task: s.task, leftMin: Math.ceil((goalMs - s.focusedMs) / 60_000) });
    }
    s.pausedUntil = null;
  }
  if (s.pausedUntil === null) s.remindAt = null;

  // 2. Work out the new status.
  const rules = rulesFor(s, settings);
  if (rules) s.preset = rules;
  const allowedNow = withAllowed(rules, s);
  const status = decideStatus(s, allowedNow, ctx, now);
  const prevStatus = s.status;
  const host = status === 'distracted' ? hostOf(ctx.url) : '';
  followDetour(s, status, now);
  // lastTick only matters while focused; leaving it alone otherwise means a tab switch
  // while paused or away changes nothing, so nothing is written to storage.
  if (prevStatus === 'focus' || status === 'focus') s.lastTick = now;
  if (status !== prevStatus) s.since = now;

  if (status === 'distracted') {
    if (prevStatus !== 'distracted' || host !== s.currentHost) {
      s.distractions[host] = (s.distractions[host] ?? 0) + 1;
    }
    const ask = mustAsk(ctx.url, allowedNow);
    if (ask) s.asking = true;
    else delete s.asking;
    delete s.workMs;
    if (!ask) s.listed = true;
    // No alarm can be set for sooner than 30 s from now. When less is left, the one already set is
    // kept if it is nearer to the right moment: going from page to page must not put it off for ever.
    const due = nudgeDue(s, settings, now);
    const soonest = now + MIN_ALARM_MS;
    const set = Math.min(s.nudgeAt ?? soonest, soonest);
    if (due === null || due >= soonest) s.nudgeAt = due;
    else s.nudgeAt = due - Math.max(set, now) <= soonest - due ? set : soonest;
  } else if (status !== 'neutral') {
    // Said once for each reminder, however short the visit to the work is.
    if (status === 'focus' && prevStatus !== 'focus' && s.welcome) {
      pops.push({ kind: 'back', task: s.task, leftMin: Math.ceil((goalMs - s.focusedMs) / 60_000) });
      s.comebacks = (s.comebacks ?? 0) + 1;
    }
    delete s.welcome;
  }
  if (status !== 'distracted') delete s.asking;
  // A new tab or browser page ("neutral") keeps the detour and its pending nudge as they are.
  s.status = status;
  s.currentHost = host;
  if (s.bubble && !bubbleHolds(s)) delete s.bubble;
  // Remember where you work, so a nudge can take you back there. Only while you're looking at
  // it: with the browser in the background, the active tab isn't the work (your editor is).
  if (status === 'focus' && ctx.windowFocused && ctx.tabId !== undefined) {
    s.workTab = { tabId: ctx.tabId };
  } else if (status !== 'paused' && s.workTab && ctx.tabId === s.workTab.tabId && !isWorkUrl(ctx.url, allowedNow)) {
    // The work tab itself moved on (github → youtube in the same tab): it isn't where the work is
    // any more, so "Take me back" must not lead there. Read from the page, not the status, so
    // stepping away from the work tab (idle) keeps it. Not during a pause, which writes nothing:
    // background.ts checks the tab again before a nudge offers it anyway.
    s.workTab = null;
  }

  // 3. Milestones and goal.
  if (s.focusedMs >= goalMs) {
    Object.assign(s, forgetSites(s));
    s.workTab = null;
    delete s.bubble;
    s.done = true;
    s.focusedMs = goalMs;
    endDetour(s);
    s.pausedUntil = null;
    pops.push({ kind: 'done', task: s.task, goalMin: s.goalMin });
  } else if (status === 'focus') {
    const milestone = Math.floor((s.focusedMs / goalMs) * 4); // 0..3
    if (milestone > s.lastMilestone) {
      s.lastMilestone = milestone;
      pops.push({
        kind: 'milestone',
        percent: milestone * 25,
        leftMin: Math.ceil((goalMs - s.focusedMs) / 60_000),
        task: s.task,
      });
    }
  }
  s.checkAt = nextCheckAt(s, now);
  return { session: s, pops };
}

/**
 * The nudge alarm rang. Call it on the result of step(), so the status is fresh.
 * Returns the pet's message if it's really time to pop out.
 */
export function nudgeStep(prev: Session, now: number, tone: Tone = 'normal'): { session: Session; pop: Event | null } {
  const s = structuredClone(prev);
  if (s.done || s.status !== 'distracted') {
    // Left before the grace period ended (or only reached a new tab): nothing to say.
    // The detour is kept, so coming back to work still gets a "welcome back".
    s.nudgeAt = null;
    return { session: s, pop: null };
  }
  // 1 s of slack for clock adjustments; an alarm from an older nudge doesn't count.
  if (s.nudgeAt == null || s.nudgeAt > now + 1000) return { session: s, pop: null };
  // The tone was made gentler during this detour: it has had its nudges.
  if (s.streakNudges >= maxNudges(tone)) {
    s.nudgeAt = null;
    return { session: s, pop: null };
  }
  const pop: Event = {
    kind: 'distracted',
    site: s.currentHost,
    task: s.task,
    streakNudges: s.streakNudges,
    visits: s.distractions[s.currentHost] ?? 1,
    focusedMin: Math.floor(s.focusedMs / 60_000),
    awayMs: driftMs(s, now),
    ask: tone === 'soft' || (s.streakNudges === 0 && !s.listed),
  };
  s.streakNudges += 1;
  s.totalNudges += 1;
  s.nudgedAt = now;
  s.welcome = true;
  s.nudgeAt = s.streakNudges < maxNudges(tone) ? now + RENUDGE_MS : null;
  return { session: s, pop };
}

/**
 * The pause reminder rang. It is said once in each pause: a pause of eight hours gets one question
 * and then silence.
 */
export function remindStep(prev: Session, now: number): { session: Session; pop: Event | null } {
  const s = structuredClone(prev);
  if (s.done || s.status !== 'paused' || s.remindAt == null || s.remindAt > now + 1000) return { session: s, pop: null };
  s.remindAt = null;
  return { session: s, pop: { kind: 'pause', task: s.task, minutes: Math.round(PAUSE_REMINDER_MS / 60_000) } };
}

/** Pause for some minutes, or until the user says so (then the pet asks once, see remindStep). */
export function pause(session: Session, minutes: number | null, now: number): void {
  session.pausedUntil = minutes ? now + minutes * 60_000 : FOREVER;
  session.remindAt = minutes ? null : now + PAUSE_REMINDER_MS;
}

/** Alarm end times a session needs. null = no alarm. */
export interface AlarmPlan {
  check: number | null;
  nudge: number | null;
  'break-end': number | null;
  'pause-reminder': number | null;
}

export function alarmPlan(session: Session | null): AlarmPlan {
  const live = session && !session.done ? session : null;
  const breakEnd = live?.pausedUntil ?? null;
  return {
    check: live?.checkAt ?? null,
    nudge: live?.nudgeAt ?? null,
    'break-end': breakEnd !== null && breakEnd < FOREVER ? breakEnd : null,
    'pause-reminder': breakEnd === FOREVER ? (live?.remindAt ?? null) : null,
  };
}
