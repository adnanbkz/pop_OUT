// The diary's numbers: a few per day, kept 14 days.
// Never a site name, a task or a time of day: only how much you focused, and how often the pet
// had to step in. Written once when a session ends (goal reached or stopped), never while it runs.
// Older days are dropped then, and also when the browser starts and when the popup opens, so they
// don't stay just because no session ended for a while.
import type { Session } from './types';

export interface DayTotals {
  focusedMs: number;
  /** Sessions that ended this day (goal reached or stopped). */
  sessions: number;
  /** Of those, how many reached their goal or finished their task. */
  goals: number;
  nudges: number;
  /** Times you came back to work after a nudge. */
  comebacks: number;
}

/** Local date ("2026-12-12") → that day's totals. */
export type Totals = Record<string, DayTotals>;

export const KEEP_DAYS = 14;

/** The local date of a moment, as "YYYY-MM-DD" (sorts like the dates it names). */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The date n calendar days earlier (daylight-saving safe, unlike n × 24 h). */
export function dayBefore(ms: number, n: number): string {
  const d = new Date(ms);
  // Noon avoids the rare places where the clocks change at midnight.
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return dayKey(d.getTime());
}

/** Cuts the time from `start` at local midnights: [day, ms] parts. */
export function splitAcrossDays(start: number, ms: number): [day: string, ms: number][] {
  const parts: [string, number][] = [];
  for (let at = start, left = ms; left > 0; ) {
    const midnight = new Date(at).setHours(24, 0, 0, 0);
    const part = Math.min(left, Math.max(1, midnight - at));
    parts.push([dayKey(at), part]);
    at += part;
    left -= part;
  }
  return parts;
}

/** What a session adds to the diary: all of it, less what it had when the diary was deleted. */
export function newInSession(s: Session): { focusedMs: number; nudges: number; comebacks: number } {
  const less = (n: number | undefined, gone: number | undefined) => Math.max(0, Math.round((n || 0) - (gone || 0)));
  return {
    focusedMs: less(s.focusedMs, s.forgotten?.focusedMs),
    nudges: less(s.totalNudges, s.forgotten?.nudges),
    comebacks: less(s.comebacks, s.forgotten?.comebacks),
  };
}

/** The minutes of a session by day. The day it ended gets what the earlier ones don't have. */
export function minutesByDay(session: Session, now: number): Record<string, number> {
  const today = dayKey(now);
  const days: Record<string, number> = {};
  let left = newInSession(session).focusedMs;
  for (const [day, ms] of Object.entries(session.focusByDay ?? {}).sort()) {
    if (day >= today) continue;
    days[day] = Math.min(left, Math.round(ms));
    left -= days[day];
  }
  return { ...days, [today]: left };
}

/** A start that was stopped straight away (no focus, no nudge) isn't worth writing down. */
export function worthCounting(session: Session): boolean {
  const { focusedMs, nudges } = newInSession(session);
  return session.done || focusedMs > 0 || nudges > 0;
}

/** Only the last KEEP_DAYS days (today included), and nothing that isn't a date. */
export function recentTotals(totals: Totals | undefined, now: number): Totals {
  const oldest = dayBefore(now, KEEP_DAYS - 1);
  const out: Totals = {};
  for (const [day, value] of Object.entries(totals ?? {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= oldest) out[day] = value;
  }
  return out;
}

const NOTHING: DayTotals = { focusedMs: 0, sessions: 0, goals: 0, nudges: 0, comebacks: 0 };

/** Add an ended session to the totals, and drop days older than KEEP_DAYS. */
export function addSession(totals: Totals | undefined, session: Session, now: number): Totals {
  const out = recentTotals(totals, now);
  for (const [day, ms] of Object.entries(minutesByDay(session, now))) {
    const had = out[day] ?? NOTHING;
    out[day] = { ...had, focusedMs: had.focusedMs + ms };
  }
  const today = dayKey(now);
  const { nudges, comebacks } = newInSession(session);
  const day = out[today];
  out[today] = {
    ...day,
    sessions: day.sessions + 1,
    goals: day.goals + (session.done ? 1 : 0),
    nudges: day.nudges + nudges,
    comebacks: day.comebacks + comebacks,
  };
  return recentTotals(out, now);
}
