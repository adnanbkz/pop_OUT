// Keeps the pets that are already dressed, since dressing one takes some milliseconds and pages are drawn
// again and again. Only the last ones: each is a picture of its own.
import { dress, dressKey, isDressed, type Heads, type Outfit } from './dress.ts';
import type { Pet } from './player.ts';

const KEPT = 4;

export class Closet {
  private ready = new Map<string, Pet>();
  /** The last look of each picture: what is seen while the next one is being made. */
  private last = new Map<string, Pet>();
  private coming = new Map<string, Promise<Pet>>();
  private readHeads: () => Promise<Heads>;
  private readPicture: (url: string) => Promise<Blob>;

  constructor(readHeads: () => Promise<Heads>, readPicture: (url: string) => Promise<Blob>) {
    this.readHeads = readHeads;
    this.readPicture = readPicture;
  }

  /** The pet dressed. If it can't be, as it is: a hat is never a reason to be left without a pet. */
  of(pet: Pet, outfit: Outfit | undefined): Promise<Pet> {
    if (!pet.builtin || !isDressed(outfit)) return Promise.resolve(pet);
    const key = dressKey(pet, outfit);
    const ready = this.ready.get(key);
    if (ready) return Promise.resolve(ready);
    const going = this.coming.get(key);
    if (going) return going;
    const work = this.put(pet, outfit)
      .catch(() => pet)
      .then((dressed) => {
        this.coming.delete(key);
        this.ready.set(key, dressed);
        this.last = new Map([[pet.sheet.url, dressed]]);
        if (this.ready.size > KEPT) this.ready.delete(this.ready.keys().next().value as string);
        return dressed;
      });
    this.coming.set(key, work);
    return work;
  }

  /** The same for a page that is being drawn now: what there is, and `then` when the clothes are on. */
  now(pet: Pet, outfit: Outfit | undefined, then: () => void): Pet {
    if (!pet.builtin || !isDressed(outfit)) return pet;
    const ready = this.ready.get(dressKey(pet, outfit));
    if (ready) return ready;
    if (!this.coming.has(dressKey(pet, outfit))) void this.of(pet, outfit).then(then);
    return this.last.get(pet.sheet.url) ?? pet;
  }

  private async put(pet: Pet, outfit: Outfit): Promise<Pet> {
    const [heads, blob] = await Promise.all([this.readHeads(), this.readPicture(pet.sheet.url)]);
    const picture = await createImageBitmap(blob);
    try {
      return await dress(pet, outfit, heads, picture);
    } finally {
      picture.close();
    }
  }
}
