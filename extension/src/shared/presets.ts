// The profiles pop_OUT starts with, and what usually distracts.
import { bestMatch, covers, matchesPattern, normalizePattern } from './match';
import type { Preset } from './types';

/** What takes most people away. Each profile starts with these in "Distracts me". */
export const DISTRACTORS = [
  'youtube.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'facebook.com', 'reddit.com',
  'netflix.com', 'twitch.tv', 'primevideo.com', 'disneyplus.com', 'pinterest.com',
];

/** Well-known sites that go with work, to offer them with one click. */
export const WORK_SITES = [
  'mail.google.com', 'calendar.google.com', 'docs.google.com', 'drive.google.com', 'classroom.google.com',
  'scholar.google.com', 'github.com', 'gitlab.com', 'stackoverflow.com', 'developer.mozilla.org', 'localhost',
  'notion.so', 'slack.com', 'linear.app', 'figma.com', 'overleaf.com', 'wikipedia.org', 'khanacademy.org',
  'coursera.org', 'deepl.com', 'wordreference.com', 'claude.ai', 'chatgpt.com',
];

/** Everything else: what the profile of an older version never said about, or a new one. */
export function defaultBlocked(sites: string[]): string[] {
  return DISTRACTORS.filter((d) => !sites.some((s) => covers(s, d)));
}

const preset = (id: string, name: string, emoji: string, countOutsideBrowser: boolean, sites: string[]): Preset => ({
  id,
  name,
  emoji,
  sites,
  blocked: [...DISTRACTORS],
  askUnlisted: true,
  countOutsideBrowser,
});

export const DEFAULT_PRESETS: Preset[] = [
  preset('work', 'Work', '💼', true, ['mail.google.com', 'calendar.google.com', 'docs.google.com', 'notion.so', 'slack.com', 'linear.app', 'figma.com']),
  preset('study', 'Study', '📚', false, ['wikipedia.org', 'classroom.google.com', 'docs.google.com', 'khanacademy.org', 'coursera.org', 'claude.ai', 'deepl.com']),
  preset('project', 'Code', '🚀', true, ['github.com', 'stackoverflow.com', 'developer.mozilla.org', 'claude.ai', 'localhost', '127.0.0.1']),
];

export type Side = 'sites' | 'blocked';
const other: Record<Side, Side> = { sites: 'blocked', blocked: 'sites' };

/**
 * Adds a site to one list and takes it off the other, with everything inside it, so the two never
 * disagree. `page`: the one the person was looking at when they said so; it has to obey too, so a
 * more exact entry of the other list that covers it also goes.
 */
export function withSite(p: Preset, side: Side, raw: string, page = ''): Preset {
  const site = normalizePattern(raw);
  if (!site) return p;
  const rest = p[other[side]].filter(
    (e) => !covers(site, e) && !(page && matchesPattern(page, e) && normalizePattern(e).length > bestMatch(page, [site])),
  );
  const there = p[side].some((e) => normalizePattern(e) === site);
  return { ...p, [side]: there ? p[side] : [...p[side], site], [other[side]]: rest };
}

export function withoutSite(p: Preset, side: Side, entry: string): Preset {
  return { ...p, [side]: p[side].filter((e) => e !== entry) };
}
