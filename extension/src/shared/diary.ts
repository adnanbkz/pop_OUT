// The diary: what the saved days say, a week at a time. The same rules as crates/popout-core/src/diary.rs,
// over the totals the extension keeps (no detours by name: it saves none).
import type { Days } from '../../../pets/achievements.ts';
import { dayBefore, dayKey, type Totals } from './stats';

export interface DiaryDay {
  date: string;
  minutes: number;
  /** today, one that has not come yet, or a day of the past. */
  when: 'past' | 'today' | 'future';
}

export interface DiaryWeek {
  days: DiaryDay[];
  minutes: number;
  nudges: number;
  comebacks: number;
  /** There is something saved before this week. */
  older: boolean;
}

/** `firstDay`: the day weeks start on, 0 (Sunday) to 6. */
export function weekOf(totals: Totals, now: number, weeksAgo: number, firstDay: number): DiaryWeek {
  const today = dayKey(now);
  const sinceFirst = (new Date(now).getDay() - firstDay + 7) % 7;
  const days = Array.from({ length: 7 }, (_, i): DiaryDay => {
    const date = dayBefore(now, weeksAgo * 7 + sinceFirst - i);
    const when = date === today ? 'today' : date > today ? 'future' : 'past';
    return { date, minutes: Math.round((totals[date]?.focusedMs ?? 0) / 60_000), when };
  });
  const sum = (what: 'nudges' | 'comebacks') => days.reduce((n, d) => n + (totals[d.date]?.[what] ?? 0), 0);
  return {
    days,
    minutes: days.reduce((n, d) => n + d.minutes, 0),
    nudges: sum('nudges'),
    comebacks: sum('comebacks'),
    older: Object.keys(totals).some((date) => date < days[0].date),
  };
}

const GOOD_DAY_MS = 10 * 60_000;

/**
 * Days in a row with a finished session or ten minutes of focus. Today never breaks it (the day is
 * not over), and one missed day a week is forgiven: people have lives.
 */
export function daysInARow(totals: Totals, now: number): number {
  const good = (ago: number) => {
    const d = totals[dayBefore(now, ago)];
    return d !== undefined && (d.goals > 0 || d.focusedMs >= GOOD_DAY_MS);
  };
  let count = good(0) ? 1 : 0;
  let forgiven = -Infinity;
  for (let ago = 1; ago <= 60; ago++) {
    if (good(ago)) count++;
    else if (ago - forgiven >= 7 && good(ago + 1)) forgiven = ago;
    else break;
  }
  return count;
}

/** The same days, as the achievements read them. */
export const daysOf = (totals: Totals): Days =>
  Object.fromEntries(Object.entries(totals).map(([date, { focusedMs, goals }]) => [date, { ms: focusedMs, finished: goals }]));

/** The day weeks start on where the person lives: 0 is Sunday. */
export function firstDayOfWeek(locale = navigator.language): number {
  const info = new Intl.Locale(locale) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  return ((info.getWeekInfo?.() ?? info.weekInfo)?.firstDay ?? 1) % 7;
}
