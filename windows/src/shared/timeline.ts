// The session recap: how the focus block actually went, as a thin colored bar on the "Goal
// reached" screen (focus, drifting, breaks and time away). It's built while the session runs,
// from the same banked minutes as the timer: a status and a length per stretch, nothing else (no
// apps, no titles), and at most TIMELINE_LIMIT stretches however long the session.
import type { Status } from './types.ts';

/** One stretch of the session: what it was, and how long (ms). */
export type Segment = [Status, number];

export const TIMELINE_LIMIT = 200;

/** Add `ms` of `status` at the end, joining it to the last stretch when it's the same status. */
export function addToTimeline(timeline: Segment[] | undefined, status: Status, ms: number): Segment[] {
  const list = timeline ? [...timeline] : [];
  if (!(ms > 0)) return list;
  const last = list[list.length - 1];
  if (last && last[0] === status) list[list.length - 1] = [status, last[1] + ms];
  else list.push([status, ms]);
  return list.length > TIMELINE_LIMIT ? halve(list) : list;
}

/**
 * Too many stretches (a long, choppy session): join them two by two, each pair taking the status
 * it spent longer in. The bar keeps its shape; only slivers too thin to see are lost.
 */
function halve(list: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (let i = 0; i < list.length; i += 2) {
    const a = list[i];
    const b = list[i + 1];
    const merged: Segment = b ? [b[1] > a[1] ? b[0] : a[0], a[1] + b[1]] : a;
    const prev = out[out.length - 1];
    if (prev && prev[0] === merged[0]) out[out.length - 1] = [prev[0], prev[1] + merged[1]];
    else out.push(merged);
  }
  return out;
}

const STATUSES: readonly Status[] = ['focus', 'distracted', 'neutral', 'idle', 'paused'];

/** A saved timeline, keeping only well-formed stretches (the file could be old or hand-edited). */
export function cleanTimeline(raw: unknown): Segment[] {
  if (!Array.isArray(raw)) return [];
  let out: Segment[] = [];
  for (const seg of raw) {
    if (Array.isArray(seg) && STATUSES.includes(seg[0]) && typeof seg[1] === 'number' && Number.isFinite(seg[1])) {
      out = addToTimeline(out, seg[0] as Status, seg[1]);
    }
  }
  return out;
}

export type RecapKind = 'focus' | 'drift' | 'away';

export interface Recap {
  /** The bar, in order: one part per run of the same kind. */
  parts: Array<{ kind: RecapKind; ms: number }>;
  /** Whole percentages of the session (they add up to 100 when there is anything). */
  focusPct: number;
  driftPct: number;
  awayPct: number;
}

/** Focus counts as focus, off track as drifting, and everything else (breaks, away, in between) as away. */
export function recapKind(status: Status): RecapKind {
  if (status === 'focus') return 'focus';
  if (status === 'distracted') return 'drift';
  return 'away';
}

export function recapOf(timeline: Segment[] | undefined): Recap | null {
  const parts: Recap['parts'] = [];
  const totals: Record<RecapKind, number> = { focus: 0, drift: 0, away: 0 };
  for (const [status, ms] of timeline ?? []) {
    if (!(ms > 0)) continue;
    const kind = recapKind(status);
    totals[kind] += ms;
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.ms += ms;
    else parts.push({ kind, ms });
  }
  const total = totals.focus + totals.drift + totals.away;
  if (total <= 0) return null;
  // Slivers too thin to see (under 0.5%) join their neighbour, so the bar has no 1-pixel noise.
  const visible: Recap['parts'] = [];
  for (const part of parts) {
    const prev = visible[visible.length - 1];
    if (prev && (part.ms / total < 0.005 || prev.kind === part.kind)) prev.ms += part.ms;
    else if (prev && prev.ms / total < 0.005) visible[visible.length - 1] = { kind: part.kind, ms: prev.ms + part.ms };
    else visible.push({ ...part });
  }
  parts.splice(0, parts.length, ...visible);
  const driftPct = Math.round((totals.drift / total) * 100);
  const awayPct = Math.round((totals.away / total) * 100);
  return { parts, focusPct: Math.max(0, 100 - driftPct - awayPct), driftPct, awayPct };
}

/** The detour visited most often this session (a privacy-safe stats name), or null. */
export function topDetour(distractions: Record<string, number>): string | null {
  let best: string | null = null;
  let count = 0;
  for (const [name, n] of Object.entries(distractions)) {
    if (n > count) {
      best = name;
      count = n;
    }
  }
  return best;
}
