// The diary: what the saved days say, a week at a time.
import { localDateKey, localDateKeyDaysAgo } from './engine.ts';
import type { DailyStat } from './types.ts';

export interface DiaryDay {
  date: string;
  minutes: number;
  /** today, one that has not come yet, or a day of the past. */
  when: 'past' | 'today' | 'future';
}

export interface DiaryWeek {
  days: DiaryDay[];
  minutes: number;
  sessions: number;
  /** What took the user away, most frequent first. */
  detours: Array<{ name: string; count: number }>;
  /** There is something saved before this week. */
  older: boolean;
}

/** `firstDay`: the day weeks start on, 0 (Sunday) to 6. */
export function weekOf(history: DailyStat[], now: number, weeksAgo: number, firstDay: number): DiaryWeek {
  const saved = new Map(history.map((d) => [d.date, d]));
  const today = localDateKey(now);
  const sinceFirst = (new Date(now).getDay() - firstDay + 7) % 7;
  const days = Array.from({ length: 7 }, (_, i): DiaryDay => {
    const date = localDateKeyDaysAgo(now, weeksAgo * 7 + sinceFirst - i);
    const when = date === today ? 'today' : date > today ? 'future' : 'past';
    return { date, minutes: Math.round((saved.get(date)?.focusedMs ?? 0) / 60_000), when };
  });
  const stats = days.map((d) => saved.get(d.date)).filter((d) => d !== undefined);
  const counts: Record<string, number> = {};
  for (const stat of stats) {
    for (const [name, n] of Object.entries(stat.distractions)) counts[name] = (counts[name] ?? 0) + n;
  }
  return {
    days,
    minutes: days.reduce((sum, d) => sum + d.minutes, 0),
    sessions: stats.reduce((sum, d) => sum + d.sessionsCompleted, 0),
    detours: Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    older: history.some((d) => d.date < days[0].date),
  };
}

const GOOD_DAY_MS = 10 * 60_000;

/**
 * Days in a row with a finished session or ten minutes of focus. Today never breaks it (the day is
 * not over), and one missed day a week is forgiven: people have lives.
 */
export function daysInARow(history: DailyStat[], now: number): number {
  const saved = new Map(history.map((d) => [d.date, d]));
  const good = (daysAgo: number) => {
    const d = saved.get(localDateKeyDaysAgo(now, daysAgo));
    return d !== undefined && (d.sessionsCompleted > 0 || d.focusedMs >= GOOD_DAY_MS);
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
