// The Play section: what it needs from the extension. The page itself is shared with the desktop app.
import { stopGames } from '../../../desktop/src/ui/games.ts';
import { drawPlay, type PlayHost } from '../../../desktop/src/ui/play.ts';
import { dayKey } from '../shared/stats';
import { app, lang, placeStyle, say, send, tr } from '../ui/app';
import { PetView } from '../ui/pet';
import { asGrown, chosen } from './pets';

const view = new PetView();
const onPlay = () => typeof location === 'undefined' || location.hash === '#play';

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (!onPlay()) stopGames();
  });
}

const host: Omit<PlayHost, 'draw'> = {
  tr,
  lang,
  purse: () => app.purse,
  today: () => dayKey(Date.now()),
  pet: () => asGrown(chosen()),
  petEl: view.el,
  once: (clip) => view.once(clip),
  place: placeStyle,
  busy: () => !!app.session && !app.session.done,
  shown: onPlay,
  thanks: () => say('feed', chosen().voice, { task: '' }),
  // The background does it, and the page is drawn again when it has been saved.
  shop: (deed) => send({ type: 'shop', deed }),
};

export function drawPlayground(draw: () => void): void {
  view.live(host.pet());
  drawPlay({ ...host, draw });
}
