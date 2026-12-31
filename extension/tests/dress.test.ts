// Clothes, hats, collars and the Closet cache (pets/dress.ts, pets/wardrobe.ts, pets/closet.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Closet } from '../../pets/closet.ts';
import { dress, headsOf, worn, type Heads } from '../../pets/dress.ts';
import { petsFromBook, type Pet, type PetBook } from '../../pets/player.ts';
import { around, INKS, WEARS, wearOf } from '../../pets/wardrobe.ts';

const CELL = 48;
const MISSING = 63;

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../pets/${path}`, import.meta.url), 'utf8'));
const book = read('atlas/pets.json') as PetBook;
const heads = read('wardrobe/heads.json') as Heads;
const allPets = petsFromBook(book, '.');
const petById = (id: string): Pet => {
  const pet = allPets.find((p) => p.id === id);
  assert.ok(pet, `pet ${id} missing`);
  return pet;
};

interface Painted {
  x: number;
  y: number;
  color: string;
}

interface FakeBitmap {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  closed: boolean;
  close(): void;
}

function hexToRgba(hex: string): [number, number, number, number] {
  if (hex.startsWith('#') && hex.length === 7) {
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
      255,
    ];
  }
  return [255, 255, 255, 255];
}

/** Minimal OffscreenCanvas + createImageBitmap so dress() and Closet can run in Node tests. */
async function withCanvas<T>(run: (painted: Painted[]) => Promise<T>): Promise<T> {
  const painted: Painted[] = [];

  class FakeOffscreenCanvas {
    width: number;
    height: number;
    buf: Uint8ClampedArray;

    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
      this.buf = new Uint8ClampedArray(width * height * 4);
    }

    getContext() {
      const { width, height, buf } = this;
      return {
        fillStyle: '',
        drawImage(img: FakeBitmap) {
          buf.set(img.data.subarray(0, buf.length));
        },
        getImageData() {
          return { data: new Uint8ClampedArray(buf) };
        },
        fillRect(x: number, y: number, w: number, h: number) {
          const [r, g, b, a] = hexToRgba(this.fillStyle);
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
              const px = x + dx;
              const py = y + dy;
              painted.push({ x: px, y: py, color: this.fillStyle });
              if (px >= 0 && px < width && py >= 0 && py < height) {
                const i = (py * width + px) * 4;
                buf[i] = r;
                buf[i + 1] = g;
                buf[i + 2] = b;
                buf[i + 3] = a;
              }
            }
          }
        },
      };
    }

    convertToBlob(opts?: { type?: string }) {
      return Promise.resolve(new Blob([this.buf.buffer], { type: opts?.type ?? 'image/png' }));
    }
  }

  const fakeCreateImageBitmap = async (blob: Blob): Promise<FakeBitmap> => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const width = CELL;
    const height = Math.max(CELL, Math.floor(bytes.length / (CELL * 4)));
    const data = new Uint8ClampedArray(width * height * 4);
    data.set(bytes.subarray(0, data.length));
    return {
      width,
      height,
      data,
      closed: false,
      close() {
        this.closed = true;
      },
    };
  };

  const g = globalThis as Record<string, unknown>;
  const hadCanvas = 'OffscreenCanvas' in g;
  const hadBitmap = 'createImageBitmap' in g;
  const prevCanvas = g.OffscreenCanvas;
  const prevBitmap = g.createImageBitmap;
  g.OffscreenCanvas = FakeOffscreenCanvas;
  g.createImageBitmap = fakeCreateImageBitmap;
  try {
    return await run(painted);
  } finally {
    if (hadCanvas) g.OffscreenCanvas = prevCanvas;
    else delete g.OffscreenCanvas;
    if (hadBitmap) g.createImageBitmap = prevBitmap;
    else delete g.createImageBitmap;
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>((r) => setImmediate(r));

const samplePet: Pet = {
  id: 'pip',
  name: 'Pip',
  builtin: true,
  sheet: { url: '/art/pip.png', columns: 1, rows: 1, pixelated: true },
  clips: { idle: { row: 0, ms: [170], loop: true } },
};
const sampleHeads: Heads = { pip: [13, 13.5, 5.5, 'OTOS'] };
const solidCell = () => {
  const buf = new Uint8Array(CELL * CELL * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 1;
    buf[i + 1] = 1;
    buf[i + 2] = 1;
    buf[i + 3] = 255;
  }
  return new Blob([buf], { type: 'image/png' });
};

// ---------- Hats never cover visible eyes ----------

test('hats stay above visible eyes on every pet and every frame of heads.json', () => {
  const hats = WEARS.filter((w) => w.slot === 'head');
  assert.ok(hats.length > 0);
  let checked = 0;

  for (const pet of allPets) {
    const own = heads[pet.id];
    assert.ok(own, `${pet.id} missing in heads.json`);
    const rows = headsOf(pet, own[3]);
    for (let row = 0; row < rows.length; row++) {
      const frames = rows[row];
      if (!frames) continue;
      for (let col = 0; col < frames.length; col++) {
        const head = frames[col];
        if (head.x < 0 || head.y < 0 || head.x >= CELL || head.y >= MISSING) continue;
        if (head.eyes.y < 0 || head.eyes.y >= CELL) continue;
        checked++;
        for (const hat of hats) {
          const pixels = worn({ head: hat.id }, own, head);
          for (const [, y] of pixels) {
            assert.ok(
              y < head.eyes.y - 3,
              `${pet.id} row ${row} col ${col} with ${hat.id}: hat pixel y=${y} reaches eyes.y=${head.eyes.y}`,
            );
          }
        }
      }
    }
  }
  assert.ok(checked > 10_000, `expected all frames across pets, checked ${checked}`);
});

test('tall pets let hat tips clip at y < 0 instead of pushing hats onto the face', () => {
  const gambette = petById('gambette');
  const own = heads.gambette;
  const idle0 = headsOf(gambette, own[3])[gambette.clips.idle.row][0];
  const wizard = worn({ head: 'wizard' }, own, idle0);
  const ys = wizard.map(([, y]) => y);
  assert.ok(Math.min(...ys) < 0, 'tall hat tip should clip above y = 0');
  assert.ok(Math.max(...ys) < idle0.eyes.y - 3, 'brim must stay above the eyes');
  assert.ok(ys.some((y) => y >= 0 && y < CELL), 'visible part of the hat still shows');

  for (const id of ['saludo', 'kero'] as const) {
    const pet = petById(id);
    const petOwn = heads[id];
    const head = headsOf(pet, petOwn[3])[pet.clips.idle.row][0];
    for (const hat of WEARS.filter((w) => w.slot === 'head')) {
      const pixels = worn({ head: hat.id }, petOwn, head);
      assert.ok(
        pixels.every(([, y]) => y < head.eyes.y - 3),
        `${id} with ${hat.id} should stay above top-mounted eyes`,
      );
    }
  }
});

// ---------- Symmetrical collar for bell ----------

test('bell collar stretches symmetrically and keeps the bell centred on every pet', () => {
  const bell = wearOf('bell')!;
  assert.ok(Array.isArray(bell.repeats), 'bell repeats both sides of the pendant');
  const stretched22 = around(bell.art, bell.repeats, 22);
  const stretched31 = around(bell.art, bell.repeats, 31);
  assert.equal(stretched22[0].length, 22);
  assert.equal(stretched31[0].length, 31);
  assert.ok(stretched31[1].startsWith('#bbbbbbbb') && stretched31[1].endsWith('bbbbbbbb#'));

  for (const pet of allPets) {
    const own = heads[pet.id];
    const idle0 = headsOf(pet, own[3])[pet.clips.idle.row][0];
    const yellow = worn({ neck: 'bell' }, own, idle0)
      .filter(([, , color]) => color === INKS.y)
      .map(([x]) => x);
    assert.ok(yellow.length > 0, `${pet.id}: bell should draw yellow pixels`);
    const centre = (Math.min(...yellow) + Math.max(...yellow)) / 2;
    assert.equal(centre, idle0.x - 0.5, `${pet.id}: bell drifted off centre (${centre} vs ${idle0.x - 0.5})`);
  }
});

// ---------- Hidden, upside-down, off-frame and mirrored frames ----------

test('hidden and flipped signature frames in heads.json draw no clothes, and quillo/bolido stay aligned', () => {
  const hiddenByPet: Record<string, number[]> = {
    asomo: [2, 3, 4],
    tomo: [2, 3, 4, 5],
    skerry: [4, 5],
    tortita: [3, 4, 5],
    bolido: [3, 4, 5],
    botijo: [1, 2, 3, 4, 5, 6, 7],
    alubia: [5, 6, 7],
    saludo: [5, 6, 7, 8],
  };

  for (const [id, hidden] of Object.entries(hiddenByPet)) {
    const pet = petById(id);
    const own = heads[id];
    const sig = headsOf(pet, own[3])[pet.clips[pet.signature!].row];
    assert.ok(sig.length > 0);
    for (let i = 0; i < sig.length; i++) {
      const pixels = worn({ head: 'cap', face: 'round', neck: 'bell' }, own, sig[i]);
      if (hidden.includes(i)) {
        assert.equal(sig[i].x, MISSING, `${id} frame ${i} should encode missing head`);
        assert.equal(sig[i].y, MISSING, `${id} frame ${i} should encode missing head`);
        assert.deepEqual(pixels, [], `${id} frame ${i} must draw no clothes`);
      } else {
        assert.ok(pixels.length > 0, `${id} frame ${i} should still dress`);
      }
    }
  }

  // Quillo mirrors in squeak f5 (front, keeps glasses) and f6 (back, hat only).
  const quillo = petById('quillo');
  const qSig = headsOf(quillo, heads.quillo[3])[quillo.clips[quillo.signature!].row];
  assert.ok(qSig[4].x > 24, 'unmirrored quillo head sits right');
  assert.ok(qSig[5].x < 24 && qSig[5].eyes.x < 24, 'mirrored f5 keeps mirrored head and eyes');
  assert.ok(worn({ face: 'round' }, heads.quillo, qSig[5]).length > 0, 'mirrored f5 wears glasses');
  assert.ok(qSig[6].x < 24 && qSig[6].eyes.x === MISSING, 'mirrored f6 hides eyes from behind');
  assert.deepEqual(worn({ face: 'round' }, heads.quillo, qSig[6]), [], 'f6 wears no glasses');
  assert.ok(worn({ head: 'cap' }, heads.quillo, qSig[6]).length > 0, 'f6 keeps its hat');

  // Bolido re-entry frame f6 shifts head left and keeps its eyes.
  const bolido = petById('bolido');
  const bRows = headsOf(bolido, heads.bolido[3]);
  const bIdle = bRows[bolido.clips.idle.row][0];
  const bReentry = bRows[bolido.clips[bolido.signature!].row][6];
  assert.ok(bReentry.x < bIdle.x - 5, 'bolido f6 head shifts left on re-entry');
  assert.ok(worn({ face: 'round' }, heads.bolido, bReentry).length > 0, 'bolido f6 keeps glasses');
});

test('dress skips hidden frames and head.y >= CELL outside peek, while still dressing peek', async () => {
  await withCanvas(async (painted) => {
    const mini: Pet = {
      id: 'mini',
      name: 'Mini',
      builtin: true,
      sheet: { url: '/art/mini.png', columns: 2, rows: 3, pixelated: true },
      clips: {
        idle: { row: 0, ms: [170, 170], loop: true },
        peek: { row: 1, ms: [150, 150], loop: false },
        dive: { row: 2, ms: [150, 150], loop: false },
      },
    };
    const miniHeads: Heads = {
      // row 0: normal, hidden; row 1 (peek): peeking below frame (y=53), hidden; row 2 (dive): below frame (y=53), tall head
      mini: [14, 11, 6, 'ONOM____OrOq____OrOqSAS7'],
    };
    const width = CELL * 2;
    const height = CELL * 3;
    const data = new Uint8ClampedArray(width * height * 4);
    // Give every cell non-transparent pixels down to y=42 (sand/book/splash on the ground).
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        const i = ((row * CELL + 42) * width + col * CELL + 24) * 4;
        data[i + 3] = 255;
      }
    }
    const bitmap: FakeBitmap = { width, height, data, closed: false, close() { this.closed = true; } };

    const dressed = await dress(mini, { head: 'cap', face: 'round', neck: 'bell' }, miniHeads, bitmap as unknown as ImageBitmap);
    assert.ok(dressed.sheet.url.startsWith('data:image/png;base64,'));

    const inCell = (col: number, row: number) =>
      painted.filter(({ x, y }) => x >= col * CELL && x < (col + 1) * CELL && y >= row * CELL && y < (row + 1) * CELL);

    assert.ok(inCell(0, 0).length > 0, 'normal idle frame is dressed');
    assert.equal(inCell(1, 0).length, 0, 'hidden idle frame gets no clothes');
    const peekPixels = inCell(0, 1);
    assert.ok(peekPixels.length > 0, 'peek frame with head.y >= 48 still draws visible hat');
    assert.ok(peekPixels.every(({ y }) => y - CELL <= 42), 'peek clothes clip at floor');
    assert.equal(inCell(1, 1).length, 0, 'hidden peek frame gets no clothes');
    assert.equal(inCell(0, 2).length, 0, 'head.y >= 48 outside peek gets no floating clothes');
  });
});

// ---------- Closet: no cached errors, shared callbacks, no old-garment flicker, cached heads ----------

test('Closet does not cache failed put() calls and retries on the next request', async () => {
  await withCanvas(async () => {
    let attempts = 0;
    const closet = new Closet(
      async () => sampleHeads,
      async () => {
        attempts++;
        if (attempts === 1) throw new Error('transient read error');
        return solidCell();
      },
    );

    const first = await closet.of(samplePet, { head: 'cap' });
    assert.equal(first.sheet.url, samplePet.sheet.url, 'falls back to undressed pet on failure');

    const second = await closet.of(samplePet, { head: 'cap' });
    assert.equal(attempts, 2, 'retries after transient failure');
    assert.ok(second.sheet.url.startsWith('data:image/png;base64,'), 'returns dressed pet on retry');
  });
});

test('Closet.now runs its callback when Closet.of started first, deduplicates listeners, and stays silent on failure', async () => {
  await withCanvas(async () => {
    const gate = deferred<Blob>();
    let failNext = false;
    const closet = new Closet(
      async () => sampleHeads,
      () => (failNext ? Promise.reject(new Error('boom')) : gate.promise),
    );

    // of() starts the work before now() is called (the shared-closet case in the extension).
    const inflight = closet.of(samplePet, { head: 'cap' });
    let callsA = 0;
    let callsB = 0;
    const listenerA = () => callsA++;
    const listenerB = () => callsB++;

    assert.equal(closet.now(samplePet, { head: 'cap' }, listenerA).sheet.url, samplePet.sheet.url);
    assert.equal(closet.now(samplePet, { head: 'cap' }, listenerA).sheet.url, samplePet.sheet.url);
    assert.equal(closet.now(samplePet, { head: 'cap' }, listenerB).sheet.url, samplePet.sheet.url);

    gate.resolve(solidCell());
    const dressed = await inflight;
    await flush();

    assert.equal(callsA, 1, 'identical listener deduplicated and invoked once');
    assert.equal(callsB, 1, 'second listener invoked once');
    assert.equal(closet.now(samplePet, { head: 'cap' }, listenerA), dressed, 'cached synchronously afterwards');
    assert.equal(callsA, 1, 'cache hit does not re-invoke listener');

    // A failing put() must not invoke the listener (avoiding redraw loops) and must allow retry.
    failNext = true;
    let failedCalls = 0;
    closet.now(samplePet, { head: 'top' }, () => failedCalls++);
    await closet.of(samplePet, { head: 'top' });
    await flush();
    assert.equal(failedCalls, 0, 'failed dressing does not trigger redraw loop');

    failNext = false;
    const retryDone = deferred<void>();
    closet.now(samplePet, { head: 'top' }, () => retryDone.resolve());
    await retryDone.promise;
    assert.ok(closet.now(samplePet, { head: 'top' }, () => {}).sheet.url.startsWith('data:image/png;base64,'));
  });
});

test('Closet clears last when undressing so removed clothes never flash under a new outfit', async () => {
  await withCanvas(async () => {
    const switchGate = deferred<Blob>();
    const glassesGate = deferred<Blob>();
    let nextGate: Promise<Blob> | null = null;
    const closet = new Closet(
      async () => sampleHeads,
      () => nextGate ?? Promise.resolve(solidCell()),
    );

    const capped = await closet.of(samplePet, { head: 'cap' });
    assert.notEqual(capped.sheet.url, samplePet.sheet.url);

    // Switching straight from cap to top keeps the cap visible while top renders.
    nextGate = switchGate.promise;
    assert.equal(closet.now(samplePet, { head: 'top' }, () => {}), capped, 'direct switch keeps previous outfit');
    switchGate.resolve(solidCell());
    await closet.of(samplePet, { head: 'top' });

    // Undress via now(): clears last so the next outfit does not flash the removed hat.
    assert.equal(closet.now(samplePet, {}, () => {}).sheet.url, samplePet.sheet.url);
    nextGate = glassesGate.promise;
    const interim = closet.now(samplePet, { face: 'round' }, () => {});
    assert.equal(interim.sheet.url, samplePet.sheet.url, 'no flicker of removed hat while glasses render');

    glassesGate.resolve(solidCell());
    const glassesPet = await closet.of(samplePet, { face: 'round' });
    assert.notEqual(glassesPet.sheet.url, samplePet.sheet.url);

    // Undress via of() clears last too.
    const gate2 = deferred<Blob>();
    let first = true;
    const closet2 = new Closet(
      async () => sampleHeads,
      () => (first ? ((first = false), Promise.resolve(solidCell())) : gate2.promise),
    );
    await closet2.of(samplePet, { head: 'cap' });
    assert.equal((await closet2.of(samplePet, {})).sheet.url, samplePet.sheet.url);
    const afterOfUndress = closet2.now(samplePet, { face: 'round' }, () => {});
    assert.equal(afterOfUndress.sheet.url, samplePet.sheet.url, 'of() undress also clears last');
    gate2.resolve(solidCell());
    await closet2.of(samplePet, { face: 'round' });
  });
});

test('Closet caches readHeads across outfits and retries if reading heads fails', async () => {
  await withCanvas(async () => {
    let headReads = 0;
    const closet = new Closet(
      async () => {
        headReads++;
        if (headReads === 1) throw new Error('heads unavailable');
        return sampleHeads;
      },
      async () => solidCell(),
    );

    const failed = await closet.of(samplePet, { head: 'cap' });
    assert.equal(failed.sheet.url, samplePet.sheet.url);
    assert.equal(headReads, 1);

    const a = await closet.of(samplePet, { head: 'cap' });
    const b = await closet.of(samplePet, { head: 'top' });
    const c = await closet.of(samplePet, { face: 'round' });
    assert.equal(headReads, 2, 'readHeads retried once and then stayed cached');
    assert.notEqual(a.sheet.url, samplePet.sheet.url);
    assert.notEqual(b.sheet.url, a.sheet.url);
    assert.notEqual(c.sheet.url, b.sheet.url);
  });
});
