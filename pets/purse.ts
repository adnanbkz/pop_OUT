// The coins, and what they buy: food and clothes for the pets. For every app made with HTML.
//
// Coins come from studying and from nothing else: no real money, and none from the games, or playing
// would pay more than working. There is a limit a day, so that nobody studies more hours than is good
// for them because of a hat. And a pet never goes hungry: when its tummy is empty it only fancies something.
import type { Outfit } from './dress.ts';
import { foodOf, FOODS, SLOTS, wearOf, type FoodId, type Slot, type WearId } from './wardrobe.ts';

export interface Purse {
  coins: number;
  /** The coins of today, for the limit. The day as in the diary: "2026-12-29". */
  today?: { day: string; coins: number };
  /** The last session that gave some, by when it started: what the window says at its end. */
  last?: { session: number; coins: number };
  owned: WearId[];
  /** Pet id → what it wears. The clothes are for all of them. */
  outfits: Record<string, Outfit>;
  /** Pet id → how full it was, out of 100, and when. Only the ones that have eaten. */
  fed: Record<string, { full: number; at: number }>;
}

/** Enough for the first meal and the first flower. */
export const GIFT = 40;
/** A coin a minute, and for a session that reaches its goal a fifth more. */
export const BONUS = 0.2;
/** Four hours of study. */
export const DAY_LIMIT = 240;
/** From full to empty. */
const HOURS_FULL = 24;
const FULL_MS = HOURS_FULL * 3_600_000;
/** Small clock drift is tolerated; anything further ahead is treated as a wrong clock. */
const CLOCK_SKEW_MS = 5 * 60_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const dayOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Local date n calendar days before `now`, as "YYYY-MM-DD". */
function dayBefore(now: number, days: number): string {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return dayOf(d);
}

function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !DAY.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export const newPurse = (): Purse => ({ coins: GIFT, owned: [], outfits: {}, fed: {} });

export interface Ended {
  /** When it started. */
  session: number;
  /** Its focus, in ms. */
  ms: number;
  finished: boolean;
  day: string;
}

/** A session ended. */
export function earn(purse: Purse, { session, ms, finished, day }: Ended): Purse {
  if (purse.last?.session === session) return purse;
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  const had = purse.today?.day === day ? purse.today.coins : 0;
  const coins = Math.max(0, Math.min(DAY_LIMIT - had, minutes + (finished ? Math.floor(minutes * BONUS) : 0)));
  // A late session from an earlier day still pays, without resetting today's daily limit.
  const today = purse.today && day < purse.today.day ? purse.today : { day, coins: had + coins };
  return { ...purse, coins: purse.coins + coins, today, last: { session, coins } };
}

/** What that session gave. */
export const earnedIn = (purse: Purse, session: number | undefined): number => (purse.last && purse.last.session === session ? purse.last.coins : 0);

const of = <T>(all: Record<string, T>, id: string): T | undefined => (Object.hasOwn(all, id) ? all[id] : undefined);

export const outfitOf = (purse: Purse, pet: string): Outfit => of(purse.outfits, pet) ?? {};

/** How full it is now, out of 100. Worked out when somebody looks, so nothing runs meanwhile. */
export function fullness(purse: Purse, pet: string, now: number): number {
  const meal = of(purse.fed, pet);
  if (!meal || meal.at > now + CLOCK_SKEW_MS) return 0;
  const hours = Math.max(0, now - meal.at) / 3_600_000;
  return Math.max(0, Math.round(meal.full - (hours / HOURS_FULL) * 100));
}

/** Each pet has a food it likes the most, always the same one. */
export function favourite(pet: string): FoodId {
  const sum = [...pet].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  return FOODS[sum % FOODS.length].id;
}

/** What a person can do in the shop. */
export type Deed =
  | { do: 'feed'; pet: string; food: FoodId }
  | { do: 'buy'; pet: string; wear: WearId }
  | { do: 'wear'; pet: string; wear: WearId }
  | { do: 'take-off'; pet: string; slot: Slot }
  /** An imported pet was removed: its id holds its name, so nothing of it stays. */
  | { do: 'forget'; pet: string };

/** Above this it wants no more: the food would be thrown away. */
export const FULL = 90;

/** The purse after it, or null when it can't be: no coins, no room in the tummy, not theirs. */
export function shop(purse: Purse, deed: Deed, now: number): Purse | null {
  if (!deed.pet) return null;
  const dressed = (outfit: Outfit): Purse['outfits'] => ({ ...purse.outfits, [deed.pet]: outfit });
  switch (deed.do) {
    case 'feed': {
      const food = foodOf(deed.food);
      const full = fullness(purse, deed.pet, now);
      if (!food || food.price > purse.coins || full >= FULL) return null;
      return { ...purse, coins: purse.coins - food.price, fed: { ...purse.fed, [deed.pet]: { full: Math.min(100, full + food.fills), at: now } } };
    }
    case 'buy': {
      const wear = wearOf(deed.wear);
      if (!wear || wear.price > purse.coins || purse.owned.includes(wear.id)) return null;
      return {
        ...purse,
        coins: purse.coins - wear.price,
        owned: [...purse.owned, wear.id],
        outfits: dressed({ ...outfitOf(purse, deed.pet), [wear.slot]: wear.id }),
      };
    }
    case 'wear': {
      const wear = wearOf(deed.wear);
      if (!wear || !purse.owned.includes(wear.id)) return null;
      return { ...purse, outfits: dressed({ ...outfitOf(purse, deed.pet), [wear.slot]: wear.id }) };
    }
    case 'take-off': {
      const { [deed.slot]: _, ...rest } = outfitOf(purse, deed.pet);
      return { ...purse, outfits: dressed(rest) };
    }
    case 'forget': {
      const { [deed.pet]: _worn, ...outfits } = purse.outfits;
      const { [deed.pet]: _fed, ...fed } = purse.fed;
      return { ...purse, outfits, fed };
    }
    default:
      return null;
  }
}

/** "Delete my diary": what says when and how much somebody worked goes. The coins and the clothes stay. */
export function forgetEarnings({ coins, owned, outfits, fed }: Purse): Purse {
  return { coins, owned, outfits, fed };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : undefined);

/** What was saved, whatever shape it is in. Undefined when nothing was. */
export function cleanPurse(raw: unknown, now?: number, keepDays?: number): Purse | undefined {
  if (!isObject(raw)) return undefined;
  const { today, last } = raw;
  const owned = Array.isArray(raw.owned) ? [...new Set(raw.owned.flatMap((id) => wearOf(id)?.id ?? []))] : [];
  const outfits = Object.entries(isObject(raw.outfits) ? raw.outfits : {}).flatMap(([pet, saved]): Array<[string, Outfit]> => {
    if (!isObject(saved)) return [];
    const outfit: Outfit = {};
    for (const slot of SLOTS) {
      const wear = wearOf(saved[slot]);
      if (wear?.slot === slot && owned.includes(wear.id)) outfit[slot] = wear.id;
    }
    return Object.keys(outfit).length ? [[pet, outfit]] : [];
  });
  const fed = Object.entries(isObject(raw.fed) ? raw.fed : {}).flatMap(([pet, meal]): Array<[string, Purse['fed'][string]]> => {
    const [full, at] = isObject(meal) ? [count(meal.full), count(meal.at)] : [];
    if (!full || at === undefined) return [];
    if (now !== undefined && (at > now + CLOCK_SKEW_MS || now - at >= FULL_MS)) return [];
    return [[pet, { full: Math.min(100, full), at }]];
  });
  const clean: Purse = { coins: count(raw.coins) ?? GIFT, owned, outfits: Object.fromEntries(outfits), fed: Object.fromEntries(fed) };
  const oldest = now !== undefined && keepDays !== undefined ? dayBefore(now, Math.max(0, keepDays - 1)) : undefined;
  if (isObject(today) && isDay(today.day) && (!oldest || today.day >= oldest)) {
    clean.today = { day: today.day, coins: Math.min(DAY_LIMIT, count(today.coins) ?? 0) };
  }
  if (isObject(last)) {
    const session = count(last.session);
    if (session !== undefined) {
      const date = new Date(session);
      if (!oldest || (!Number.isNaN(date.getTime()) && dayOf(date) >= oldest)) {
        clean.last = { session, coins: Math.min(DAY_LIMIT, count(last.coins) ?? 0) };
      }
    }
  }
  return clean;
}
