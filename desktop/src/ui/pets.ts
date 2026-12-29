// The pets: the one you are looking at, in its place, and the shelf with all of them.
import { daysInARow } from '../../../crates/popout-wasm/core.ts';
import { grownOf } from '../../../pets/growth.ts';
import { framePosition, PetPlayer, type Pet } from '../../../pets/player.ts';
import { shop } from '../../../pets/purse.ts';
import type { Key } from '../shared/i18n.ts';
import {
  FIRST_PET,
  buildPrompt,
  importedPetId,
  importErrorText,
  manifestFor,
  normalizeSheet,
  unusedName,
  validateManifest,
} from '../shared/pets.ts';
import type { StoredPet } from '../shared/types.ts';
import { allPets, app, asGrown, chosenPet, draw, drawWith, lang, minutes, persist, persistForgetting, purse, resolvedTheme, tr } from './app-state.ts';
import { syncPet, watchPlayer } from './bubbles.ts';
import { askFirst, button, chips, h, icon, openDialog, show, swap } from './dom.ts';
import { formsOf } from './forms.ts';
import { petReacts } from './home.ts';
import { openSection } from './play.ts';
import { petLeaves } from './session.ts';

const FACES_PER_ROW = 12;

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

const petEl = h('div.pet', { role: 'img' });
const player = watchPlayer(new PetPlayer(petEl));

/** One drawing of the pet, standing. Ours are all in one small picture, so all of them open at once. */
function face(pet: Pet): HTMLElement {
  const at = app.pets.indexOf(pet);
  if (at < 0) {
    const { sheet } = pet;
    const row = pet.clips.idle?.row ?? 0;
    return h('div.pet', {
      style: `background-image:url("${sheet.url}");background-size:${sheet.columns * 100}% ${sheet.rows * 100}%;background-position:${framePosition(sheet, row, 0)};image-rendering:auto`,
    });
  }
  const rows = Math.ceil(app.pets.length / FACES_PER_ROW);
  const where = framePosition(
    { url: '', columns: FACES_PER_ROW, rows, pixelated: true },
    Math.floor(at / FACES_PER_ROW),
    at % FACES_PER_ROW,
  );
  return h('div.pet', {
    style: `background-image:url(art/faces.png);background-size:${FACES_PER_ROW * 100}% ${rows * 100}%;background-position:${where}`,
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
  return allPets().filter((p) => {
    if (group === 'mine' && p.builtin) return false;
    if (kinds && !kinds.includes(p.kind ?? '')) return false;
    return !q || plain(`${p.name} ${p.species?.[lang()] ?? ''}`).includes(q);
  });
}

async function choose(pet: Pet): Promise<void> {
  petLeaves();
  app.state.settings.petId = pet.id;
  player.play(asGrown(pet), 'celebrate', { back: true });
  await persist();
  syncPet(true);
  draw();
}

function remove(pet: Pet): void {
  askFirst(
    { title: tr('petRemoveTitle', { name: pet.name }), text: tr('petRemoveText'), yes: tr('petRemoveYes'), no: tr('keepIt') },
    async () => {
      const { state } = app;
      state.customPets = state.customPets.filter((p) => p.manifest.id !== pet.id);
      state.purse = shop(purse(), { do: 'forget', pet: pet.id }, Date.now()) ?? state.purse;
      if (state.settings.petId === pet.id) {
        petLeaves();
        state.settings.petId = FIRST_PET;
      }
      shown = '';
      // There is no "Mine" to press any more, and nothing in it.
      if (group === 'mine' && !state.customPets.length) group = 'all';
      // Its pictures must not stay behind in the backup copy.
      await persistForgetting();
      syncPet(true);
      draw();
    },
  );
}

/** The food is on the Play page. */
function feed(): void {
  openSection('food');
  app.view = 'play';
  draw();
}

function info(pet: Pet): HTMLElement {
  const mine = pet.id === chosenPet().id;
  const act = (clip: string) => () => player.play(asGrown(pet), clip, { back: true });
  return h(
    'section.pet-info',
    {},
    h('div.pet-name', {}, h('h1', { dir: 'auto' }, pet.name), h('p.muted', {}, pet.species?.[lang()] ?? tr('petMine'))),
    pet.bio && h('p', {}, pet.bio[lang()]),
    pet.builtin && formsOf(pet, grownOf(app.state.growth ?? {}, pet.id), daysInARow(app.state.history, Date.now()), { tr, minutes }),
    h(
      'div.row.wrap',
      {},
      button('tiny', [icon('heart'), tr('petPat')], () => (mine ? petReacts() : undefined, act('pat')()), { 'data-k': 'pat' }),
      mine && button('tiny', tr('petFeed'), feed, { 'data-k': 'feed' }),
      pet.signature && button('tiny', [icon('star'), tr('petTrick')], act('signature'), { 'data-k': 'trick' }),
    ),
    mine
      ? h('p.with-you', {}, icon('check'), h('b', {}, tr('petWithYou')))
      : button('main', tr('petChoose'), () => void choose(pet), { 'data-k': 'choose' }),
    !pet.builtin && button('plain tiny', [icon('trash'), tr('petRemoveYes')], () => remove(pet), { 'data-k': 'remove' }),
  );
}

function shelf(): HTMLElement {
  const search = h('input', {
    type: 'search',
    value: query,
    placeholder: tr('petsSearch', { n: allPets().length }),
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
              },
            },
            face(pet),
            h('span.cut', { dir: 'auto' }, pet.name),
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
    ...(app.state.customPets.length ? [{ value: 'mine', label: tr('petsMine') }] : []),
  ];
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
        button('', [icon('plus'), tr('petBring')], bringYours, { 'data-k': 'bring' }),
      ),
      chips(tr('petsGroups'), groups, group, (g) => {
        group = g;
        drawPets();
      }),
    ),
    faces,
  );
}

export function drawPets(): void {
  const pet = allPets().find((p) => p.id === shown) ?? chosenPet();
  shown = pet.id;
  petEl.setAttribute('aria-label', pet.name);
  player.live(asGrown(pet), 'idle');
  show(
    'pets',
    h('section.place.pet-card', { style: `background-image:url(art/place-${resolvedTheme()}.png)` }, petEl),
    info(pet),
    shelf(),
  );
}

drawWith('pets', drawPets);

// ---------- Bring your own ----------

function filePicker(label: string, accept: string): { el: HTMLElement; file: () => File | undefined } {
  const name = h('span.cut', {}, label);
  const input = h('input.sr', {
    type: 'file',
    accept,
    onchange: () => {
      name.textContent = input.files?.[0]?.name ?? label;
    },
  });
  return { el: h('label.btn', {}, input, icon('plus'), name), file: () => input.files?.[0] };
}

/** Takes it in and chooses it, or leaves everything as it was: half taken in, the next try would bring it twice. */
export async function adopt(pet: StoredPet): Promise<boolean> {
  const { state } = app;
  const before = { pets: state.customPets, petId: state.settings.petId };
  state.customPets = [...state.customPets.filter((p) => p.manifest.id !== pet.manifest.id), pet];
  petLeaves();
  state.settings.petId = pet.manifest.id;
  if (await persist()) return true;
  state.customPets = before.pets;
  state.settings.petId = before.petId;
  return false;
}

function bringYours(): void {
  const name = h('input', { maxLength: 40, placeholder: tr('bringName') });
  const looks = h('input', { maxLength: 300, placeholder: tr('bringLooks') });
  const copied = h('span.small', { role: 'status' });
  const picture = filePicker(tr('bringPicture'), 'image/png,image/webp');
  const json = filePicker(tr('bringJson'), 'application/json,.json');
  const result = h('p', { role: 'status' });

  const copy = async () => {
    const text = buildPrompt(name.value.trim() || tr('customPetName'), looks.value);
    const ok = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    copied.textContent = tr(ok ? 'bringCopied' : 'bringNotCopied');
  };
  let coming = false;
  const bring = async () => {
    // One at a time: the name and the place of the next one depend on this one being saved.
    if (coming) return;
    coming = true;
    try {
      const sheet = picture.file();
      if (!sheet) {
        result.textContent = tr('importMissingImage');
        return;
      }
      const fromFile = sheet.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
      const fallback = unusedName(fromFile || tr('customPetName'), app.state.customPets.map((p) => p.manifest));
      const file = json.file();
      const manifest = validateManifest(
        file ? JSON.parse(await file.text()) : manifestFor(name.value.trim() || fallback),
      );
      const sheetUrl = await normalizeSheet(sheet, manifest);
      // After the wait: another import may have saved its pet meanwhile.
      manifest.id = importedPetId(manifest, app.state.customPets);
      if (!(await adopt({ manifest, sheetUrl, builtin: false }))) {
        result.textContent = tr('bringNotSaved');
        return;
      }
      shown = manifest.id;
      syncPet(true);
      box.close();
      draw();
    } catch (err) {
      result.textContent = importErrorText(lang(), err);
    } finally {
      coming = false;
    }
  };

  const steps = h('div.col');
  swap(
    steps,
    h('p', {}, tr('bringIntro')),
    h('h3', {}, tr('bringStep1')),
    h('label.field', {}, h('span.sr', {}, tr('bringName')), name),
    h('label.field', {}, h('span.sr', {}, tr('bringLooks')), looks),
    h('div.row.wrap', {}, button('', tr('bringCopy'), () => void copy()), copied),
    h('h3', {}, tr('bringStep2')),
    h('p.small.muted', {}, tr('importHelp')),
    h('div.row.wrap', {}, picture.el, json.el),
    result,
    button('main', tr('bringIt'), () => void bring()),
  );
  const box = openDialog(tr('petBring'), tr('close'), steps);
}
