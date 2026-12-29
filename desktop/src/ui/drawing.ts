// Draws the pictures made with letters: coins, food, clothes, the pieces of the games.
import { COIN, squares } from '../../../pets/wardrobe.ts';
import { h } from './dom.ts';

/** As a small picture that CSS makes bigger (`--k` is the size of a square). What it is goes in words beside it. */
export function drawing(art: readonly string[], swap: Record<string, string> = {}): HTMLElement {
  const wide = Math.max(...art.map((row) => row.length));
  const el = h('canvas.drawing', { width: wide, height: art.length, 'aria-hidden': 'true', style: `--w:${wide};--h:${art.length}` });
  const ctx = el.getContext?.('2d');
  const painted = art.map((row) => [...row].map((ink) => swap[ink] ?? ink).join(''));
  if (ctx) {
    for (const [x, y, color] of squares(painted)) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return el;
}

/** The coins there are, or the ones that come (`more`). */
export const coins = (n: number, label: string, more = false): HTMLElement =>
  h('span.coins', { role: 'img', 'aria-label': label }, drawing(COIN), h('b.num', { dir: 'ltr', 'aria-hidden': 'true' }, `${more ? '+' : ''}${n}`));
