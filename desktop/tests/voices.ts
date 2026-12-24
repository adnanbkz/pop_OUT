// What the pets say, read from pets/voices: the app loads it with fetch, tests from the disk.
import { readFileSync } from 'node:fs';
import { setLines, type Lines } from '../src/shared/brain.ts';
import type { Lang } from '../src/shared/types.ts';

export const LANGS: Lang[] = ['en', 'es', 'fr', 'zh', 'ar'];
export const VOICES = Object.fromEntries(
  LANGS.map((lang) => [lang, JSON.parse(readFileSync(new URL(`../../pets/voices/${lang}.json`, import.meta.url), 'utf8'))]),
) as Record<Lang, Lines>;

for (const lang of LANGS) setLines(lang, VOICES[lang]);
