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

/** One of our pets in one of its forms: the same movements from another picture. Imported pets have one form. */
export function inForm(pet: Pet, form: Form): Pet {
  if (!pet.builtin || form === 1) return pet;
  const url = pet.sheet.url.replace(/[^/]+$/, `evolved/${pet.id}-${form}.png`);
  return { ...pet, sheet: { ...pet.sheet, url } };
}
