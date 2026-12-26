// The shelf of achievements: the ones won, and how far the others have got. The extension uses it too.
import type { Achievement, AchievementId, Shown } from '../../../pets/achievements.ts';
import { h, icon } from './dom.ts';

type Key = 'feats' | 'featsCount' | 'featsHint' | 'featWon' | 'featsWon' | 'featDone' | 'featSoFar' | `feat_${AchievementId}` | `featAsks_${Achievement['what']}`;

interface Words {
  tr: (key: Key, vars?: Record<string, string | number>) => string;
  minutes: (min: number) => string;
}

function card({ one, won, now }: Shown, { tr, minutes }: Words): HTMLElement {
  const isTime = one.what === 'ms' || one.what === 'longest';
  const amount = (n: number) => (isTime ? minutes(Math.floor(n / 60_000)) : String(n));
  const part = now / one.goal;
  return h(
    won ? 'li.feat.won' : 'li.feat',
    { 'data-feat': one.id },
    h('span.medal', { 'data-level': one.level }, icon(one.icon, true)),
    h(
      'div',
      {},
      h('b', {}, tr(`feat_${one.id}`)),
      h('span.small.muted', {}, tr(`featAsks_${one.what}`, { goal: amount(one.goal) })),
      won
        ? h('span.small.done', {}, icon('check'), tr('featDone'))
        : h('span.small.so-far', {}, h('span.meter', { 'aria-hidden': 'true', style: `--done:${part.toFixed(3)}` }, h('i')), tr('featSoFar', { now: amount(now), goal: amount(one.goal) })),
    ),
  );
}

export function achievementsOf(all: Shown[], words: Words): HTMLElement {
  const { tr } = words;
  return h(
    'section',
    { id: 'feats' },
    h('div.row.wrap', {}, h('h2.grow', {}, tr('feats')), h('span.muted', {}, countOf(all, words))),
    h('p.small.muted', {}, tr('featsHint')),
    h('ul.feats', {}, all.map((shown) => card(shown, words))),
  );
}

export const countOf = (all: Shown[], { tr }: Pick<Words, 'tr'>): string => tr('featsCount', { n: all.filter((one) => one.won).length, all: all.length });

/** What to say of the ones just won: the name of one, or how many. */
export function newsOf(won: AchievementId[], { tr }: Pick<Words, 'tr'>): { key: 'featWon' | 'featsWon'; vars: Record<string, string | number> } {
  return won.length === 1 ? { key: 'featWon', vars: { name: tr(`feat_${won[0]}`) } } : { key: 'featsWon', vars: { n: won.length } };
}
