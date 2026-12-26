// The leaderboard with friends: the only part of pop_OUT that goes online, and only for who joins.
//
// What goes out: a nickname, the id of the pet, and the minutes per day since the Monday of the week they
// joined. Never a task, a profile or a website. When: as a session ends, when the diary is deleted, and
// when the person opens the leaderboard. There is no clock asking for news.
import { SERVER } from './board-server';
import { FIRST_PET } from './pets';
import { ourPets } from './petstore';
import { dayBefore, type Totals } from './stats';
import { getSettings, getTotals } from './storage';

/** What this browser remembers of the group it is in. */
export interface Membership {
  /** The ticket: who has it is this person. It is made here, and the server keeps only a fingerprint of it. */
  secret: string;
  name: string;
  code: string;
  /** The Monday of the week they joined ("2026-12-21"). What came before is nobody's business. */
  since: string;
}

export interface Player {
  id: string;
  name: string;
  pet: string;
  you: boolean;
  /** This week, and the one before. */
  minutes: number;
  before: number;
}

export interface Board {
  code: string;
  /** The first of the group, who can take others out. */
  chief: boolean;
  players: Player[];
}

/** code: no group has it. gone: out of the group. offline: no answer. The rest is what the server says. */
export type Trouble = 'name' | 'code' | 'full' | 'busy' | 'gone' | 'refused' | 'offline';
type Reply<T> = (T & { error?: undefined }) | { error: Trouble };

export const NAME_LETTERS = 20;
const KEY = 'board';
/** Set when somebody else took this person out, to tell them once. */
export const GONE = 'boardGone';

export const boardExists = () => SERVER.url !== '';

export async function membership(): Promise<Membership | null> {
  const m = (await chrome.storage.local.get(KEY))[KEY] as Partial<Membership> | undefined;
  const texts = [m?.secret, m?.name, m?.code, m?.since].every((text) => typeof text === 'string' && text);
  return texts ? (m as Membership) : null;
}

// ---------- The Firefox question ----------
// Firefox 140 and later asks the person itself before an extension may send anything (see build.mjs).

const FIREFOX_ASKS = () => {
  const { browser_specific_settings: own } = chrome.runtime.getManifest() as { browser_specific_settings?: { gecko?: { data_collection_permissions?: { optional?: string[] } } } };
  const optional = own?.gecko?.data_collection_permissions?.optional;
  return optional?.length ? ({ data_collection: optional } as chrome.permissions.Permissions) : null;
};

/** Call it first thing in a click: after waiting for anything else, Firefox no longer takes it for one. */
export async function askBrowser(): Promise<boolean> {
  const wanted = FIREFOX_ASKS();
  return !wanted || chrome.permissions.request(wanted).catch(() => false);
}

async function browserLets(): Promise<boolean> {
  const wanted = FIREFOX_ASKS();
  return !wanted || chrome.permissions.contains(wanted).catch(() => false);
}

// ---------- Talking to the server ----------

type Door = 'board_create' | 'board_join' | 'board_sync' | 'board_leave' | 'board_remove';
const PATIENCE_MS = 10_000;

async function call<T>(door: Door, asks: Record<string, unknown>): Promise<Reply<T>> {
  // Leaving works without it: it is how to delete what is there, and only the ticket goes.
  if (door !== 'board_leave' && !(await browserLets())) return { error: 'refused' };
  const address = `${SERVER.url}/rest/v1/rpc/${door}`;
  const request: RequestInit = {
    method: 'POST',
    headers: { apikey: SERVER.key, 'content-type': 'application/json' },
    body: JSON.stringify(asks),
    // Nothing of the browser goes with it: no cookies, no page it came from.
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(PATIENCE_MS),
  };
  try {
    const answer = await fetch(address, request);
    return answer.ok ? ((await answer.json()) as Reply<T>) : { error: 'offline' };
  } catch {
    return { error: 'offline' };
  }
}

/** One of ours, by its id. The name and the picture of one that somebody brought are theirs: the first pet goes instead. */
const petToSend = async (id: string) => ((await ourPets().catch(() => [])).some((pet) => pet.id === id) ? id : FIRST_PET);

/** The Monday of the week, `weeks` ago. The same week for everybody, whatever day theirs starts on. */
export const mondayOf = (now: number, weeks = 0) => dayBefore(now, ((new Date(now).getDay() + 6) % 7) + weeks * 7);

/**
 * The days to send: this week and the last one, whole, and none from before joining. A day without
 * minutes goes as 0, so that a deleted diary is deleted there too.
 */
export function daysToSend(totals: Totals, since: string, now: number): Record<string, number> {
  const days: Record<string, number> = {};
  const lastWeek = mondayOf(now, 1);
  const first = since > lastWeek ? since : lastWeek;
  for (let ago = 0; ; ago++) {
    const day = dayBefore(now, ago);
    if (day < first) return days;
    days[day] = Math.round((totals[day]?.focusedMs ?? 0) / 60_000);
  }
}

/** Made once per page, so that trying again after a lost answer doesn't leave the same person twice. */
let ticket = '';
function newTicket(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Start a group (no code) or join one. */
export async function enter(name: string, code: string | null): Promise<Trouble | null> {
  ticket ||= newTicket();
  const { petId } = await getSettings();
  const who = { p_secret: ticket, p_name: name, p_pet: await petToSend(petId) };
  const reply = await call<{ code: string }>(code === null ? 'board_create' : 'board_join', code === null ? who : { ...who, p_code: code });
  if (reply.error !== undefined) return reply.error;
  const mine: Membership = { secret: ticket, name, code: reply.code, since: mondayOf(Date.now()) };
  await chrome.storage.local.set({ [KEY]: mine });
  await chrome.storage.local.remove(GONE);
  ticket = '';
  return null;
}

async function forget(mine: Membership): Promise<void> {
  // They may have joined another one while the answer came.
  if ((await membership())?.secret === mine.secret) await chrome.storage.local.remove(KEY);
}

/** Send my minutes and read the leaderboard. Null: not in a group, so nothing was sent. */
export async function syncBoard(rename?: string): Promise<Reply<Board> | null> {
  const mine = boardExists() ? await membership() : null;
  if (!mine) return null;
  const [settings, totals] = await Promise.all([getSettings(), getTotals()]);
  const now = Date.now();
  const name = rename ?? mine.name;
  const reply = await call<Board>('board_sync', {
    p_secret: mine.secret,
    p_name: name,
    p_pet: await petToSend(settings.petId),
    p_today: dayBefore(now, 0),
    p_days: daysToSend(totals, mine.since, now),
  });
  if (reply.error === 'gone') {
    await forget(mine);
    await chrome.storage.local.set({ [GONE]: true });
  }
  if (reply.error !== undefined) return reply;
  if ((reply.code !== mine.code || name !== mine.name) && (await membership())?.secret === mine.secret) {
    await chrome.storage.local.set({ [KEY]: { ...mine, name, code: reply.code } });
  }
  return reply;
}

/** Everything of this person is deleted from the server. Only then does this browser forget its ticket. */
export async function leaveBoard(): Promise<Trouble | null> {
  const mine = await membership();
  if (!mine) return null;
  const reply = await call('board_leave', { p_secret: mine.secret });
  if (reply.error !== undefined) return reply.error;
  await forget(mine);
  return null;
}

export async function takeOut(player: string): Promise<Trouble | null> {
  const mine = await membership();
  if (!mine) return null;
  return (await call('board_remove', { p_secret: mine.secret, p_player: player })).error ?? null;
}

/** What a code looks like, for the empty field. */
export const A_CODE = 'ABCDE-FGHJK';

/** "ABCDE-FGHJK": easier to read aloud and to copy by hand. */
export const showCode = (code: string) => code.replace(/^(.{5})(.{5})$/, '$1-$2');
