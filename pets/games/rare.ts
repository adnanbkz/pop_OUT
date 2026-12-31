// "What nobody says": a question with many good answers, and the fewer people would think of yours, the
// more it is worth. There is no clock, and no connection either: how rare an answer is comes from its place
// in the lists below, which go from what everybody says to what almost nobody does.
import { LISTS } from './rare-lists.ts';

export type Theme = keyof typeof LISTS;
export const THEMES = Object.keys(LISTS) as Theme[];
export const QUESTIONS = 5;

export type Rank = 'common' | 'known' | 'rare' | 'unique';
export const POINTS: Record<Rank, number> = { common: 10, known: 30, rare: 60, unique: 100 };

const LANGS = ['en', 'es', 'fr', 'zh', 'ar'] as const;
export type RareLang = (typeof LANGS)[number];

/** Without capitals, accents, spaces or the article, so that people can write as they like. */
export function plain(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u0655\u0640]/g, '')
    .replace(/ة/g, 'ه')
    .replace(/^(the|an?|el|la|los|las|una?|les?|une?|des|l['’])(?=\s|(?<=['’]))/u, '')
    .replace(/(^|\s)ال/g, '$1')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export interface Answer {
  /** As it is written, to show it. */
  name: string;
  rank: Rank;
  accepts: string[];
}

const rankAt = (part: number): Rank => (part < 0.15 ? 'common' : part < 0.45 ? 'known' : part < 0.75 ? 'rare' : 'unique');

/** Every answer of a theme in one language, from the most usual to the rarest. */
export function answersOf(theme: Theme, lang: RareLang): Answer[] {
  const list: string = LISTS[theme];
  // Countries are only codes: the browser knows their names in every language.
  const rows = list.includes('|') ? list.trim().split('\n').map((row) => row.trim().split('|')[LANGS.indexOf(lang)].split('/')) : countries(list, lang);
  return rows.map((names, i) => ({ name: names[0], rank: rankAt(i / rows.length), accepts: names.map(plain) }));
}

/** Other names people use, in any of the languages. */
const ALSO: Record<string, string[]> = {
  US: ['USA', 'EEUU', 'EE. UU.', 'America', 'América', 'Amérique', 'أمريكا'],
  GB: ['England', 'Inglaterra', 'Angleterre', 'Great Britain', 'Gran Bretaña', 'Grande-Bretagne', 'بريطانيا', '英格兰'],
  NL: ['Holland', 'Holanda', 'Hollande', 'هولندا'],
  CZ: ['Czech Republic', 'República Checa', 'République tchèque', 'Chequia', 'التشيك'],
  CI: ['Ivory Coast', 'Costa de Marfil', 'ساحل العاج'],
  CG: ['Congo', 'الكونغو'],
  BA: ['Bosnia', 'Bosnie', 'البوسنة'],
  MK: ['Macedonia', 'Macédoine', 'مقدونيا'],
  VA: ['Vatican', 'Vaticano', 'الفاتيكان'],
  SZ: ['Swaziland', 'Suazilandia'],
  MM: ['Burma', 'Birmania', 'Birmanie', 'بورما'],
  AE: ['Emirates', 'Emiratos', 'Émirats', 'الإمارات'],
  TL: ['East Timor', 'Timor Oriental'],
  TT: ['Trinidad', 'Trinité'],
  DO: ['Dominicana', 'الدومينيكان'],
  GQ: ['Guinea Ecuatorial'],
};

function countries(codes: string, lang: RareLang): string[][] {
  const names = new Intl.DisplayNames([lang === 'zh' ? 'zh-CN' : lang], { type: 'region' });
  const short = new Intl.DisplayNames([lang === 'zh' ? 'zh-CN' : lang], { type: 'region', style: 'short' });
  return codes.trim().split(/\s+/).map((code) => {
    const name = names.of(code) ?? code;
    // "Myanmar (Burma)": without what is between brackets it is good too.
    return [...new Set([name, short.of(code) ?? name, name.replace(/\s*[(（].*$/, ''), ...(ALSO[code] ?? [])])];
  });
}

/** One or many, it is the same answer: strawberry, strawberries. */
const one = (word: string) => (word.length > 3 ? word.replace(/(?:ies|es|s|y|e)$/, '') : word);

/** What somebody wrote, looked for in the list. A letter too many or too few in a long word is forgiven. */
export function find(answers: Answer[], text: string): Answer | undefined {
  const said = plain(text);
  if (!said) return undefined;
  const same = answers.find((a) => a.accepts.some((name) => name === said || one(name) === one(said)));
  return same ?? (said.length > 5 ? answers.find((a) => a.accepts.some((name) => almost(name, said))) : undefined);
}

function almost(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

/** The themes of a game, all different. */
export function newRound(rand: () => number = Math.random): Theme[] {
  const left = [...THEMES];
  return Array.from({ length: QUESTIONS }, () => left.splice(Math.floor(rand() * left.length), 1)[0]);
}
