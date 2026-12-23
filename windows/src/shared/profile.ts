// A profile as the person sees it: two lists, what goes with the task and what takes them away.
// It is saved in more pieces (apps, sites, blocked, addresses), which only the engine needs.
import { CATALOG, catalogItem, entryLabel, type CatalogItem } from './catalog.ts';
import { normalizeEntry, sameEntry, teachPreset, type PresetEntries } from './match.ts';
import { validateIpOrCidr } from './shield.ts';
import type { Preset, RunningApp } from './types.ts';

export type Side = 'allow' | 'block';

export interface ProfileItem {
  /** As it is saved. */
  entry: string;
  label: string;
  kind: 'app' | 'site' | 'address';
}

const looksLikeApp = (entry: string) => entry.endsWith('.exe') || catalogItem(entry)?.value.endsWith('.exe') === true;

export function profileItems(preset: Preset, side: Side): ProfileItem[] {
  const item = (entry: string, kind: ProfileItem['kind']) => ({ entry, kind, label: kind === 'address' ? entry : entryLabel(entry) });
  if (side === 'allow') {
    return [...preset.apps.map((e) => item(e, 'app')), ...preset.browserKeywords.map((e) => item(e, 'site'))];
  }
  return [
    ...preset.blockedKeywords.map((e) => item(e, looksLikeApp(e) ? 'app' : 'site')),
    ...(preset.blockedIps ?? []).map((e) => item(e, 'address')),
  ];
}

export function withoutItem(preset: Preset, side: Side, { entry, kind }: ProfileItem): Preset {
  const drop = (list: string[]) => list.filter((e) => e !== entry);
  if (kind === 'address') return { ...preset, blockedIps: drop(preset.blockedIps ?? []) };
  if (side === 'block') return { ...preset, blockedKeywords: drop(preset.blockedKeywords) };
  return kind === 'app' ? { ...preset, apps: drop(preset.apps) } : { ...preset, browserKeywords: drop(preset.browserKeywords) };
}

/** Something to add, from the open windows, the well-known ones or what the person typed. */
export interface Offer {
  label: string;
  /** The .exe or the site, when it says more than the label. */
  hint: string;
  entries: PresetEntries;
}

function offer(entry: string, isApp: boolean): Offer {
  const label = entryLabel(entry);
  return {
    label,
    hint: label.toLowerCase() === entry ? '' : entry,
    entries: isApp ? { apps: [entry], sites: [] } : { apps: [], sites: [entry] },
  };
}

export function has(preset: Preset, side: Side, { entries }: Offer): boolean {
  const inside = (list: string[], wanted: string[]) => wanted.every((e) => list.some((x) => sameEntry(x, e)));
  // Slack the app and Slack in a browser are allowed one by one, and blocked by the same words.
  return side === 'block'
    ? inside(preset.blockedKeywords, [...entries.apps, ...entries.sites])
    : inside(preset.apps, entries.apps) && inside(preset.browserKeywords, entries.sites);
}

/** Adding to one list takes it off the other, so the two never disagree. */
export function withOffer(preset: Preset, side: Side, { entries }: Offer): Preset {
  return teachPreset(preset, entries, side);
}

export function withoutOffer(preset: Preset, side: Side, { entries }: Offer): Preset {
  const drop = (list: string[], gone: string[]) => list.filter((x) => !gone.some((e) => sameEntry(x, e)));
  return side === 'block'
    ? { ...preset, blockedKeywords: drop(preset.blockedKeywords, [...entries.apps, ...entries.sites]) }
    : { ...preset, apps: drop(preset.apps, entries.apps), browserKeywords: drop(preset.browserKeywords, entries.sites) };
}

/** The apps open now, once each, that match what was typed. */
export function openOffers(open: RunningApp[], query: string): Offer[] {
  const q = normalizeEntry(query);
  const seen = new Set<string>();
  return open
    .map((a) => offer(normalizeEntry(a.processName), true))
    .filter(({ label, entries: { apps: [exe] } }) => {
      if (!exe || seen.has(exe) || !(label.toLowerCase().includes(q) || exe.includes(q))) return false;
      seen.add(exe);
      return true;
    });
}

const matches = (c: CatalogItem, q: string) =>
  c.label.toLowerCase().includes(q) || c.value.includes(q) || Boolean(c.aliases?.some((a) => a.includes(q)));

/** Well-known ones: the distractions first in their list and last in the other. */
export function knownOffers(side: Side, query: string): Offer[] {
  const q = normalizeEntry(query);
  const rank = (c: CatalogItem) => (c.category === 'media') === (side === 'block') ? 0 : 1;
  return CATALOG.filter((c) => matches(c, q))
    .sort((a, b) => rank(a) - rank(b))
    .map((c) => offer(c.value, c.value.endsWith('.exe')));
}

export type Typed =
  | { kind: 'offers'; app?: Offer; site?: Offer }
  | { kind: 'address'; address: string }
  | { kind: 'badAddress'; reason: 'protected_local' | 'too_broad' }
  | null;

/**
 * What the typed text can be besides the well-known ones: an app, a site or, among the distractions,
 * an internet address. When it may be either (a plain word), both are offered.
 */
export function typedOffer(side: Side, text: string): Typed {
  const address = text.trim();
  // Looked at before the list of well-known ones: "localhost" is there under its number too.
  if (/^[\d.]+(\/\d*)?$|^[\da-f]*:[\da-f:]*(\/\d*)?$/i.test(address)) {
    if (side === 'allow') return null;
    const check = validateIpOrCidr(address);
    if (check.ok) return { kind: 'address', address: check.normalized };
    return check.reason === 'protected_local' || check.reason === 'too_broad'
      ? { kind: 'badAddress', reason: check.reason }
      : null;
  }
  const entry = normalizeEntry(text);
  if (!entry) return null;
  const known = catalogItem(entry);
  if (entry.endsWith('.exe')) return known?.value === entry ? null : { kind: 'offers', app: offer(entry, true) };
  const isSite = entry.includes('.') && !entry.includes(' ');
  if (known) {
    // The well-known one is offered already, but only as an app or only as a site: offer the other.
    if (known.value.endsWith('.exe')) return isSite || side === 'allow' ? { kind: 'offers', site: offer(entry, false) } : null;
    return !isSite && side === 'allow' ? { kind: 'offers', app: offer(entry, true) } : null;
  }
  if (isSite) return { kind: 'offers', site: offer(entry, false) };
  // Blocked words are looked for in both, so there is nothing to choose.
  if (side === 'block') return { kind: 'offers', site: offer(entry, false) };
  return { kind: 'offers', app: offer(entry, true), site: offer(entry, false) };
}
