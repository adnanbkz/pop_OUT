// The achievements, for every app made with HTML. Like the forms of a pet (growth.ts), they are only
// looked at when a session ends, and one that has been won is for good: missing a day takes nothing away.
//
// The diary forgets old days, so what an achievement counts over months is kept here as plain sums, with
// no dates, tasks or sites. None of them asks for very long days or for work at night: those are not
// things to reward.
import { STEPS, type Growth } from './growth.ts';

/** What is added up, session after session. */
export interface Counts {
  /** Focus, in ms. */
  ms: number;
  /** Sessions that reached their goal or finished their task. */
  sessions: number;
  /** Days that count for the days in a row, in a row or not. */
  days: number;
  /** The focus of the longest session, in ms. */
  longest: number;
  /** Finished sessions of CALM_MS or more in which the pet had to say nothing. */
  calm: number;
}

/** What is saved. `won`: ids of ACHIEVEMENTS. */
export interface Feats extends Counts {
  won: string[];
}

/** The counts, and what other places know already: the diary's days in a row and the pets' forms. */
interface Measured extends Counts {
  row: number;
  /** Pets that have evolved, and pets in their last form. */
  grown: number;
  final: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GOOD_DAY_MS = 10 * MINUTE;
export const CALM_MS = 25 * MINUTE;

/**
 * In the order they are shown. The names are in i18n, as `feat_<id>`, and an id never changes: it is what is
 * saved. `row`: the extension keeps 14 days, of which two may be forgiven ones, so never more than 12.
 */
export const ACHIEVEMENTS = [
  { id: 'hour1', icon: 'clock', level: 1, what: 'ms', goal: HOUR },
  { id: 'hour10', icon: 'sun', level: 1, what: 'ms', goal: 10 * HOUR },
  { id: 'hour50', icon: 'diary', level: 2, what: 'ms', goal: 50 * HOUR },
  { id: 'hour100', icon: 'star', level: 3, what: 'ms', goal: 100 * HOUR },
  { id: 'done1', icon: 'play', level: 1, what: 'sessions', goal: 1 },
  { id: 'done10', icon: 'check', level: 2, what: 'sessions', goal: 10 },
  { id: 'done50', icon: 'heart', level: 3, what: 'sessions', goal: 50 },
  { id: 'long45', icon: 'pencil', level: 2, what: 'longest', goal: 45 * MINUTE },
  { id: 'calm1', icon: 'quiet', level: 1, what: 'calm', goal: 1 },
  { id: 'calm10', icon: 'shield', level: 3, what: 'calm', goal: 10 },
  { id: 'row3', icon: 'flame', level: 1, what: 'row', goal: 3 },
  { id: 'row7', icon: 'flame', level: 2, what: 'row', goal: 7 },
  { id: 'row10', icon: 'flame', level: 3, what: 'row', goal: 10 },
  { id: 'days30', icon: 'moon', level: 2, what: 'days', goal: 30 },
  { id: 'days100', icon: 'tree', level: 3, what: 'days', goal: 100 },
  { id: 'pet1', icon: 'paw', level: 1, what: 'grown', goal: 1 },
  { id: 'last1', icon: 'paw', level: 3, what: 'final', goal: 1 },
  { id: 'pet5', icon: 'home', level: 3, what: 'grown', goal: 5 },
] as const satisfies ReadonlyArray<{ id: string; icon: string; level: 1 | 2 | 3; what: keyof Measured; goal: number }>;

export type Achievement = (typeof ACHIEVEMENTS)[number];
export type AchievementId = Achievement['id'];

export const isAchievement = (id: unknown): id is AchievementId => ACHIEVEMENTS.some((one) => one.id === id);

/** The days of the diary by date: their focus, in ms, and how many sessions were finished. */
export type Days = Record<string, { ms: number; finished: number }>;

/** What the achievements need to know that is not theirs. */
export interface Around {
  days: Days;
  /** Days in a row, as the diary counts them. */
  row: number;
  growth: Growth;
}

const good = (day: Days[string] | undefined) => day !== undefined && (day.finished > 0 || day.ms >= GOOD_DAY_MS);
const NOTHING: Feats = { ms: 0, sessions: 0, days: 0, longest: 0, calm: 0, won: [] };

/** Somebody who was here before the achievements starts with what the diary still remembers. */
function fromDiary(days: Days): Feats {
  const all = Object.values(days);
  const sum = (what: 'ms' | 'finished') => all.reduce((total, day) => total + day[what], 0);
  return { ...NOTHING, ms: sum('ms'), sessions: sum('finished'), days: all.filter(good).length };
}

function measure(feats: Feats, { row, growth }: Around): Measured {
  const forms = Object.values(growth).map((pet) => pet.form);
  const last = STEPS[STEPS.length - 1].form;
  return { ...feats, row, grown: forms.filter((form) => form > 1).length, final: forms.filter((form) => form === last).length };
}

function withWon(feats: Feats, around: Around): Feats {
  const now = measure(feats, around);
  return { ...feats, won: ACHIEVEMENTS.filter((one) => feats.won.includes(one.id) || now[one.what] >= one.goal).map((one) => one.id) };
}

export interface Shown {
  one: Achievement;
  won: boolean;
  /** How far it has got, never past the goal. */
  now: number;
}

/** All of them as they are now, to be shown. */
export function achievementsNow(saved: Feats | undefined, around: Around): Shown[] {
  const feats = withWon(saved ?? fromDiary(around.days), around);
  const now = measure(feats, around);
  return ACHIEVEMENTS.map((one) => ({ one, won: feats.won.includes(one.id), now: Math.min(one.goal, now[one.what]) }));
}

/** A session ended. `before`: the days of the diary without it; `around` has it already. */
export function addToFeats(
  saved: Feats | undefined,
  end: { ms: number; finished: boolean; nudges: number; before: Days },
  around: Around,
): { feats: Feats; won: AchievementId[] } {
  const had = saved ?? fromDiary(end.before);
  const newDays = Object.keys(around.days).filter((date) => good(around.days[date]) && !good(end.before[date])).length;
  const calm = end.finished && end.nudges === 0 && end.ms >= CALM_MS;
  const feats = withWon(
    {
      ms: had.ms + Math.max(0, end.ms),
      sessions: had.sessions + (end.finished ? 1 : 0),
      days: had.days + newDays,
      longest: Math.max(had.longest, end.ms),
      calm: had.calm + (calm ? 1 : 0),
      won: had.won,
    },
    around,
  );
  return { feats, won: feats.won.filter(isAchievement).filter((id) => !had.won.includes(id)) };
}

/** "Delete my diary": the counts go, since they say how much somebody worked. What was won stays. */
export function forgetCounts(saved: Feats | undefined, around: Around): Feats | undefined {
  const { won } = withWon(saved ?? fromDiary(around.days), around);
  return won.length ? { ...NOTHING, won } : undefined;
}

/** What was saved, whatever shape it is in. Undefined: nothing yet. */
export function cleanFeats(raw: unknown): Feats | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const saved = raw as Record<string, unknown>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const won = Array.isArray(saved.won) ? saved.won : [];
  return {
    ms: count(saved.ms),
    sessions: count(saved.sessions),
    days: count(saved.days),
    longest: count(saved.longest),
    calm: count(saved.calm),
    won: ACHIEVEMENTS.map((one) => one.id).filter((id) => won.includes(id)),
  };
}
