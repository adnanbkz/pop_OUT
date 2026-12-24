// A pet on one of our own pages. It moves only while somebody can see it: not in a hidden tab, not
// in a view that isn't on screen, and not at all for people who asked for less motion.
import { PetPlayer, type Pet } from '../../../pets/player.ts';
import { h } from '../../../desktop/src/ui/dom.ts';

const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const shown: PetView[] = [];

export class PetView {
  readonly el = h('div.pet', { role: 'img' });
  private player = new PetPlayer(this.el);
  private pet: Pet | null = null;
  private base = 'idle';

  constructor() {
    shown.push(this);
  }

  /** What it is doing now. Asking again for the same changes nothing. */
  live(pet: Pet, base = 'idle'): void {
    this.pet = pet;
    this.base = base;
    this.el.setAttribute('aria-label', pet.name);
    if (still.matches) this.player.play(pet, base, { still: true });
    else this.player.live(pet, base);
  }

  /** Something it does once, and then back to what it was doing. */
  once(clip: string): void {
    if (!this.pet) return;
    if (still.matches) this.player.play(this.pet, clip, { still: true });
    else this.player.play(this.pet, clip, { back: true });
  }

  settle(): void {
    this.player.hold(document.hidden || !this.el.isConnected);
  }

  /** Start again after the person's choice about motion changed. */
  restart(): void {
    if (this.pet) this.live(this.pet, this.base);
  }
}

/** Call it after drawing: pets that left the page stop, the ones that came back go on. */
export function settlePets(): void {
  for (const view of shown) view.settle();
}
document.addEventListener('visibilitychange', settlePets);
still.addEventListener('change', () => shown.forEach((view) => view.restart()));
