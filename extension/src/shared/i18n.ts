// Puts the words on screen. The words themselves are in i18n/, one file per language.
import { ar } from './i18n/ar';
import { en, type Key } from './i18n/en';
import { es } from './i18n/es';
import { fr } from './i18n/fr';
import { zh } from './i18n/zh';
import { isolate, isRtl } from './langs';
import type { Lang, Preset } from './types';

export { detectLang, isLang, isolate, isRtl, LANGUAGES, type LangInfo } from './langs';
export type { Key };

export const DICT: Record<Lang, Record<Key, string>> = { en, zh, es, ar, fr };

export function t(lang: Lang, key: Key): string {
  // A language this version doesn't know (settings from a newer version) falls back to English.
  return DICT[lang]?.[key] ?? en[key];
}

/** t() with {placeholders} filled in, e.g. tf('en', 'whereAstray', { target: 'youtube.com' }). */
export function tf(lang: Lang, key: Key, vars: Record<string, string | number>): string {
  return t(lang, key).replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? isolate(lang, vars[name]) : all));
}

/** Minutes on screen: "45 min", "1 h 5 min", "2 h". */
export function minutesText(lang: Lang, min: number): string {
  if (min < 60) return tf(lang, 'minutesShort', { n: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? tf(lang, 'durationHoursMinutes', { h, m }) : tf(lang, 'durationHours', { h });
}

/** The three profiles pop_OUT starts with, and every name they have had up to version 0.3. */
const OURS: Record<string, { key: Key; before: string[] }> = {
  work: { key: 'presetWork', before: ['Work', '工作', 'Trabajo', 'عمل', 'Travail'] },
  study: { key: 'presetStudy', before: ['Study', '学习', 'Estudio', 'دراسة', 'Études'] },
  project: { key: 'presetProject', before: ['Project', '项目', 'Proyecto', 'مشروع', 'Projet'] },
};

/**
 * The name to show for a profile. Ours are stored with their default name; while it's unchanged (in
 * any language) it's shown in the current language, so a Spanish UI says "Trabajo" instead of
 * "Work". A profile the user renamed keeps its name.
 */
export function presetLabel(p: Pick<Preset, 'id' | 'name'>, lang: Lang): string {
  if (!Object.hasOwn(OURS, p.id)) return p.name;
  const { key, before } = OURS[p.id];
  return before.includes(p.name) || Object.values(DICT).some((d) => d[key] === p.name) ? t(lang, key) : p.name;
}

/** The language for screen readers and fonts, the direction for the whole layout (Arabic is RTL). */
export function setPageLanguage(lang: Lang): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtl(lang) ? 'rtl' : 'ltr';
}
