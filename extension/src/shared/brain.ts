// What the pet says and does when something happens. The words are in pets/voices, one file per
// language and six voices in each, shared with the other apps; here we only choose. No network, no AI.
//
// The choices are the same as in desktop/src/shared/brain.ts. This is a small copy because that file
// brings the Windows app's texts and types with it (the shared rules will replace both one day).
import { ownJson } from './files';
import { isolate } from './langs';
import type { BubbleKind, Lang, Tone } from './types';

export type Event =
  | {
      kind: 'distracted';
      site: string;
      task: string;
      streakNudges: number;
      visits: number;
      focusedMin: number;
      /** Time off task in this detour, on this site and on others. */
      awayMs?: number;
      /** Ask instead of telling: the gentle tone, or the first reminder about what is on neither list. */
      ask?: boolean;
    }
  | { kind: 'back'; task: string; leftMin: number }
  | { kind: 'breakOver'; task: string; leftMin: number }
  | { kind: 'pause'; task: string; minutes: number }
  | { kind: 'milestone'; percent: number; leftMin: number; task: string }
  | { kind: 'done'; task: string; goalMin: number }
  | { kind: 'test'; site: string; task: string };

export interface Reaction {
  text: string;
  kind: BubbleKind;
  /** What the pet does while it says it (a clip of pets.json). */
  clip: string;
  /** Seconds until the bubble closes by itself, 0 for never. */
  autoHide: number;
}

/** Lines that do not depend on the voice. */
export type SharedPool = 'repeat' | 'tired' | 'breakOver' | 'pause' | 'finished' | 'test';
export type VoicePool =
  | 'hello' | 'start' | 'working' | 'distracted' | 'unsure' | 'firm' | 'back'
  | 'milestone' | 'done' | 'stopped' | 'pat' | 'feed' | 'motivate';
export type Pool = SharedPool | VoicePool;
export const VOICES = ['sunny', 'calm', 'nerdy', 'dramatic', 'sleepy', 'coach'] as const;

/** pets/voices/<lang>.json: "all" has the shared pools, and each voice its own. */
export type Lines = Record<string, Record<string, string[]>>;

const loaded = new Map<Lang, Promise<Lines>>();

/** The lines of a language, read once from the extension's own files. */
export function linesOf(lang: Lang): Promise<Lines> {
  let lines = loaded.get(lang);
  if (!lines) {
    lines = ownJson<Lines>(`voices/${lang}.json`);
    loaded.set(lang, lines);
    // Not kept if it failed, so the next pop-up tries again.
    lines.catch(() => loaded.delete(lang));
  }
  return lines;
}

let last = '';

/** One line of a pool, never the same twice in a row. */
export function pickLine(
  lines: Lines,
  lang: Lang,
  voice: string | undefined,
  pool: Pool,
  vars: object = {},
  rand: () => number = Math.random,
): string {
  const all = lines.all?.[pool] ?? lines[voice ?? 'sunny']?.[pool] ?? lines.sunny?.[pool] ?? [];
  // Before the first minute there is nothing to count: "those 0 min are yours" would sound like mockery.
  const list = (vars as { focusedMin?: number }).focusedMin ? all : all.filter((line) => !line.includes('{focusedMin}'));
  if (!list.length) return '';
  const at = Math.min(list.length - 1, Math.floor(rand() * list.length));
  const line = list[at] === last ? list[(at + 1) % list.length] : list[at];
  last = line;
  // In Arabic a site or a number keeps its own direction inside the sentence.
  return line.replace(/\{(\w+)\}/g, (_, key: string) => isolate(lang, String((vars as Record<string, unknown>)[key] ?? '')));
}

/**
 * Nudges normally close when the user answers or leaves the page. This long auto-hide is only a last
 * resort, so a bubble nobody answers can't stay on a page for ever.
 */
export const NUDGE_AUTO_HIDE_SEC = 90;

/** Decide what the pet does and says. `rand` lets tests make it deterministic. */
export function react(
  event: Event,
  lang: Lang,
  lines: Lines,
  { voice, tone = 'normal' }: { voice?: string; tone?: Tone } = {},
  rand: () => number = Math.random,
): Reaction {
  // The voices call the site {target}, as in the apps for the computer, where it can be a program.
  const vars = 'site' in event ? { ...event, target: event.site } : event;
  const say = (pool: Pool) => pickLine(lines, lang, voice, pool, vars, rand);
  const news = (pool: Pool, clip: string, autoHide: number): Reaction => ({ text: say(pool), kind: 'news', clip, autoHide });

  switch (event.kind) {
    case 'distracted': {
      const nudge = { kind: 'nudge', autoHide: NUDGE_AUTO_HIDE_SEC } as const;
      const again = event.streakNudges > 0;
      if (event.ask) return { ...nudge, kind: 'ask', text: say(again ? 'firm' : 'unsure'), clip: 'curious' };
      if (again) return { ...nudge, text: say('firm'), clip: event.streakNudges > 1 && tone !== 'soft' ? 'upset' : 'point' };
      if (event.focusedMin >= 50 && event.visits === 1) return { ...nudge, text: say('tired'), clip: 'stretch' };
      if (event.visits >= 3 && tone !== 'soft') return { ...nudge, text: say('repeat'), clip: 'point' };
      return { ...nudge, text: say('distracted'), clip: 'tap' };
    }
    case 'back':
      return news('back', 'cheer', 4);
    case 'breakOver':
      return news('breakOver', 'stretch', 8);
    case 'pause':
      return { ...news('pause', 'peek', 0), kind: 'pause' };
    case 'milestone':
      return news('milestone', 'cheer', 5);
    case 'done':
      // Stays until it's closed: the end of a session is worth finding when you look up.
      return news('done', 'celebrate', 0);
    case 'test':
      return { ...news('test', 'tap', 0), kind: 'nudge' };
  }
}
