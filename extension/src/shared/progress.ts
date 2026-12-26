// The progress that an account keeps, and how two browsers add up. Only sums: nothing here goes online.
//
// Each browser has a drawer of its own in the account, with what was done in it. What the person sees is their
// own drawer plus what the others have. In plain words: two purses, and nobody ever counts the same coin twice.
// So, to know what is in this browser's drawer: all that it shows, less what came from the others.
import type { Form, Growth } from '../../../pets/growth.ts';
import { recentTotals, type DayTotals, type Totals } from './stats';

/** What the achievements count, and the ones that are won. */
export interface Feats {
  ms: number;
  sessions: number;
  days: number;
  /** The longest session, in ms. */
  longest: number;
  calm: number;
  won: string[];
}

export interface Progress {
  days: Totals;
  pets: Growth;
  /** Null until there are any. */
  feats: Feats | null;
}

export const nothing = (): Progress => ({ days: {}, pets: {}, feats: null });

const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const isObject = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function cleanFeats(raw: unknown): Feats | null {
  if (!isObject(raw)) return null;
  const won: string[] = Array.isArray(raw.won) ? raw.won.filter((id: unknown) => typeof id === 'string' && /^[a-z0-9]{1,40}$/.test(id)) : [];
  return { ms: whole(raw.ms), sessions: whole(raw.sessions), days: whole(raw.days), longest: whole(raw.longest), calm: whole(raw.calm), won: [...new Set(won)].sort() };
}

// ---------- Adding and taking away ----------

type Sum = (a: number, b: number) => number;
const plus: Sum = (a, b) => a + b;
const less: Sum = (a, b) => Math.max(0, a - b);

const DAY: Array<keyof DayTotals> = ['focusedMs', 'sessions', 'goals', 'nudges', 'comebacks'];

function sumDays(a: Totals, b: Totals, sum: Sum): Totals {
  const days: Totals = {};
  for (const day of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const both = Object.fromEntries(DAY.map((what) => [what, sum(whole(a[day]?.[what]), whole(b[day]?.[what]))])) as unknown as DayTotals;
    if (DAY.some((what) => both[what] > 0)) days[day] = both;
  }
  return days;
}

/** A form is for good, and so is what was won: they are never taken away, only joined. */
function sumPets(a: Growth, b: Growth, sum: Sum): Growth {
  const pets: Growth = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const ms = sum(whole(a[id]?.ms), whole(b[id]?.ms));
    const form = (sum === plus ? Math.max(a[id]?.form ?? 1, b[id]?.form ?? 1) : (a[id]?.form ?? 1)) as Form;
    if (ms > 0 || form > 1) pets[id] = { ms, form };
  }
  return pets;
}

function sumFeats(a: Feats | null, b: Feats | null, sum: Sum): Feats | null {
  if (!a || !b) return sum === plus ? (a ?? b) : a;
  return {
    ms: sum(a.ms, b.ms),
    sessions: sum(a.sessions, b.sessions),
    days: sum(a.days, b.days),
    longest: sum === plus ? Math.max(a.longest, b.longest) : a.longest,
    calm: sum(a.calm, b.calm),
    won: sum === plus ? [...new Set([...a.won, ...b.won])].sort() : a.won,
  };
}

const combine = (a: Progress, b: Progress, sum: Sum): Progress => ({ days: sumDays(a.days, b.days, sum), pets: sumPets(a.pets, b.pets, sum), feats: sumFeats(a.feats, b.feats, sum) });
export const join = (a: Progress, b: Progress): Progress => combine(a, b, plus);
export const takeAway = (all: Progress, others: Progress): Progress => combine(all, others, less);

/** "Delete my diary": no numbers, but the forms and what was won stay. */
export const withoutNumbers = (p: Progress): Progress => ({
  days: {},
  pets: Object.fromEntries(Object.entries(p.pets).filter(([, grown]) => grown.form > 1).map(([id, { form }]) => [id, { ms: 0, form }])),
  feats: p.feats && { ms: 0, sessions: 0, days: 0, longest: 0, calm: 0, won: p.feats.won },
});

/** Only the days that the diary keeps. */
export const recent = (p: Progress, now: number): Progress => ({ ...p, days: recentTotals(p.days, now) });

// ---------- On the wire ----------

/** What goes out, and nothing else does: dates, ids of our pets and of the achievements, and numbers. */
export const packed = (p: Progress) => ({
  p_days: Object.fromEntries(Object.entries(p.days).map(([day, t]) => [day, DAY.map((what) => whole(t[what]))])),
  p_pets: Object.fromEntries(Object.entries(p.pets).map(([id, { ms, form }]) => [id, [whole(ms), form]])),
  p_feats: p.feats,
});

/** What came back. */
export function unpacked(raw: unknown): Progress {
  const { days, pets, feats } = isObject(raw) ? raw : ({} as Record<string, any>);
  return {
    days: Object.fromEntries(
      Object.entries(isObject(days) ? days : {})
        .filter(([day, t]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Array.isArray(t))
        .map(([day, t]) => [day, Object.fromEntries(DAY.map((what, at) => [what, whole(t[at])])) as unknown as DayTotals]),
    ),
    pets: Object.fromEntries(
      Object.entries(isObject(pets) ? pets : {})
        .filter(([id, grown]) => /^[a-z0-9-]{1,40}$/.test(id) && Array.isArray(grown))
        .map(([id, [ms, form]]) => [id, { ms: whole(ms), form: (form === 2 || form === 3 ? form : 1) as Form }]),
    ),
    feats: cleanFeats(feats),
  };
}
