// Shows the pets of pets/atlas, for every app made with HTML.
//
// A pet is one picture: a grid of 48 px drawings with one row per clip ("eat", "sleep"...), and
// pets.json says how long each drawing stays. The player changes the drawing with one timer and
// only while something is moving: a pet that rests costs nothing. Candy is a photograph: her picture
// has bigger cells, is a WebP and is not pixel art (`photo`). The rest is the same for her.

export interface Clip {
  /** Row of the picture. */
  row: number;
  /** How long each drawing stays, in ms. */
  ms: number[];
  loop: boolean;
}

export interface Sheet {
  url: string;
  columns: number;
  rows: number;
  /** Pixel art keeps its hard edges when it grows; imported cartoons do not want that. */
  pixelated: boolean;
}

type Texts = Record<'en' | 'es' | 'fr' | 'zh' | 'ar', string>;

export interface Pet {
  id: string;
  name: string;
  builtin: boolean;
  sheet: Sheet;
  clips: Record<string, Clip>;
  /** The clip only this pet has. */
  signature?: string;
  kind?: string;
  voice?: string;
  color?: string;
  /** Made of photographs (see pets/photos). */
  photo?: boolean;
  species?: Texts;
  bio?: Texts;
}

/** pets.json, written by `petgen build`. */
export interface PetBook {
  format: 2;
  cell: number;
  columns: number;
  faces: number;
  clips: Record<string, Clip>;
  pets: Array<Required<Omit<Pet, 'builtin' | 'sheet' | 'photo'>> & Pick<Pet, 'photo'>>;
}

/** The pets of pets.json, ready to play. `base` is the folder with the pictures. */
export function petsFromBook(book: PetBook, base: string): Pet[] {
  return book.pets.map((p) => {
    const clips = { ...book.clips, ...p.clips };
    const rows = Math.max(...Object.values(clips).map((c) => c.row)) + 1;
    return {
      ...p,
      clips,
      builtin: true,
      sheet: { url: `${base}/${p.id}.${p.photo ? 'webp' : 'png'}`, columns: book.columns, rows, pixelated: !p.photo },
    };
  });
}

/** What an imported pet does when it has no drawings for a clip: it only knows five moods. */
const STAND_IN: Record<string, string> = {
  wave: 'happy',
  pat: 'happy',
  eat: 'happy',
  cheer: 'happy',
  curious: 'happy',
  stretch: 'happy',
  land: 'happy',
  bye: 'happy',
  tap: 'alert',
  point: 'alert',
  peek: 'alert',
  look: 'alert',
  walk: 'happy',
  run: 'happy',
  upset: 'annoyed',
  drag: 'alert',
  celebrate: 'celebrate',
};

export function clipOf(pet: Pet, name: string): Clip {
  const own = name === 'signature' ? pet.signature ?? 'celebrate' : name;
  return pet.clips[own] ?? pet.clips[STAND_IN[own] ?? 'idle'] ?? pet.clips.idle;
}

/** Where a drawing is inside the picture, in the words CSS uses. */
export function framePosition(sheet: Sheet, row: number, column: number): string {
  const part = (i: number, of: number) => (of > 1 ? (i / (of - 1)) * 100 : 0);
  return `${part(column, sheet.columns)}% ${part(row, sheet.rows)}%`;
}

export interface PlayOptions {
  /** Times to play it. Default: once, or for ever when the clip loops. */
  times?: number;
  /** When it ends, go on living as before (see `live`). Otherwise it stays on its last drawing. */
  back?: boolean;
  /** Do not move at all: show the drawing that says the most and stay there. */
  still?: boolean;
}

/** `lively` for a window somebody is looking at, `calm` for the desktop: it hardly ever moves. */
export type Pace = 'lively' | 'calm';

/** What a pet does now and then while it rests in a clip. Repeated ones are more likely. */
const HABITS: Record<string, string[]> = {
  idle: ['blink', 'blink', 'blink', 'look', 'look', 'curious', 'stretch', 'signature'],
  work: ['work', 'work', 'work', 'blink', 'look'],
  sit: ['sit', 'sit', 'look'],
};
/** How long it rests in between, in ms (from, to). */
const REST: Record<Pace, [number, number]> = { lively: [300, 2500], calm: [9000, 24000] };

/**
 * One pet on screen. `live` leaves it to itself; `play` makes it do something. Asking again for
 * what it is already doing changes nothing, so both can be called on every redraw. `hold(true)`
 * freezes it (window in the background, less motion).
 */
export class PetPlayer {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pet: Pet | null = null;
  private clip = '';
  private column = 0;
  private left = 0;
  private still = false;
  private life: { base: string; pace: Pace } | null = null;
  private held = false;
  private el: HTMLElement;
  private rand: () => number;

  constructor(el: HTMLElement, rand: () => number = Math.random) {
    this.el = el;
    this.rand = rand;
  }

  /** Is it on the page at all? A view that is not on screen keeps its pet, but not in the page. */
  get onPage(): boolean {
    return this.el.isConnected;
  }

  /** The clip on screen. */
  get playing(): string {
    return this.clip;
  }

  /** Rest in `base` and do something small now and then. */
  live(pet: Pet, base = 'idle', pace: Pace = 'lively'): void {
    if (this.isShowing(pet) && this.life?.base === base && this.life.pace === pace) return;
    this.life = { base, pace };
    this.start(pet, base, pace === 'calm' ? 1 : 2);
  }

  /** What it rests in from now on, without cutting off what it is doing (see `back`). */
  backTo(base: string): void {
    if (this.life) this.life = { ...this.life, base };
  }

  play(pet: Pet, name: string, opts: PlayOptions = {}): void {
    if (!opts.back) {
      const again = this.isShowing(pet) && !this.life && this.clip === name && this.still === Boolean(opts.still);
      if (again && !opts.times) return;
      this.life = null;
    }
    const loops = clipOf(pet, name).loop && !opts.back;
    this.start(pet, name, opts.times ?? (loops ? Infinity : 1), opts.still);
  }

  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    if (this.pet) this.draw();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pet = null;
    this.life = null;
    this.clip = '';
  }

  private isShowing(pet: Pet): boolean {
    return this.pet?.id === pet.id && this.pet.sheet.url === pet.sheet.url;
  }

  private start(pet: Pet, name: string, times: number, still = false): void {
    if (!this.isShowing(pet)) {
      const { sheet } = pet;
      this.el.style.backgroundImage = `url("${sheet.url}")`;
      this.el.style.backgroundSize = `${sheet.columns * 100}% ${sheet.rows * 100}%`;
      this.el.style.imageRendering = sheet.pixelated ? 'pixelated' : 'auto';
    }
    this.pet = pet;
    this.clip = name;
    this.left = times;
    this.still = still;
    this.column = still ? tellingFrame(name, clipOf(pet, name)) : 0;
    this.draw();
  }

  /** Shows the drawing of now and waits for the next one, if there is one. */
  private draw(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pet) return;
    const clip = clipOf(this.pet, this.clip);
    this.el.style.backgroundPosition = framePosition(this.pet.sheet, clip.row, this.column);
    if (this.held || this.still) return;
    if (this.left > 0) this.timer = setTimeout(() => this.next(clip), clip.ms[this.column]);
    else if (this.life) this.timer = setTimeout(() => this.habit(), this.pause());
  }

  private next(clip: Clip): void {
    if (this.column + 1 < clip.ms.length) {
      this.column++;
    } else {
      this.left--;
      if (this.left > 0) {
        this.column = 0;
      } else if (this.life) {
        // Back to the resting drawing until the next habit.
        this.clip = this.life.base;
        this.column = 0;
      }
    }
    this.draw();
  }

  private habit(): void {
    if (!this.pet || !this.life) return;
    const { base } = this.life;
    const habits = HABITS[base] ?? [base];
    const name = habits[Math.min(habits.length - 1, Math.floor(this.rand() * habits.length))];
    this.start(this.pet, name, name === base ? 3 : 1);
  }

  private pause(): number {
    const [from, to] = REST[this.life?.pace ?? 'lively'];
    return from + this.rand() * (to - from);
  }
}

/** The drawing that says what a clip is about when nothing may move. */
function tellingFrame(name: string, clip: Clip): number {
  return name === 'idle' || name === 'sit' || name === 'sleep' ? 0 : Math.floor(clip.ms.length / 2);
}
