// The colours of the pet's bubble in each place. Web pages can't load design/retro.css (that would
// tell any site that pop_OUT is installed), so the few it needs travel inside the message.
// tests/contrast.test.ts checks that they are still the ones in retro.css.
import type { BubbleColors, Place, Theme } from './types';

export const PLACES: Place[] = ['paper', 'obsidian', 'forest', 'sakura', 'butter', 'matcha'];

/** Which variable of retro.css each colour is. */
export const COLOR_NAMES: Record<keyof BubbleColors, string> = {
  ink: '--ink',
  text: '--text',
  muted: '--muted',
  card: '--card',
  raise: '--raise',
  well: '--well',
  edge: '--edge',
  brand: '--brand',
  lip: '--brand-lip',
  up: '--brand-up',
  onBrand: '--on-brand',
  focus: '--focus',
};

const ORDER = Object.keys(COLOR_NAMES) as (keyof BubbleColors)[];
const colors = (list: string): BubbleColors =>
  Object.fromEntries(list.split(' ').map((c, i) => [ORDER[i], `#${c}`])) as unknown as BubbleColors;

export const BUBBLE_COLORS: Record<Place, BubbleColors> = {
  //                 ink    text   muted  card   raise  well   edge   brand  lip    up     onBrand focus
  paper: colors('4a2a3f 43263a 77505f fff6e3 fff6e3 fbe5c8 dcb491 ff9474 d9604a ffc0a4 43263a 2f6fd0'),
  obsidian: colors('150d26 f6ecff c5b5e2 2f2355 4a3a80 21183f 57447f ff9d7c c75d55 ffc6ae 2b1434 ffd06b'),
  forest: colors('24463a 1f3d33 4c6d5d fafbe9 fafbe9 e0efcb a9c78f 94d272 559d50 c4ec9f 1f3d33 a3432f'),
  sakura: colors('6b2f4e 5a2742 87506b fff7f8 fff7f8 ffe1ea f0aec4 ff9fbd d95f8a ffcfdd 5a2742 2f6fd0'),
  butter: colors('6a3524 5a2d20 855340 fffaec fffaec ffedbd e8bd77 ffc34a d98a2b ffe291 5a2d20 1f6d86'),
  matcha: colors('3b4a2c 334126 5d6b48 fdfcf0 fdfcf0 ebf0d4 bccb97 a6cb74 6b9449 cfe5a6 2f3d22 a3432f'),
};

/**
 * The place to show. The study by day and the attic by night, unless the person chose one. Settings
 * of version 0.3 have no place, and a newer version may have more: both get the automatic one.
 */
export function placeOf(theme: Theme | undefined, dark: boolean): Place {
  if (theme && Object.hasOwn(BUBBLE_COLORS, theme)) return theme as Place;
  return dark ? 'obsidian' : 'paper';
}

export function bubbleColors(theme: Theme | undefined): { light: BubbleColors; dark: BubbleColors } {
  return { light: BUBBLE_COLORS[placeOf(theme, false)], dark: BUBBLE_COLORS[placeOf(theme, true)] };
}
