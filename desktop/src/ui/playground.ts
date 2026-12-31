// The Play page of the desktop app: what it needs from this app. The page itself is play.ts.
import { PetPlayer } from '../../../pets/player.ts';
import { shop } from '../../../pets/purse.ts';
import { pickLine } from '../shared/brain.ts';
import { app, currentPet, draw, drawWith, lang, persist, purse, resolvedTheme, running, tr } from './app-state.ts';
import { syncPet, watchPlayer } from './bubbles.ts';
import { h } from './dom.ts';
import { drawPlay, type PlayHost } from './play.ts';
import { today } from './session.ts';

const petEl = h('div.pet', { role: 'img' });
const player = watchPlayer(new PetPlayer(petEl));

const host: PlayHost = {
  tr,
  lang,
  purse,
  today,
  pet: currentPet,
  petEl,
  once: (clip) => player.play(currentPet(), clip, { back: true }),
  place: () => `background-image:url(art/place-${resolvedTheme()}.png)`,
  busy: () => running() !== null,
  shown: () => app.view === 'play' && !app.compact,
  draw,
  thanks: () => pickLine(lang(), currentPet().voice, 'feed', { task: '' }),
  async shop(deed) {
    const next = shop(purse(), deed, Date.now());
    if (!next) return false;
    app.state.purse = next;
    // Seen at once; if it can't be saved, the strip above says so as with everything else.
    void persist();
    draw();
    syncPet();
    return true;
  },
};

drawWith('play', () => {
  const pet = currentPet();
  petEl.setAttribute('aria-label', pet.name);
  player.live(pet, 'idle');
  drawPlay(host);
});
