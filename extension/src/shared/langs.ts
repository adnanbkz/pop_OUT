// The languages pop_OUT speaks, without their texts. The script drawn into web pages
// (overlay.ts) only needs to know which way Arabic reads, so it imports this file and never
// the dictionary in i18n.ts.
import type { Lang } from './types';

export interface LangInfo {
  code: Lang;
  /** The language's name in itself, so everyone can find their own in the list. */
  nativeName: string;
  rtl: boolean;
}

/** Same order and names as the Windows app and the website. */
export const LANGUAGES: readonly LangInfo[] = [
  { code: 'en', nativeName: 'English', rtl: false },
  { code: 'zh', nativeName: '简体中文', rtl: false },
  { code: 'es', nativeName: 'Español', rtl: false },
  { code: 'ar', nativeName: 'العربية', rtl: true },
  { code: 'fr', nativeName: 'Français', rtl: false },
];

export function isLang(value: unknown): value is Lang {
  return LANGUAGES.some((l) => l.code === value);
}

export function isRtl(lang: Lang): boolean {
  return LANGUAGES.some((l) => l.code === lang && l.rtl);
}
