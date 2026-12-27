// The shelf: the 123 pets as the apps have them, how to find one, and what happens when it's picked.
import { test, expect } from '@playwright/test';
import { BOOK, LANGS, SITE, readI18n, setLang } from './helpers.mjs';

const pets = BOOK.pets;
const faces = (page) => page.locator('.face:not([hidden])');
const playing = (page) => page.evaluate(() => guest.player.playing); // eslint-disable-line no-undef

test.beforeEach(async ({ page }) => {
  await page.goto(SITE);
  await page.locator('#shelf').scrollIntoViewIfNeeded();
  await expect(page.locator('.face')).toHaveCount(pets.length);
});

test('it has every pet of the catalogue, in its order, and each one has its face', async ({ page }) => {
  expect(await page.$$eval('.face', (all) => all.map((f) => f.dataset.pet))).toEqual(pets.map((p) => p.id));
  // Each face is cut from its own place of faces.png.
  const cuts = await page.$$eval('.face .face-pic', (all) => all.map((f) => getComputedStyle(f).backgroundPosition));
  expect(new Set(cuts).size).toBe(pets.length);
});

test('picking a pet shows its name, what it is and its story, in the page language, and its trick', async ({ page }) => {
  const nori = pets.find((p) => p.id === 'nori');
  await page.click('[data-pet="nori"]');
  await expect(page.locator('#meetName')).toHaveText(nori.name);
  expect(await playing(page)).toBe('signature');
  await expect(page.locator('.face[aria-pressed="true"]')).toHaveCount(1);
  for (const lang of LANGS) {
    await setLang(page, lang);
    await expect(page.locator('#meetKind')).toHaveText(nori.species[lang]);
    await expect(page.locator('#meetBio')).toHaveText(nori.bio[lang]);
    await expect(page.locator('[data-pet="nori"]')).toHaveAccessibleName(`${nori.name}, ${nori.species[lang]}`);
  }
});

test('"Come with me" changes the pet of the whole page, and only then', async ({ page }) => {
  const picture = (sel) => page.$eval(sel, (el) => el.style.backgroundImage);
  await page.click('[data-pet="byte"]');
  expect(await picture('#meetPet .pet')).toContain('/byte.png');
  expect(await picture('#heroPet .pet')).toContain('/mofle.png');
  await page.click('#meetChoose');
  await expect(page.locator('#meetWith')).toBeVisible();
  await expect(page.locator('#meetChoose')).toBeHidden();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => picture('#heroPet .pet')).toContain('/byte.png');
  // The guardian of the privacy section stays at its post.
  await page.locator('#privacy').scrollIntoViewIfNeeded();
  await expect.poll(() => picture('#privacyPet')).toContain('/guardo.png');
});

test('search finds by name or by kind, with or without accents, and says when there is none', async ({ page }) => {
  const i18n = await readI18n(page);
  await setLang(page, 'es');
  await page.fill('#petSearch', 'hamster melocoton');
  await expect(faces(page)).toHaveCount(1);
  await expect(faces(page)).toHaveAttribute('data-pet', 'mofle');
  await page.fill('#petSearch', 'GUARDO');
  await expect(faces(page)).toHaveAttribute('data-pet', 'guardo');
  await page.fill('#petSearch', 'zzzz');
  await expect(faces(page)).toHaveCount(0);
  await expect(page.locator('#petsNone')).toHaveText(i18n.es.petsNone);
  await page.fill('#petSearch', '');
  await expect(faces(page)).toHaveCount(pets.length);
});

test('every pet is in one of the groups, and only in one', async ({ page }) => {
  let total = 0;
  for (const chip of await page.locator('#petGroups .chip:not([data-group=""])').all()) {
    await chip.click();
    await expect(page.locator('#petGroups [aria-pressed="true"]')).toHaveCount(1);
    const shown = await faces(page).count();
    expect(shown).toBeGreaterThan(5);
    total += shown;
  }
  expect(total).toBe(pets.length);
});

test('every trick and every picture is there', async ({ page }) => {
  for (const pet of pets) {
    expect(pet.clips[pet.signature], `${pet.id}'s trick`).toBeTruthy();
    expect((await page.request.head(`/pets/atlas/${pet.id}.${pet.photo ? 'webp' : 'png'}`)).status(), pet.id).toBe(200);
  }
});

test('petting and feeding answer, and another pet doesn’t borrow Mofle’s words', async ({ page }) => {
  await page.click('[data-care="eat"]');
  await expect(page.locator('#meetBubble')).toBeVisible();
  expect(await playing(page)).toBe('eat');
  await page.click('[data-pet="byte"]');
  await expect(page.locator('#meetBubble')).toBeHidden();
  await page.click('[data-care="pat"]');
  await expect(page.locator('#meetPet .heart')).toHaveCount(3);
  await expect(page.locator('#meetBubble')).toBeHidden();
});
