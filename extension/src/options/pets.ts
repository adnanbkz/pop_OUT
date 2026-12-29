// The pets: the one you are looking at, in its place, and the shelf with all of them.
import { formsOf } from '../../../desktop/src/ui/forms.ts';
import { openSection } from '../../../desktop/src/ui/play.ts';
import { grownOf, inForm } from '../../../pets/growth.ts';
import { outfitOf } from '../../../pets/purse.ts';
import { framePosition, type Pet } from '../../../pets/player.ts';
import { askFirst, button, chips, h, icon, show } from '../../../desktop/src/ui/dom.ts';
import type { Key } from '../shared/i18n';
import { closet, customPets, ourPets, removeCustomPet } from '../shared/petstore';
import { FIRST_PET } from '../shared/pets';
import { daysInARow } from '../shared/diary';
import { app, change, lang, minutes, placeStyle, send, tr } from '../ui/app';
import { PetView, settlePets } from '../ui/pet';
import { bringYours } from './bring';

const FACES_PER_ROW = 12;

let ours: Pet[] = [];
let custom: Pet[] = [];
let shown = '';
let query = '';
let group = 'all';

/** The kinds of pets.json, in fewer and bigger groups. */
const GROUPS: Array<{ id: string; key: Key; kinds: string[] }> = [
  { id: 'animal', key: 'petsAnimals', kinds: ['animal'] },
  { id: 'sea', key: 'petsSea', kinds: ['sea'] },
  { id: 'garden', key: 'petsGarden', kinds: ['plant', 'bug', 'weather'] },
  { id: 'magic', key: 'petsMagic', kinds: ['mythic', 'dino', 'robot'] },
  { id: 'things', key: 'petsThings', kinds: ['object', 'food'] },
];

const view = new PetView();

export async function readPets(): Promise<void> {
  [ours, custom] = await Promise.all([ourPets(), customPets()]);
}

const all = () => [...ours, ...custom];
export const chosen = () => all().find((p) => p.id === app.settings.petId) ?? ours.find((p) => p.id === FIRST_PET) ?? ours[0];

/** `then` runs when clothes that were being put on can be seen. */
export const whenDressed = (then: () => void): void => void (onDressed = then);
let onDressed = () => {};
/** In the form it has reached and with its clothes on. */
export const asGrown = (pet: Pet): Pet =>
  closet.now(inForm(pet, grownOf(app.growth, pet.id).form), outfitOf(app.purse, pet.id), () => onDressed());

/** One drawing of the pet, standing. Ours are all in one small picture, so all of them open at once. */
function face(pet: Pet): HTMLElement {
  const at = ours.indexOf(pet);
  if (at < 0) {
    const { sheet } = pet;
    const where = framePosition(sheet, pet.clips.idle?.row ?? 0, 0);
    return h('div.pet', {
      style: `background-image:url("${sheet.url}");background-size:${sheet.columns * 100}% ${sheet.rows * 100}%;background-position:${where};image-rendering:${sheet.pixelated ? 'pixelated' : 'auto'}`,
    });
  }
  const rows = Math.ceil(ours.length / FACES_PER_ROW);
  const where = framePosition({ url: '', columns: FACES_PER_ROW, rows, pixelated: true }, Math.floor(at / FACES_PER_ROW), at % FACES_PER_ROW);
  return h('div.pet', {
    style: `background-image:url(/art/faces.png);background-size:${FACES_PER_ROW * 100}% ${rows * 100}%;background-position:${where}`,
  });
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

function onShelf(): Pet[] {
  const q = plain(query.trim());
  const kinds = GROUPS.find((g) => g.id === group)?.kinds;
  return all().filter((p) => {
    if (group === 'mine' && p.builtin) return false;
    if (kinds && !kinds.includes(p.kind ?? '')) return false;
    return !q || plain(`${p.name} ${p.species?.[lang()] ?? ''}`).includes(q);
  });
}

function choose(pet: Pet): void {
  view.once('celebrate');
  void change((s) => (s.petId = pet.id));
}

function remove(pet: Pet): void {
  askFirst(
    { title: tr('petRemoveTitle', { name: pet.name }), text: tr('petRemoveHere'), yes: tr('petRemoveYes'), no: tr('keepIt') },
    async () => {
      shown = '';
      if (app.settings.petId === pet.id) await change((s) => (s.petId = FIRST_PET));
      await removeCustomPet(pet.id);
      await send({ type: 'shop', deed: { do: 'forget', pet: pet.id } });
    },
  );
}

/** The food is on the Play page. */
function feed(): void {
  openSection('food');
  location.hash = 'play';
}

function info(pet: Pet): HTMLElement {
  return h(
    'section.pet-info',
    {},
    h('div.pet-name', {}, h('h1', { dir: 'auto' }, pet.name), h('p.muted', {}, pet.species?.[lang()] ?? tr('petMine'))),
    pet.bio && h('p', {}, pet.bio[lang()]),
    pet.builtin && formsOf(pet, grownOf(app.growth, pet.id), daysInARow(app.totals, Date.now()), { tr, minutes }),
    h(
      'div.row.wrap',
      {},
      button('tiny', [icon('heart'), tr('petPat')], () => view.once('pat'), { 'data-k': 'pat' }),
      pet.id === chosen().id && button('tiny', tr('petFeed'), feed, { 'data-k': 'feed' }),
      pet.signature && button('tiny', [icon('star'), tr('petTrick')], () => view.once('signature'), { 'data-k': 'trick' }),
    ),
    pet.id === chosen().id
      ? h('p.with-you', {}, icon('check'), h('b', {}, tr('petWithYou')))
      : button('main', tr('petChoose'), () => choose(pet), { 'data-k': 'choose' }),
    !pet.builtin && button('plain tiny', [icon('trash'), tr('petRemoveYes')], () => remove(pet), { 'data-k': 'remove' }),
  );
}

function shelf(): HTMLElement {
  const search = h('input', {
    type: 'search',
    value: query,
    placeholder: tr('petsSearch', { n: all().length }),
    'data-k': 'pet-search',
    oninput: () => {
      query = search.value;
      fill();
    },
  });
  const faces = h('ul.faces', { 'data-scroll': 'faces' });
  function fill(): void {
    const pets = onShelf();
    faces.replaceChildren(
      ...pets.map((pet) =>
        h(
          'li',
          {},
          h(
            'button.face',
            {
              'aria-pressed': pet.id === shown,
              'data-k': `pet:${pet.id}`,
              onclick: () => {
                shown = pet.id;
                drawPets();
                settlePets();
              },
            },
            face(pet),
            h('span.cut', {}, pet.name),
          ),
        ),
      ),
    );
    if (!pets.length) faces.append(h('li.muted', {}, tr('petsNone')));
  }
  fill();
  const groups = [
    { value: 'all', label: tr('petsAll') },
    ...GROUPS.map((g) => ({ value: g.id, label: tr(g.key) })),
    ...(custom.length ? [{ value: 'mine', label: tr('petsMine') }] : []),
  ];
  const bring = () =>
    bringYours((id) => {
      shown = id;
      group = 'all';
      query = '';
    });
  return h(
    'section.pet-shelf',
    { 'aria-label': tr('navPets') },
    h(
      'div.col',
      {},
      h(
        'div.row',
        {},
        h('label.field.grow', {}, icon('search'), h('span.sr', {}, tr('petsSearchLabel')), search),
        button('', [icon('plus'), tr('petBring')], bring, { 'data-k': 'bring' }),
      ),
      chips(tr('petsGroups'), groups, group, (g) => {
        group = g;
        drawPets();
        settlePets();
      }),
    ),
    faces,
  );
}

export function drawPets(): void {
  const pet = all().find((p) => p.id === shown) ?? chosen();
  shown = pet.id;
  view.live(asGrown(pet));
  show('pets', h('section.place.pet-card', { style: placeStyle() }, view.el), info(pet), shelf());
}
