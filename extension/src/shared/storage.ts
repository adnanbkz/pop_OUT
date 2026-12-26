// Thin wrapper around chrome.storage.local (on-device only, never synced). Everything that is read
// goes through clean.ts, so an older version's data, or damaged data, never reaches the rest.
import { cleanFeats, type Feats } from '../../../pets/achievements.ts';
import { cleanGrowth, cleanTogether, type Growth, type Together } from '../../../pets/growth.ts';
import { cleanSession, cleanSettings, cleanTotals } from './clean';
import { recentTotals, type Totals } from './stats';
import { cleanTasks, type Task } from './today';
import type { Session, Settings } from './types';

export async function getSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings');
  return cleanSettings(settings);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

export async function getSession(): Promise<Session | null> {
  const { session } = await chrome.storage.local.get('session');
  return cleanSession(session, Date.now());
}

export async function saveSession(session: Session | null): Promise<void> {
  if (session) await chrome.storage.local.set({ session });
  else await chrome.storage.local.remove('session');
}

/** The tasks of the day. Finished ones go after a week (see today.ts). */
export async function getTasks(): Promise<Task[]> {
  const { tasks } = await chrome.storage.local.get('tasks');
  return cleanTasks(tasks, Date.now());
}

export async function saveTasks(tasks: Task[]): Promise<void> {
  if (tasks.length) await chrome.storage.local.set({ tasks });
  else await chrome.storage.local.remove('tasks');
}

/** Daily totals for the last 14 days (see stats.ts): numbers only, never site names. */
export async function getTotals(): Promise<Totals> {
  const { totals } = await chrome.storage.local.get('totals');
  return cleanTotals(totals);
}

export async function saveTotals(totals: Totals | null): Promise<void> {
  if (totals) await chrome.storage.local.set({ totals });
  else await chrome.storage.local.remove('totals');
}

/** How far each pet has got: its hours with you and its form (see pets/growth.ts). */
export async function getGrowth(): Promise<Growth> {
  const { growth } = await chrome.storage.local.get('growth');
  return cleanGrowth(growth);
}

export async function saveGrowth(growth: Growth): Promise<void> {
  if (Object.keys(growth).length) await chrome.storage.local.set({ growth });
  else await chrome.storage.local.remove('growth');
}

/** What the achievements add up, and the ones won (see pets/achievements.ts). Undefined before the first session. */
export async function getFeats(): Promise<Feats | undefined> {
  const { feats } = await chrome.storage.local.get('feats');
  return cleanFeats(feats);
}

export async function saveFeats(feats: Feats | undefined): Promise<void> {
  if (feats) await chrome.storage.local.set({ feats });
  else await chrome.storage.local.remove('feats');
}

/** Which pets have been there in the running session, if the person changed pet. Gone when it ends. */
export async function getTogether(): Promise<Together | undefined> {
  const { together } = await chrome.storage.local.get('together');
  return cleanTogether(together);
}

export async function saveTogether(together: Together | null): Promise<void> {
  if (together) await chrome.storage.local.set({ together });
  else await chrome.storage.local.remove('together');
}

/**
 * Drop what is past its time (days older than 14, tasks finished a week ago) and return the days
 * that are left. Writes only when something goes, so opening the popup costs no write on most days.
 * A failed write leaves it for the next check.
 */
export async function dropOld(now: number): Promise<Totals> {
  const saved = await chrome.storage.local.get(['totals', 'tasks']);
  const totals = cleanTotals(saved.totals);
  const kept = recentTotals(totals, now);
  const left = Object.keys(kept).length;
  if (left < Object.keys(totals).length) await saveTotals(left ? kept : null).catch(() => undefined);
  const tasks = cleanTasks(saved.tasks, now);
  if (Array.isArray(saved.tasks) && tasks.length < saved.tasks.length) await saveTasks(tasks).catch(() => undefined);
  return kept;
}

/** Little things a page remembers for itself, like "the tip was closed". */
export async function getNote<T>(key: string): Promise<T | undefined> {
  return (await chrome.storage.local.get(key))[key] as T | undefined;
}

/** `undefined` forgets it. */
export async function setNote(key: string, value: unknown): Promise<void> {
  if (value === undefined) await chrome.storage.local.remove(key);
  else await chrome.storage.local.set({ [key]: value });
}
