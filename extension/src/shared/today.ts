// The tasks of the day. Pure functions: a list goes in, a new list comes out.
// The same rules as crates/popout-core/src/today.rs. A copy, so that each app can be tested on its own
// while both are changing (the shared rules will replace the two).
// Only what the person typed and the minutes really worked; never a reason, a site or a window title.

export interface Task {
  id: string;
  text: string;
  /** YYYY-MM-DD it is planned for. Open tasks stay on the list the next days. */
  day: string;
  status: 'open' | 'done';
  /** Real focus spent on it, all days together. */
  focusedMs: number;
  sessions: number;
  /** The last day it was worked on, and how much that day. */
  workedOn?: string;
  workedMs?: number;
  doneAt?: number;
  /** The profile and length used the last time. */
  presetId?: string;
  goalMin?: number;
}

export const MAX_TASK_TEXT = 90;
export const MAX_OPEN_TASKS = 20;
const MAX_TASKS = 200;
const KEEP_DONE_MS = 7 * 86_400_000;

const tidy = (text: string) => [...text.replace(/\s+/g, ' ').trim()].slice(0, MAX_TASK_TEXT).join('').trim();
const sameText = (a: string, b: string) => tidy(a).toLowerCase() === tidy(b).toLowerCase();
const edit = (tasks: Task[], id: string, change: (t: Task) => Task) => tasks.map((t) => (t.id === id ? change(t) : t));

/** What to show today: open tasks first (also those of earlier days), then the ones done today. */
export function todayList(tasks: Task[], day: string, dayOf: (ms: number) => string): Task[] {
  return [
    ...tasks.filter((t) => t.status === 'open' && t.day <= day),
    ...tasks
      .filter((t) => t.status === 'done' && t.doneAt !== undefined && dayOf(t.doneAt) === day)
      .sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0)),
  ];
}

/**
 * Adds a task and says which one it is. The same text as an open task gives that one, so typing it
 * twice does not make two. Null when the text is empty or there are already MAX_OPEN_TASKS open.
 */
export function addTask(
  tasks: Task[],
  { id, text }: { id: string; text: string },
  day: string,
): { tasks: Task[]; task: Task } | null {
  const clean = tidy(text);
  if (!clean) return null;
  const again = tasks.find((t) => t.status === 'open' && sameText(t.text, clean));
  if (again) return { tasks, task: again };
  if (tasks.filter((t) => t.status === 'open').length >= MAX_OPEN_TASKS) return null;
  const task: Task = { id, text: clean, day, status: 'open', focusedMs: 0, sessions: 0 };
  return { tasks: [...tasks, task], task };
}

export function setTaskDone(tasks: Task[], id: string, done: boolean, now: number): Task[] {
  return edit(tasks, id, ({ doneAt: _, ...t }) => (done ? { ...t, status: 'done', doneAt: now } : { ...t, status: 'open' }));
}

export function renameTask(tasks: Task[], id: string, text: string): Task[] {
  const clean = tidy(text);
  return clean ? edit(tasks, id, (t) => ({ ...t, text: clean })) : tasks;
}

export function removeTask(tasks: Task[], id: string): Task[] {
  return tasks.filter((t) => t.id !== id);
}

/** Puts a task in another place of the list. */
export function moveTask(tasks: Task[], id: string, to: number): Task[] {
  const task = tasks.find((t) => t.id === id);
  if (!task) return tasks;
  const rest = tasks.filter((t) => t !== task);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, task);
  return rest;
}

/**
 * A session that worked on the task ended on `day`: add its real minutes. `dayMs` are the ones of
 * that day, when it began the day before.
 */
export function creditTask(
  tasks: Task[],
  id: string,
  focusedMs: number,
  presetId: string,
  goalMin: number,
  day: string,
  dayMs = focusedMs,
): Task[] {
  const more = Math.max(0, focusedMs);
  return edit(tasks, id, (t) => ({
    ...t,
    focusedMs: t.focusedMs + more,
    sessions: t.sessions + 1,
    presetId,
    goalMin,
    workedOn: day,
    workedMs: workedOnDay(t, day) + Math.max(0, dayMs),
  }));
}

/** Focus spent on the task that day (only the last day it was worked on is kept). */
export function workedOnDay(task: Task, day: string): number {
  return task.workedOn === day ? (task.workedMs ?? 0) : 0;
}

/** A deleted profile: the tasks stay, without its id. */
export function forgetProfile(tasks: Task[], id: string): Task[] {
  return tasks.map(({ presetId, ...task }) => (presetId === id || !presetId ? task : { ...task, presetId }));
}

/** Deleting the diary: only what is still to do stays, without what it has behind it. */
export function forgetPast(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => t.status === 'open')
    .map(({ id, text, day }) => ({ id, text, day, status: 'open', focusedMs: 0, sessions: 0 }));
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v);
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** At most MAX_TASKS: the first done ones of the list go, never one still to do. */
function withoutOldest(tasks: Task[]): Task[] {
  let extra = tasks.length - MAX_TASKS;
  return tasks.filter((t) => t.status === 'open' || extra-- <= 0);
}

/** The list as saved on disk, whatever state it is in: keeps what makes sense, forgets old done tasks. */
export function cleanTasks(raw: unknown, now: number): Task[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const t of raw as Array<Partial<Task> | null>) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id || seen.has(t.id)) continue;
    if (typeof t.text !== 'string' || !tidy(t.text) || !isDay(t.day)) continue;
    const done = t.status === 'done' && typeof t.doneAt === 'number' && Number.isFinite(t.doneAt);
    if (done && now - (t.doneAt as number) > KEEP_DONE_MS) continue;
    seen.add(t.id);
    const goalMin = Math.round(count(t.goalMin));
    out.push({
      id: t.id,
      text: tidy(t.text),
      day: t.day,
      status: done ? 'done' : 'open',
      focusedMs: count(t.focusedMs),
      sessions: Math.floor(count(t.sessions)),
      ...(isDay(t.workedOn) && count(t.workedMs) ? { workedOn: t.workedOn, workedMs: count(t.workedMs) } : {}),
      ...(done ? { doneAt: t.doneAt } : {}),
      ...(typeof t.presetId === 'string' && t.presetId ? { presetId: t.presetId } : {}),
      ...(goalMin >= 1 && goalMin <= 600 ? { goalMin } : {}),
    });
  }
  return withoutOldest(out);
}
