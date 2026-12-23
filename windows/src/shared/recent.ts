// Recent tasks, so the same focus block can start again in one click (tray, or the task box).
// Most sessions repeat a task, so retyping it was friction. Only what's needed to start again is
// kept (the words the user typed, the preset and the minutes), and only the last few.
import type { Task } from './today.ts';
import type { Preset, RecentTask } from './types.ts';

/** How many recent tasks are remembered. */
export const RECENT_LIMIT = 5;
/** How many of them the tray menu offers (matches MAX_RECENT in tray.rs). */
export const MAX_TRAY_RECENT = 3;

/** The list with this task first, without an older copy of it, and no longer than RECENT_LIMIT. */
export function rememberTask(list: RecentTask[] | undefined, next: RecentTask): RecentTask[] {
  const task = next.task.trim();
  if (!task) return list ?? [];
  const key = task.toLowerCase();
  const rest = (list ?? []).filter((r) => r.task.trim().toLowerCase() !== key);
  return [{ ...next, task }, ...rest].slice(0, RECENT_LIMIT);
}

/** The saved list, keeping only well-formed entries (the file could be old or hand-edited). */
export function cleanRecentTasks(raw: unknown): RecentTask[] {
  if (!Array.isArray(raw)) return [];
  let out: RecentTask[] = [];
  // Oldest first, so rememberTask leaves the newest on top and drops duplicates and blanks.
  for (const r of [...raw].reverse() as Array<Partial<RecentTask> | null>) {
    if (r && typeof r.task === 'string' && typeof r.presetId === 'string' && typeof r.goalMin === 'number') {
      out = rememberTask(out, { task: r.task.slice(0, 90), presetId: r.presetId, goalMin: r.goalMin });
    }
  }
  return out;
}

/** What to start for a recent task: its preset, or the first one if that preset was deleted. */
export function recentToStart(recent: RecentTask, presets: Preset[]): RecentTask | null {
  const preset = presets.find((p) => p.id === recent.presetId) ?? presets[0];
  if (!preset || !recent.task.trim()) return null;
  return { task: recent.task.trim(), presetId: preset.id, goalMin: Math.max(1, Math.min(600, Math.round(recent.goalMin) || 25)) };
}

/**
 * Point whatever still names a missing preset (the last one used, recent tasks) at the first preset
 * left. A custom preset's id is made from its name ("acme-job-hunt-…"), so after Delete preset the
 * old id would keep that name in the saved file. Starting a recent task already falls back to the
 * first preset (recentToStart), so nothing changes for the user. The tasks of the day only forget it.
 */
export function withoutMissingPresets<T extends { lastPresetId: string; recentTasks?: RecentTask[]; tasks?: Task[] }>(
  saved: T,
  presets: Preset[],
): T {
  const ids = new Set(presets.map((p) => p.id));
  const fallback = presets[0]?.id ?? '';
  const keep = (id: string) => (ids.has(id) ? id : fallback);
  return {
    ...saved,
    lastPresetId: keep(saved.lastPresetId),
    recentTasks: saved.recentTasks?.map((r) => ({ ...r, presetId: keep(r.presetId) })),
    ...(saved.tasks
      ? { tasks: saved.tasks.map(({ presetId, ...task }) => (presetId && ids.has(presetId) ? { ...task, presetId } : task)) }
      : {}),
  };
}

/** A task name short enough for a menu line. */
export function shortTask(task: string, max = 32): string {
  const clean = task.trim().replace(/\s+/g, ' ');
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}
