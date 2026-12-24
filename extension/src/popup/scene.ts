// The pet at home, with its bubble and what hangs on the wall.
import { h } from '../../../desktop/src/ui/dom.ts';
import type { Pool } from '../shared/brain';
import { app, lang, placeStyle, say } from '../ui/app';
import { PetView } from '../ui/pet';
import { popup } from './state';

const view = new PetView();
view.el.title = 'pop_OUT';
view.el.onclick = pat;

/** The words in the bubble and what they were chosen for, so they don't change on every redraw. */
let speech = { why: '', text: '' };

/** One caress: hearts and a word. */
function pat(): void {
  view.once('pat');
  const text = say('pat', popup.pet.voice, { task: app.session?.task ?? '' });
  const words = document.getElementById('say');
  if (!text || !words) return;
  speech.text = text;
  words.textContent = text;
}

export const cheer = () => view.once('cheer');

/** One line of the pet, in its own voice. */
export const line = (pool: Pool, vars: object = {}) => say(pool, popup.pet.voice, vars);

export function scene(
  why: string,
  words: () => string,
  { live = 'idle', once }: { live?: string; once?: string },
  ...onTheWall: HTMLElement[]
): HTMLElement {
  const key = `${why}|${lang()}|${popup.pet.id}`;
  const isNew = speech.why !== key;
  if (isNew) speech = { why: key, text: words() };
  view.live(popup.pet, live);
  if (once && isNew) view.once(once);
  return h(
    'section.place.home-place',
    { style: placeStyle() },
    onTheWall,
    h('div.home-pet', {}, h('p.bubble', { role: 'status', hidden: !speech.text }, h('span', { id: 'say' }, speech.text), h('i')), view.el),
  );
}
