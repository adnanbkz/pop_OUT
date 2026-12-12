// Daily totals for the popup's "last 7 days" bars: a few numbers per day, kept 14 days.
// Never a site name, a task or a time of day: only how much you focused, and how often the pet
// had to step in. Written once when a session ends (goal reached or stopped), never while it runs.
// Older days are dropped then, and also when the browser starts and when the popup opens, so they
// don't stay just because no session ended for a while.
import { tf } from './i18n';
import type { Lang, Session } from './types';

export interface DayTotals {
  focusedMs: number;
  /** Sessions that ended this day (goal reached or stopped). */
  sessions: number;
  /** Of those, how many reached their goal. */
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

/** The same time of day, n calendar days earlier (daylight-saving safe, unlike n × 24 h). */
function daysBefore(ms: number, n: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() - n);
  return d.getTime();
}

/** A start that was stopped straight away (no focus, no nudge) isn't worth a bar. */
export function worthCounting(session: Session): boolean {
  return session.done || session.focusedMs > 0 || session.totalNudges > 0;
}

/** Only the last KEEP_DAYS days (today included), and nothing that isn't a date. */
export function recentTotals(totals: Totals | undefined, now: number): Totals {
  const oldest = dayKey(daysBefore(now, KEEP_DAYS - 1));
  const out: Totals = {};
  for (const [day, value] of Object.entries(totals ?? {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= oldest) out[day] = value;
  }
  return out;
}

/** Add an ended session to today's totals, and drop days older than KEEP_DAYS. */
export function addSession(totals: Totals | undefined, session: Session, now: number): Totals {
  const today = dayKey(now);
  const out = recentTotals(totals, now);
  const day = out[today] ?? { focusedMs: 0, sessions: 0, goals: 0, nudges: 0, comebacks: 0 };
  out[today] = {
    focusedMs: day.focusedMs + Math.max(0, Math.round(session.focusedMs)),
    sessions: day.sessions + 1,
    goals: day.goals + (session.done ? 1 : 0),
    nudges: day.nudges + (session.totalNudges || 0),
    comebacks: day.comebacks + (session.comebacks || 0),
  };
  return out;
}

/** The last `n` days, oldest first and today last, with 0 for days without a session. */
export function lastDays(totals: Totals | undefined, now: number, n = 7): { time: number; focusedMs: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const time = daysBefore(now, n - 1 - i);
    return { time, focusedMs: totals?.[dayKey(time)]?.focusedMs ?? 0 };
  });
}

/** 45 min → "45 min", 3 h 5 min → "3 h 05 min", in the user's language ("3 小时 05 分钟"). */
export function duration(ms: number, lang: Lang = 'en'): string {
  const min = Math.round(Math.max(0, ms) / 60_000);
  if (min < 60) return tf(lang, 'durationMin', { min });
  return tf(lang, 'durationHours', { h: Math.floor(min / 60), min: String(min % 60).padStart(2, '0') });
}
