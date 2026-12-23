// What the pet says and does when something happens. The words are in pets/voices, one file per
// language and six voices in each; here we only choose. No network, no AI.
import { t } from './i18n.ts';
import { onWindows } from './platform.ts';
import type { BubbleKind, Lang, Tone } from './types.ts';

export type BrainEvent =
  | {
      kind: 'distracted';
      target: string;
      task: string;
      streakNudges: number;
      visits: number;
      focusedMin: number;
      /** It is on none of the person's lists: ask instead of telling. */
      soft?: boolean;
    }
  | { kind: 'blocked'; target: string; task: string }
  | { kind: 'back'; task: string; leftMin: number }
  | { kind: 'breakOver'; task: string; leftMin: number }
  | { kind: 'pauseReminder'; task: string; minutes: number }
  | { kind: 'milestone'; percent: number; leftMin: number; task: string }
  | { kind: 'done'; task: string; goalMin: number }
  /** `resting`: asked for with no session on, so it says hello instead of cheering. */
  | { kind: 'motivate'; customPhrases?: string[]; resting?: boolean }
  | { kind: 'test'; target: string; task: string }
  /** Started at sign-in, window hidden: where pop_OUT is (said once). */
  | { kind: 'trayHello' };

export interface Reaction {
  text: string;
  /** What the pet does while it says it (a clip of pets.json). */
  clip: string;
  kind: BubbleKind;
  offerBreak: boolean;
  allowTarget: string | null;
  /** Seconds until the bubble closes by itself, 0 for never. */
  autoHide: number;
}

/** Lines that do not depend on the voice. */
export type SharedPool = 'repeat' | 'tired' | 'blocked' | 'breakOver' | 'pause' | 'finished' | 'test' | 'trayHello' | 'loginHello';
export type VoicePool =
  | 'hello' | 'start' | 'working' | 'distracted' | 'unsure' | 'firm' | 'back'
  | 'milestone' | 'done' | 'stopped' | 'pat' | 'feed' | 'motivate';
export type Voice = 'sunny' | 'calm' | 'nerdy' | 'dramatic' | 'sleepy' | 'coach';
export type Lines = { all: Record<SharedPool, string[]> } & Record<Voice, Record<VoicePool, string[]>>;

const loaded = new Map<Lang, Lines>();

export function setLines(lang: Lang, lines: Lines): void {
  loaded.set(lang, lines);
}

/** Reads the lines of a language, from the app's own files. English is always there as the last resort. */
export async function loadLines(lang: Lang): Promise<void> {
  await Promise.all(
    [...new Set<Lang>([lang, 'en'])]
      .filter((l) => !loaded.has(l))
      .map(async (l) => setLines(l, (await (await fetch(`voices/${l}.json`)).json()) as Lines)),
  );
}

let last = '';

/** One line of a pool, never the same twice in a row. */
export function pickLine(
  lang: Lang,
  voice: string | undefined,
  pool: SharedPool | VoicePool,
  vars: object = {},
  rand: () => number = Math.random,
): string {
  const lines = loaded.get(lang) ?? loaded.get('en');
  const own = lines?.[(voice ?? 'sunny') as Voice] ?? lines?.sunny;
  const all = lines?.all as Record<string, string[]> | undefined;
  return choose(all?.[pool] ?? (own as Record<string, string[]> | undefined)?.[pool] ?? [], vars, rand);
}

function choose(pool: string[], vars: object, rand: () => number): string {
  if (!pool.length) return '';
  const at = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
  const line = pool[at] === last ? pool[(at + 1) % pool.length] : pool[at];
  last = line;
  return line.replace(/\{(\w+)\}/g, (_, key: string) => String((vars as Record<string, unknown>)[key] ?? ''));
}

/**
 * Nudges normally close when the user returns to work (the app sees the switch). This long
 * auto-hide is only a last resort, so a missed event can't leave the pet in the middle of the
 * screen forever.
 */
export const NUDGE_AUTO_HIDE_SEC = 90;

export function react(
  raw: BrainEvent,
  lang: Lang,
  { voice, tone = 'normal' }: { voice?: string; tone?: Tone } = {},
  rand: () => number = Math.random,
): Reaction {
  // A nudge with no readable name still needs one in the user's language, and nothing to allow.
  const unnamed = 'target' in raw && !raw.target.trim();
  const event: BrainEvent = unnamed ? { ...raw, target: t(lang, 'thisAppFallback') } : raw;
  const allowTarget = 'target' in raw && !unnamed ? raw.target : null;
  const say = (pool: SharedPool | VoicePool) => pickLine(lang, voice, pool, event, rand);
  const news = (pool: SharedPool | VoicePool, clip: string, autoHide: number): Reaction => ({
    text: say(pool),
    clip,
    kind: 'news',
    offerBreak: false,
    allowTarget: null,
    autoHide,
  });

  switch (event.kind) {
    case 'distracted': {
      const nudge = { kind: 'nudge', offerBreak: true, allowTarget, autoHide: NUDGE_AUTO_HIDE_SEC } as const;
      if (event.soft && allowTarget) {
        return { ...nudge, kind: 'ask', text: say(event.streakNudges ? 'firm' : 'unsure'), clip: 'curious' };
      }
      if (event.streakNudges > 0) {
        return { ...nudge, text: say('firm'), clip: event.streakNudges > 1 && tone !== 'soft' ? 'upset' : 'point' };
      }
      if (event.focusedMin >= 50 && event.visits === 1) return { ...nudge, text: say('tired'), clip: 'stretch' };
      if (event.visits >= 3 && tone !== 'soft') return { ...nudge, text: say('repeat'), clip: 'point' };
      return { ...nudge, text: say('distracted'), clip: 'tap' };
    }
    case 'blocked':
      return { ...news('blocked', 'peek', 6), kind: 'ask', allowTarget };
    case 'back':
      return news('back', 'cheer', 4);
    case 'trayHello':
      // The first one names Windows.
      return news(onWindows() ? 'trayHello' : 'loginHello', 'wave', 12);
    case 'breakOver':
      return news('breakOver', 'stretch', 8);
    case 'pauseReminder':
      return { ...news('pause', 'peek', 0), kind: 'pause' };
    case 'milestone':
      return news('milestone', 'cheer', 5);
    case 'done':
      return news('done', 'celebrate', 10);
    case 'motivate': {
      const own = (event.customPhrases ?? []).map((s) => s.trim()).filter(Boolean);
      const kind = news(event.resting ? 'hello' : 'motivate', 'wave', 7);
      return own.length ? { ...kind, text: choose(own, {}, rand) } : kind;
    }
    case 'test':
      return { ...news('test', 'tap', 0), kind: 'nudge', offerBreak: true };
  }
}
