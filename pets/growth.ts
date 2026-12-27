// When a pet evolves, for every app made with HTML. The drawings are in pets/evolved, made by
// crates/popout-pets like the rest.
//
// A pet has three forms. The next one asks for two things at once: days in a row (the ones the diary
// counts) and time of focus with that pet. So each pet grows with the person who chose it, and
// changing pet does not lose the days in a row. A form is for good: missing a day never undoes it.
import type { Pet } from './player.ts';

export type Form = 1 | 2 | 3;

export interface Grown {
  /** Focus with this pet, in ms. */
  ms: number;
  form: Form;
}

/** Pet id → how far it has got. Only pets that have worked with the person are in it. */
export type Growth = Record<string, Grown>;

export interface Step {
  form: Form;
  /** Days in a row. The extension keeps 14 days, of which two may be forgiven ones: never ask for more than 12. */
  days: number;
  hours: number;
}

export const STEPS: readonly Step[] = [
  { form: 2, days: 3, hours: 2 },
  { form: 3, days: 10, hours: 10 },
];

const HOUR = 3_600_000;
const NEW: Grown = { ms: 0, form: 1 };

export const grownOf = (growth: Growth, id: string): Grown => (Object.hasOwn(growth, id) ? growth[id] : NEW);

/** What the next form asks for, or null when there is no other. */
export const nextStep = (form: Form): Step | null => STEPS.find((step) => step.form > form) ?? null;

/** Adds the focus of a session that ended. `days`: the days in a row, today's session included. */
export function grow(growth: Growth, id: string, ms: number, days: number): { growth: Growth; evolved: boolean } {
  const had = grownOf(growth, id);
  const now: Grown = { ms: had.ms + Math.max(0, ms), form: had.form };
  for (const step of STEPS) {
    if (step.form > now.form && days >= step.days && now.ms >= step.hours * HOUR) now.form = step.form;
  }
  return { growth: { ...growth, [id]: now }, evolved: now.form > had.form };
}

/** Who was there during the session that is running, when the person changes pet halfway. */
export interface Together {
  /** When that session started: what is left from another one does not count. */
  session: number;
  /** Pet id → its part of the focus, in ms. The pet that is there now is not in it: the rest is its own. */
  ms: Record<string, number>;
}

/** The focus until now goes to the pet that leaves. `focused`: all of the session's, so far. */
export function leavePet(together: Together | undefined, session: number, id: string, focused: number): Together {
  const had = together?.session === session ? together.ms : {};
  const given = Object.values(had).reduce((sum, ms) => sum + ms, 0);
  const mine = Math.max(0, focused - given);
  return { session, ms: { ...had, [id]: (Object.hasOwn(had, id) ? had[id] : 0) + mine } };
}

/**
 * A session ended: each of `ours` that was there grows with its part. The ones people bring have only
 * one form, so theirs is not written down. Returns the pets that evolved.
 */
export function growTogether(
  growth: Growth,
  together: Together | undefined,
  end: { session: number; pet: string; focused: number; days: number; ours: string[] },
): { growth: Growth; evolved: string[] } {
  const { ms } = leavePet(together, end.session, end.pet, end.focused);
  const evolved: string[] = [];
  for (const [id, part] of Object.entries(ms)) {
    if (part <= 0 || !end.ours.includes(id)) continue;
    const next = grow(growth, id, part, end.days);
    growth = next.growth;
    if (next.evolved) evolved.push(id);
  }
  return { growth, evolved };
}

/** "Delete my diary": the hours go, since they say how much somebody worked. The forms stay. */
export function forgetHours(growth: Growth): Growth {
  const left = Object.entries(growth).filter(([, grown]) => grown.form > 1);
  return Object.fromEntries(left.map(([id, { form }]) => [id, { ms: 0, form }]));
}

/** What was saved, whatever shape it is in. */
export function cleanGrowth(raw: unknown): Growth {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const pets = Object.entries(raw as Record<string, Partial<Grown> | null>).flatMap(([id, grown]): Array<[string, Grown]> => {
    const ms = typeof grown?.ms === 'number' && Number.isFinite(grown.ms) ? Math.max(0, grown.ms) : 0;
    const form = grown?.form === 2 || grown?.form === 3 ? grown.form : 1;
    return ms > 0 || form > 1 ? [[id, { ms, form }]] : [];
  });
  return Object.fromEntries(pets);
}

export function cleanTogether(raw: unknown): Together | undefined {
  const { session, ms } = (raw ?? {}) as Partial<Together>;
  if (typeof session !== 'number' || typeof ms !== 'object' || ms === null) return undefined;
  const parts = Object.entries(ms).filter(([, part]) => typeof part === 'number' && Number.isFinite(part) && part > 0);
  return { session, ms: Object.fromEntries(parts) };
}

/** One of our pets in one of its forms: the same movements from another picture. Imported pets have one form. */
export function inForm(pet: Pet, form: Form): Pet {
  if (!pet.builtin || form === 1) return pet;
  const url = pet.sheet.url.replace(/[^/]+\.(\w+)$/, `evolved/${pet.id}-${form}.$1`);
  return { ...pet, sheet: { ...pet.sheet, url } };
}
