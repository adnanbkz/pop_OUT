// The languages of the app: the five most spoken but Hindi. The words are in i18n/, one file each.
import { ar } from './i18n/ar.ts';
import { en, type Key } from './i18n/en.ts';
import { es } from './i18n/es.ts';
import { fr } from './i18n/fr.ts';
import { zh } from './i18n/zh.ts';
import type { Lang } from './types';

export type { Key };

export const LANGUAGES: Array<{ code: Lang; nativeName: string }> = [
  { code: 'en', nativeName: 'English' },
  { code: 'zh', nativeName: '简体中文' },
  { code: 'es', nativeName: 'Español' },
  { code: 'ar', nativeName: 'العربية' },
  { code: 'fr', nativeName: 'Français' },
];

export const DICT: Record<Lang, Record<Key, string>> = { en, zh, es, ar, fr };

/** Arabic is written from right to left. */
export const isRtl = (lang: Lang) => lang === 'ar';

/**
 * A name or a number inside a sentence. In Arabic it goes between invisible marks: without them "YouTube" drags the
 * number next to it along, and turns a line that begins with it around.
 */
export const isolate = (lang: Lang, value: string | number): string => (isRtl(lang) ? `\u2068${value}\u2069` : String(value));

export function t(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  const base = DICT[lang]?.[key] ?? en[key];
  if (!vars) return base;
  return base.replace(/\{(\w+)\}/g, (_, k: string) => isolate(lang, vars[k] ?? ''));
}

/** Minutes on screen: "45 min", "1 h 5 min", "2 h". */
export function fmtMinutes(lang: Lang, min: number): string {
  if (min < 60) return t(lang, 'minutesShort', { n: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? t(lang, 'durationHoursMinutes', { h, m }) : t(lang, 'durationHours', { h });
}

export function detectLang(locale?: string): Lang {
  const raw = (locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en') ?? 'en').toLowerCase();
  return LANGUAGES.find((l) => raw.startsWith(l.code))?.code ?? 'en';
}
