// The coins, the food and the clothes (pets/purse.ts and pets/dress.ts, the same files in the extension
// and the desktop app).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dressKey, headsOf, isDressed, worn, type Heads } from '../../pets/dress.ts';
import { petsFromBook, type PetBook } from '../../pets/player.ts';
import { cleanPurse, DAY_LIMIT, earn, earnedIn, favourite, forgetEarnings, FULL, fullness, GIFT, newPurse, outfitOf, shop, type Purse } from '../../pets/purse.ts';
import { FOODS, INKS, pictureOf, SLOTS, WEARS } from '../../pets/wardrobe.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const day = '2026-12-29';
const rich: Purse = { ...newPurse(), coins: 1000 };
const read = (path: string) => JSON.parse(readFileSync(new URL(`../../pets/${path}`, import.meta.url), 'utf8'));

test('a coin a minute, and a fifth more for reaching the goal', () => {
  const stopped = earn(newPurse(), { session: 1, ms: 25 * MIN + 59_000, finished: false, day });
  assert.equal(stopped.coins, GIFT + 25);
  const reached = earn(newPurse(), { session: 1, ms: 25 * MIN, finished: true, day });
  assert.equal(earnedIn(reached, 1), 30);
  assert.equal(earnedIn(reached, 2), 0, 'only that session');
  assert.equal(earnedIn(newPurse(), 0), 0);
});

test('after four hours in a day there are no more coins until tomorrow', () => {
  let purse = newPurse();
  for (let i = 0; i < 6; i++) purse = earn(purse, { session: i, ms: HOUR, finished: true, day });
  assert.equal(purse.coins, GIFT + DAY_LIMIT);
  assert.equal(earnedIn(purse, 5), 0);
  assert.equal(earn(purse, { session: 9, ms: HOUR, finished: false, day: '2026-12-30' }).coins, GIFT + DAY_LIMIT + 60);
});

test('the same session never pays twice, and a late session of an earlier day does not reset today', () => {
  const today = '2026-12-30';
  const once = earn(newPurse(), { session: 10, ms: 3 * HOUR, finished: false, day: today });
  assert.equal(once.coins, GIFT + 180);
  assert.deepEqual(earn(once, { session: 10, ms: 3 * HOUR, finished: false, day: today }), once, 'same session is ignored');

  // A late session from yesterday still earns its coins without resetting today's limit.
  const withLate = earn(once, { session: 5, ms: 25 * MIN, finished: true, day });
  assert.equal(withLate.coins, GIFT + 180 + 30);
  assert.equal(earnedIn(withLate, 5), 30);
  assert.deepEqual(withLate.today, { day: today, coins: 180 });
  assert.deepEqual(earn(withLate, { session: 5, ms: 25 * MIN, finished: true, day }), withLate, 'late session is not paid twice');

  // Today still has only 60 coins left before hitting the daily limit.
  const capped = earn(withLate, { session: 20, ms: 2 * HOUR, finished: false, day: today });
  assert.equal(capped.coins, GIFT + 180 + 30 + 60);
  assert.deepEqual(capped.today, { day: today, coins: DAY_LIMIT });

  // Even after today hits the limit, another late session of an earlier day is not lost.
  const afterCap = earn(capped, { session: 6, ms: 25 * MIN, finished: true, day });
  assert.equal(afterCap.coins, capped.coins + 30);
  assert.deepEqual(afterCap.today, { day: today, coins: DAY_LIMIT });
});

test('a future or expired meal timestamp does not block feeding and is dropped when cleaned', () => {
  const now = 1000 * HOUR;
  const future: Purse = { ...rich, fed: { pip: { full: 100, at: now + HOUR } } };
  assert.equal(fullness(future, 'pip', now), 0);
  const fed = shop(future, { do: 'feed', pet: 'pip', food: 'apple' }, now);
  assert.ok(fed);
  assert.equal(fed.fed.pip.at, now);
  assert.equal(fullness({ ...rich, fed: { pip: { full: 100, at: now + MIN } } }, 'pip', now), 100, 'small clock drift stays');

  const mixed = {
    ...rich,
    fed: {
      future: { full: 100, at: now + HOUR },
      expired: { full: 100, at: now - 24 * HOUR },
      fresh: { full: 60, at: now - HOUR },
    },
  };
  assert.deepEqual(cleanPurse(mixed, now)?.fed, { fresh: { full: 60, at: now - HOUR } });
});

test('cleanPurse checks today date, caps coins at the daily limit, and drops expired dates', () => {
  assert.equal(cleanPurse({ coins: 10, today: { day: 'not-a-day', coins: 5 } })?.today, undefined);
  assert.equal(cleanPurse({ coins: 10, today: { day: '2026-02-31', coins: 5 } })?.today, undefined);
  assert.deepEqual(cleanPurse({ coins: 10, today: { day, coins: 9999 }, last: { session: 5, coins: 9999 } }), {
    coins: 10,
    owned: [],
    outfits: {},
    fed: {},
    today: { day, coins: DAY_LIMIT },
    last: { session: 5, coins: DAY_LIMIT },
  });

  const now = new Date(2026, 11, 30, 12).getTime();
  const stale = cleanPurse(
    { coins: 50, today: { day: '2026-12-16', coins: 20 }, last: { session: new Date(2026, 11, 16, 12).getTime(), coins: 20 } },
    now,
    14,
  );
  assert.deepEqual([stale?.today, stale?.last], [undefined, undefined], '14 days old is outside the 14-day window');

  const recentSession = new Date(2026, 11, 17, 12).getTime();
  const kept = cleanPurse(
    { coins: 50, today: { day: '2026-12-17', coins: 20 }, last: { session: recentSession, coins: 20 } },
    now,
    14,
  );
  assert.deepEqual(kept?.today, { day: '2026-12-17', coins: 20 });
  assert.deepEqual(kept?.last, { session: recentSession, coins: 20 });
});

test('food costs coins, fills, and is not sold to a pet that is full', () => {
  const now = 1000 * HOUR;
  const fed = shop(newPurse(), { do: 'feed', pet: 'pip', food: 'pizza' }, now)!;
  assert.equal(fed.coins, GIFT - 16);
  assert.equal(fullness(fed, 'pip', now), 60);
  assert.equal(fullness(fed, 'pip', now + 6 * HOUR), 35);
  assert.equal(fullness(fed, 'pip', now + 1000 * HOUR), 0, 'never below nothing');
  assert.equal(fullness(fed, 'miso', now), 0, 'each has its own tummy');
  const full = shop(rich, { do: 'feed', pet: 'pip', food: 'cake' }, now)!;
  assert.ok(fullness(full, 'pip', now) >= FULL);
  assert.equal(shop(full, { do: 'feed', pet: 'pip', food: 'apple' }, now), null);
  assert.equal(shop({ ...newPurse(), coins: 3 }, { do: 'feed', pet: 'pip', food: 'apple' }, now), null, 'not enough');
});

test('what is bought goes on at once, is for every pet, and is paid once', () => {
  const bought = shop(rich, { do: 'buy', pet: 'pip', wear: 'cap' }, 0)!;
  assert.equal(bought.coins, 920);
  assert.deepEqual(outfitOf(bought, 'pip'), { head: 'cap' });
  assert.equal(shop(bought, { do: 'buy', pet: 'miso', wear: 'cap' }, 0), null, 'it is theirs already');
  const both = shop(bought, { do: 'wear', pet: 'miso', wear: 'cap' }, 0)!;
  assert.deepEqual(outfitOf(both, 'miso'), { head: 'cap' });
  assert.equal(both.coins, 920);
  assert.equal(shop(rich, { do: 'wear', pet: 'pip', wear: 'cap' }, 0), null, 'not bought');
  assert.equal(shop(newPurse(), { do: 'buy', pet: 'pip', wear: 'wizard' }, 0), null, 'not enough');
  const off = shop(both, { do: 'take-off', pet: 'pip', slot: 'head' }, 0)!;
  assert.deepEqual([outfitOf(off, 'pip'), outfitOf(off, 'miso')], [{}, { head: 'cap' }]);
});

test('one thing in each place: a hat takes the place of the other hat, not of the glasses', () => {
  let purse = rich;
  for (const wear of ['cap', 'round', 'scarf', 'top'] as const) purse = shop(purse, { do: 'buy', pet: 'pip', wear }, 0)!;
  assert.deepEqual(outfitOf(purse, 'pip'), { head: 'top', face: 'round', neck: 'scarf' });
});

test('an imported pet that is removed leaves nothing, not even its name', () => {
  const fed = shop(rich, { do: 'feed', pet: 'my-dog', food: 'apple' }, 5)!;
  assert.deepEqual(shop(fed, { do: 'forget', pet: 'my-dog' }, 5), { ...rich, coins: 996 });
});

test('a message that makes no sense buys nothing', () => {
  for (const deed of [{ do: 'buy', pet: 'pip', wear: 'crown' }, { do: 'feed', pet: '', food: 'apple' }, { do: 'feed', pet: 'pip', food: 'toString' }, { do: 'steal', pet: 'pip' }]) {
    assert.equal(shop(rich, deed as never, 0), null, JSON.stringify(deed));
  }
});

test('deleting the diary takes away what says when they studied, and leaves the coins and the clothes', () => {
  const purse = earn({ ...rich, owned: ['cap'] }, { session: 5, ms: HOUR, finished: false, day });
  assert.deepEqual(forgetEarnings(purse), { coins: 1060, owned: ['cap'], outfits: {}, fed: {} });
});

test('damaged data is put right, and good data comes back as it was', () => {
  assert.equal(cleanPurse(undefined), undefined);
  assert.equal(cleanPurse('x'), undefined);
  assert.deepEqual(cleanPurse({ coins: -5, owned: 'cap', outfits: [], fed: { pip: { full: 'x' } } }), newPurse());
  assert.deepEqual(cleanPurse({ coins: 7.9, owned: ['cap', 'cap', 'crown'], outfits: { pip: { head: 'cap', face: 'round', neck: 'cap' } }, fed: { pip: { full: 400, at: 1 } } }), {
    coins: 7,
    owned: ['cap'],
    outfits: { pip: { head: 'cap' } },
    fed: { pip: { full: 100, at: 1 } },
  });
  const good = earn(shop(rich, { do: 'buy', pet: 'pip', wear: 'cap' }, 0)!, { session: 5, ms: HOUR, finished: true, day });
  assert.deepEqual(cleanPurse(JSON.parse(JSON.stringify(good))), good);
});

test('every pet has a favourite food, always the same, and all the foods are somebody’s', () => {
  const pets = petsFromBook(read('atlas/pets.json') as PetBook, '.');
  assert.equal(favourite('pip'), favourite('pip'));
  assert.equal(new Set(pets.map((pet) => favourite(pet.id))).size, FOODS.length);
});

test('every drawing is made of inks that exist, and no row is shorter than the first', () => {
  for (const { id, art } of [...FOODS, ...WEARS.map((wear) => ({ id: wear.id, art: pictureOf(wear) }))]) {
    // The first says where the middle is; the brim of the cap goes further.
    assert.ok(art.every((row) => row.length >= art[0].length), id);
    for (const ink of new Set(art.join(''))) assert.ok(ink === ' ' || ink in INKS, `${id}: "${ink}"`);
  }
});

test('every pet can wear everything and there is a place for it when it stands', () => {
  const heads = read('wardrobe/heads.json') as Heads;
  for (const pet of petsFromBook(read('atlas/pets.json') as PetBook, '.')) {
    const own = heads[pet.id];
    assert.ok(own, `${pet.id} has no head: petgen build`);
    const drawings = Object.values(pet.clips).reduce((n, clip) => n + clip.ms.length, 0);
    assert.equal(own[3].length, drawings * 4, `${pet.id}: petgen build`);
    // In others it may be behind an edge, or show its back: then there is nothing to put glasses on.
    for (const head of headsOf(pet, own[3])[pet.clips.idle.row]) {
      for (const wear of WEARS) {
        const inside = worn({ [wear.slot]: wear.id }, own, head).filter(([x, y]) => x >= 0 && x < 48 && y >= 0 && y < 48);
        assert.ok(inside.length > 0, `${pet.id}: ${wear.id}`);
      }
    }
  }
});

test('a dressed picture has a name of its own, whatever the order it was put on', () => {
  const [pet] = petsFromBook(read('atlas/pets.json') as PetBook, '.');
  assert.equal(dressKey(pet, { head: 'cap', neck: 'bow' }), dressKey(pet, { neck: 'bow', head: 'cap' }));
  assert.notEqual(dressKey(pet, { head: 'cap' }), dressKey(pet, { head: 'top' }));
  assert.equal(isDressed({}), false);
  assert.deepEqual([...SLOTS].sort(), [...new Set(WEARS.map((wear) => wear.slot))].sort());
});
