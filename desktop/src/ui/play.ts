// The Play page: feed the pet, dress it and play something quiet with it. The extension uses it too: each
// app says how to read and save (see PlayHost).
import { DAY_LIMIT, favourite, FULL, fullness, outfitOf, type Deed, type Purse } from '../../../pets/purse.ts';
import type { Pet } from '../../../pets/player.ts';
import { COIN, FOODS, pictureOf, WEARS } from '../../../pets/wardrobe.ts';
import type { PlayKey } from '../shared/i18n/play.ts';
import { chips, h, icon, show } from './dom.ts';
import { coins, drawing } from './drawing.ts';
import { drawGames, stopGames } from './games.ts';

export interface PlayHost {
  tr: (key: PlayKey, vars?: Record<string, string | number>) => string;
  lang: () => 'en' | 'es' | 'fr' | 'zh' | 'ar';
  purse: () => Purse;
  /** The day of today, as in the diary. */
  today: () => string;
  /** The pet of the person, dressed and in its form. */
  pet: () => Pet;
  /** Where the pet is on this page, and what it does once. */
  petEl: HTMLElement;
  once: (clip: string) => void;
  place: () => string;
  /** What it says when it eats, in its own voice. */
  thanks: () => string;
  /** False when it could not be done. */
  shop: (deed: Deed) => Promise<boolean>;
  /** There is a session: it is not the moment to play. */
  busy: () => boolean;
  /** Whether the Play page is still open on screen. */
  shown?: () => boolean;
  draw: () => void;
}

export type PlaySection = 'food' | 'clothes' | 'games';
let section: PlaySection = 'food';
/** What the pet has just said, until something else is done. */
let said = '';
export function openSection(next: PlaySection): void {
  if (next !== 'games') stopGames();
  section = next;
  said = '';
}

export function drawPlay(host: PlayHost): void {
  const { tr } = host;
  const pet = host.pet();
  const purse = host.purse();
  const now = Date.now();
  const full = fullness(purse, pet.id, now);
  const today = purse.today?.day === host.today() ? purse.today.coins : 0;
  const sections: Array<{ value: PlaySection; label: string }> = [
    { value: 'food', label: tr('playFood') },
    { value: 'clothes', label: tr('playClothes') },
    { value: 'games', label: tr('playGames') },
  ];
  show(
    'pets play',
    h('section.place.pet-card', { style: host.place() }, host.petEl, coins(purse.coins, tr('playCoins', { n: purse.coins }))),
    h(
      'section.pet-info',
      {},
      h('div.pet-name', {}, h('h1', { dir: 'auto' }, pet.name)),
      h(
        'div.tummy',
        {},
        icon('heart'),
        h(
          'div.meter',
          { role: 'progressbar', 'aria-label': tr('playTummy'), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': full, style: `--done:${full / 100}` },
          h('i'),
        ),
      ),
      h('p', { role: 'status' }, said || (full >= FULL ? tr('playFull', { name: pet.name }) : tr('playFancies', { name: pet.name, food: tr(`food_${favourite(pet.id)}`) }))),
      h('p.small.muted', {}, tr('playHow', { n: today, max: DAY_LIMIT })),
    ),
    h(
      'section.pet-shelf',
      { 'aria-label': tr('navPlay') },
      h('div.col', {}, chips(tr('playSections'), sections, section, (next) => (openSection(next), host.draw()))),
      h(
        'div.play-shelf',
        { 'data-scroll': `play:${section}` },
        section === 'food' ? food(host, full) : section === 'clothes' ? clothes(host, pet) : drawGames(host),
      ),
    ),
  );
}

/** One thing of the shop, with its picture, its name and what it costs. */
function thing(art: string[], name: string, foot: HTMLElement, props: Record<string, unknown>): HTMLElement {
  return h('li', {}, h('button.face.thing', props, drawing(art), h('span', {}, name), foot));
}

const price = (n: number) => h('span.price', {}, drawing(COIN), String(n));

function food(host: PlayHost, full: number): HTMLElement {
  const { tr } = host;
  const pet = host.pet();
  const give = async (id: (typeof FOODS)[number]['id']) => {
    if (!(await host.shop({ do: 'feed', pet: pet.id, food: id }))) return;
    host.once(id === favourite(pet.id) ? 'celebrate' : 'eat');
    said = host.thanks();
    host.draw();
  };
  return h(
    'div.col',
    {},
    h(
      'ul.things',
      {},
      FOODS.map((one) => {
        const item = tr(`food_${one.id}`);
        return thing(one.art, item, price(one.price), {
          'data-k': `food:${one.id}`,
          'aria-label': tr('playGive', { item, n: one.price }),
          disabled: full >= FULL || one.price > host.purse().coins,
          onclick: () => void give(one.id),
        });
      }),
    ),
    h('p.small.muted', {}, tr('playNeverHungry')),
  );
}

function clothes(host: PlayHost, pet: Pet): HTMLElement {
  const { tr } = host;
  if (!pet.builtin) return h('p', {}, tr('playNoClothes'));
  const purse = host.purse();
  const outfit = outfitOf(purse, pet.id);
  const act = async (deed: Deed) => {
    if ((await host.shop(deed)) && deed.do !== 'take-off') host.once('cheer');
  };
  return h(
    'ul.things',
    {},
    WEARS.map((one) => {
      const item = tr(`wear_${one.id}`);
      const mine = purse.owned.includes(one.id);
      const on = outfit[one.slot] === one.id;
      const foot = mine ? h('span.price', {}, on && icon('check'), tr(on ? 'playTakeOff' : 'playWear')) : price(one.price);
      const deed: Deed = on ? { do: 'take-off', pet: pet.id, slot: one.slot } : { do: mine ? 'wear' : 'buy', pet: pet.id, wear: one.id };
      return thing(pictureOf(one), item, foot, {
        'data-k': `wear:${one.id}`,
        'aria-label': mine ? `${item}: ${tr(on ? 'playTakeOff' : 'playWear')}` : tr('playBuy', { item, n: one.price }),
        'aria-pressed': mine ? on : null,
        disabled: !mine && one.price > purse.coins,
        onclick: () => void act(deed),
      });
    }),
  );
}
