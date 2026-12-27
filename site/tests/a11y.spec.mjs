// Accessibility checks: readable contrast in the six places, correct Arabic reading order, headings
// not hidden by the header, and everything usable with a keyboard or a screen reader.
import { test, expect } from '@playwright/test';
import { BOOK, DEMO, LANGS, PLACES, PRIVACY, SITE, contrastRatio, readI18n, setLang } from './helpers.mjs';

// ---------- Contrast ----------

/** Each kind of text, and the colours it is written on (names from design/retro.css and styles.css). */
const TEXTS = {
  [SITE]: {
    '#heroTitle': ['--sky', '--wall'],
    '.hero-sub': ['--sky', '--wall'],
    '.hero-trust': ['--sky'],
    '.nav-link': ['--bar'],
    '.beta-pill': ['--bar'],
    '.lang-btn[aria-pressed="false"]': ['--bar'],
    '#simClock .small': ['--bar'],
    '#heroSays': ['--raise'],
    '#try .lead p': ['--card'],
    '#try .aside': ['--card'],
    '#day .day-text > p:last-of-type': ['--well'],
    '#day figcaption': ['--well'],
    '#meetKind': ['--card'],
    '.face[aria-pressed="false"] .tag-name': ['--card', '--well'],
    '.spot:not(:has(:checked)) .spot-name': ['--well'],
    '#privacy p': ['--bar'],
    '.knows h3': ['--bar'],
    '.plat-meta': ['--card', '--well'],
    '.plat-note': ['--card', '--well'],
    '.asked p': ['--well'],
    '.foot-bar p': ['--bar'],
    '#heroDownload': ['--brand'],
    '.hero-actions .btn:not(.main)': ['--raise'],
    '[data-answer="yes"]': ['--ok'],
    '.platform-hint': ['--warn'],
    '.chip:not(:has(:checked))': ['--raise'],
  },
  [PRIVACY]: { '.policy article p': ['--card'], '.policy .knows h2': ['--card'], '.policy code': ['--well'] },
  [DEMO]: { '#headline': ['--card'], '.demo-copy .muted': ['--card'], '.time-goal': ['--bar'], '.speed-tag': ['--bar'], '.steps p': ['--well'], '.takeaway p': ['--bar'], '#caption': ['--card'] },
};

for (const [url, texts] of Object.entries(TEXTS)) {
  test(`${url}: every text meets WCAG AA contrast (4.5:1) in the six places (SIT-10)`, async ({ page }) => {
    await page.goto(url);
    if (url === SITE) {
      await page.locator('#pets').scrollIntoViewIfNeeded();
      await expect(page.locator('.face')).toHaveCount(BOOK.pets.length);
    }
    for (const place of PLACES) {
      const found = await page.evaluate(({ place, texts }) => {
        document.documentElement.dataset.theme = place;
        const paper = getComputedStyle(document.documentElement);
        return Object.entries(texts).map(([sel, on]) => {
          const el = document.querySelector(sel);
          if (!el) return { sel, missing: true };
          return { sel, colour: getComputedStyle(el).color, on: on.map((name) => [name, paper.getPropertyValue(name).trim()]) };
        });
      }, { place, texts });
      for (const { sel, missing, colour, on } of found) {
        expect(missing, `${sel} is on the page`).toBeFalsy();
        for (const [name, back] of on) expect.soft(contrastRatio(colour, back), `${place}: ${sel} ${colour} on ${name} ${back}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}

test.describe('dark system setting (SIT-U8)', () => {
  test.use({ colorScheme: 'dark' });

  test('the site, the policy and the demo start in the attic, the dark place', async ({ page }) => {
    for (const url of [SITE, PRIVACY, DEMO]) {
      await page.goto(url);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'obsidian');
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(47, 35, 85)');
    }
    await page.goto(SITE);
    await expect(page.locator('input[name="place"][value="obsidian"]')).toBeChecked();
  });
});

// ---------- Arabic ----------

test.describe('Arabic', () => {
  test.use({ locale: 'ar' });

  // x position of each word of an element's text, plus how many boxes each word renders as.
  const words = (page, id) => page.evaluate((i) => {
    const node = document.getElementById(i).firstChild;
    const out = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(node.textContent))) {
      const r = document.createRange();
      r.setStart(node, m.index);
      r.setEnd(node, m.index + m[0].length);
      const rects = [...r.getClientRects()].filter((x) => x.width > 0);
      out.push({ word: m[0], x: Math.round(rects[0].left), y: Math.round(rects[0].top), boxes: rects.length });
    }
    return out;
  }, id);

  test('the example screen keeps its layout, and its texts read from right to left (SIT-11)', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#desktopStage')).toHaveAttribute('dir', 'ltr');
    await page.click('[data-open="videos"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    const line = (await words(page, 'petBubbleText')).filter((w, i, all) => w.y === all[0].y);
    expect(line.length).toBeGreaterThan(1);
    for (let i = 1; i < line.length; i += 1) expect(line[i].x, line.map((w) => w.word).join(' ')).toBeLessThan(line[i - 1].x);
    // A "؟" or "!" stays with its word.
    for (const word of line) expect(word.boxes, word.word).toBe(1);
    // The tabs stay where they are: work first, videos after it.
    const left = (sel) => page.$eval(sel, (el) => el.getBoundingClientRect().left);
    expect(await left('[data-open="work"]')).toBeLessThan(await left('[data-open="videos"]'));
  });
});

// ---------- Names and headings ----------

// WCAG 2.5.3 (label in name): the header link's name is what it shows, so screen-reader users also
// hear the version and "beta".
test('the header link is named by its visible text, "beta" included, in every language (SIT-02)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const version = (await page.textContent('.version-pill')).trim();
  for (const lang of LANGS) {
    await setLang(page, lang);
    await expect(page.locator('.nav-brand'), lang).toHaveAccessibleName(`pop_OUT ${version} ${i18n[lang].betaWord}`);
  }
});

test('one h1 a page, and no heading level is skipped', async ({ page }) => {
  for (const url of [SITE, PRIVACY, DEMO]) {
    await page.goto(url);
    const levels = await page.$$eval('h1, h2, h3, h4, h5, h6', (all) => all.map((h) => Number(h.tagName[1])));
    expect(levels.filter((l) => l === 1), url).toHaveLength(1);
    expect(levels[0], url).toBe(1);
    for (let i = 1; i < levels.length; i += 1) expect(levels[i] - levels[i - 1], `${url}: heading ${i + 1}`).toBeLessThanOrEqual(1);
  }
});

test('every button, link and box has a name, in every language', async ({ page }) => {
  for (const url of [SITE, PRIVACY, DEMO]) {
    await page.goto(url);
    for (const lang of LANGS) {
      await setLang(page, lang);
      for (const role of ['button', 'link', 'radio', 'textbox', 'searchbox', 'group', 'radiogroup', 'navigation']) {
        // A <details> counts as a group, and its name is the question it opens with.
        for (const el of await page.getByRole(role).and(page.locator(':not(details)')).all()) await expect(el, `${url} ${lang} ${role}`).toHaveAccessibleName(/\S/);
      }
    }
  }
});

test('language buttons are named in their own language, and tell which one is on', async ({ page }) => {
  const names = { en: 'English', es: 'Español', zh: '中文', ar: 'العربية', fr: 'Français' };
  for (const url of [SITE, PRIVACY, DEMO]) {
    await page.goto(url);
    for (const [lang, name] of Object.entries(names)) {
      const btn = page.locator(`.lang-btn[data-lang="${lang}"]`);
      await expect(btn).toHaveAccessibleName(name);
      await expect(btn).toHaveAttribute('lang', lang);
    }
    await page.click('.lang-btn[data-lang="fr"]');
    await expect(page.locator('.lang-btn[aria-pressed="true"]')).toHaveCount(1);
    await expect(page.locator('.lang-btn[aria-pressed="true"]')).toHaveAttribute('data-lang', 'fr');
  }
});

test.describe('in-page jumps', () => {
  // Reduced motion makes the jump instant, so we can measure where it lands.
  test.use({ reducedMotion: 'reduce' });

  const gap = (page, target) => page.evaluate((t) => Math.round(document.querySelector(t).getBoundingClientRect().top - document.getElementById('navbar').getBoundingClientRect().bottom), target);

  test('section headings land below the sticky header (SIT-19)', async ({ page }) => {
    await page.goto(SITE);
    await page.click('.nav-link[href="#pets"]');
    expect(await gap(page, '#pets .section-title')).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('.nav-cta');
    expect(await gap(page, '#download .section-title')).toBeGreaterThanOrEqual(8);
    await page.goto(DEMO);
    await page.click('.nav-links a[href="#how"]');
    expect(await gap(page, '#how .section-title')).toBeGreaterThanOrEqual(8);
    // The links inside the policy, and the one that takes Spanish readers to their part.
    await page.goto(`${PRIVACY}#es`);
    expect(await gap(page, '#es h2')).toBeGreaterThanOrEqual(8);
  });

  test('also on a phone (SIT-19)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    await page.click('#heroDownload');
    expect(await gap(page, '#download .section-title')).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => { location.hash = '#pets'; });
    expect(await gap(page, '#pets .section-title')).toBeGreaterThanOrEqual(8);
  });
});

// ---------- With a keyboard or a screen reader ----------

const focused = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.dataset.open || document.activeElement.dataset.pet || document.activeElement.tagName);

test.describe('the example screen by keyboard and screen reader (SIT-06)', () => {
  test('Enter and Space on the pet pet it, like a click', async ({ page }) => {
    const hearts = () => page.locator('#desktopPetBtn .heart').count();
    await page.goto(SITE);
    await page.focus('#desktopPetBtn');
    await page.keyboard.press('Enter');
    await expect.poll(hearts).toBe(3);
    await expect(page.locator('#petBubbleText')).not.toBeEmpty();
    await expect.poll(hearts, { timeout: 4000 }).toBe(0);
    await page.keyboard.press('Space');
    await expect.poll(hearts).toBe(3);
  });

  test('a question opened from the keyboard takes the focus, and gives it back to the tab', async ({ page }) => {
    await page.goto(SITE);
    await page.focus('[data-open="videos"]');
    await page.keyboard.press('Enter');
    await expect.poll(() => focused(page), { timeout: 3000 }).toBe('bubbleBackBtn');
    await page.keyboard.press('Enter');
    await expect(page.locator('#petBubble')).toBeHidden();
    expect(await focused(page)).toBe('work');
    // The other answers hide their buttons: the focus must not fall back to the top of the page.
    for (const [presses, answer] of [[1, 'bubbleBreakBtn'], [2, 'bubbleWorkBtn']]) {
      await page.focus('[data-open="videos"]');
      await page.keyboard.press('Enter');
      await expect.poll(() => focused(page), { timeout: 3000 }).toBe('bubbleBackBtn');
      for (let i = 0; i < presses; i += 1) await page.keyboard.press('Tab');
      expect(await focused(page)).toBe(answer);
      await page.keyboard.press('Enter');
      await expect(page.locator('#petBubbleActions')).toBeHidden();
      expect(await focused(page)).toBe('videos');
      await page.focus('[data-open="work"]');
      await page.keyboard.press('Enter');
      await page.click('#simSkip');
      await page.click('#simSkip');
    }
  });

  test('a mouse click on a distraction does not take the focus away', async ({ page }) => {
    await page.goto(SITE);
    await page.click('[data-open="videos"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    expect(await focused(page)).not.toBe('bubbleBackBtn');
  });

  test('the tabs say which one is open', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('[data-open="work"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-open="videos"]');
    await expect(page.locator('[data-open="videos"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-open="work"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('what the pet says is read out, on phones too', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    const live = page.locator('#simAnnouncer');
    await expect(live).toHaveAttribute('role', 'status');
    await page.click('[data-open="videos"]');
    await expect(page.locator('#petBubble')).toBeVisible();
    await expect(live).toHaveText(await page.textContent('#petBubbleText'));
    expect(await live.evaluate((el) => el.checkVisibility())).toBe(true);
    // The clock changes every second: reading it out would never stop.
    expect(await page.$eval('#simClock', (el) => Boolean(el.closest('[aria-live], [role="status"]')))).toBe(false);
  });
});

test('the whole page can be walked with the Tab key, and the focus is always in sight', async ({ page }) => {
  // Without smooth scrolling, so that each stop can be measured at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(SITE);
  await page.locator('#pets').scrollIntoViewIfNeeded();
  await expect(page.locator('.face')).toHaveCount(BOOK.pets.length);
  await page.evaluate(() => { window.scrollTo(0, 0); document.body.focus(); });
  const seen = [];
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      if (el === document.body) return null;
      // A hidden radio button shows its focus on the label around it.
      const shown = el.matches('input[type="radio"]') ? el.closest('label') : el;
      const outlined = [shown, ...shown.querySelectorAll('*'), shown.closest('.field') ?? shown].some((x) => ['::before', '::after', null].some((p) => getComputedStyle(x, p).outlineStyle !== 'none')) || Boolean(shown.closest('.field:focus-within'));
      const box = shown.getBoundingClientRect();
      return { what: `${el.tagName} ${el.id || el.textContent.trim().slice(0, 30)}`, outlined, box: box.width > 0 && box.bottom > 0 && box.top < innerHeight };
    });
    if (!at) break;
    seen.push(at);
  }
  // The shelf is one stop, not 123.
  expect(seen.length).toBeGreaterThan(40);
  expect(seen.length).toBeLessThan(90);
  expect(seen.filter((s) => !s.outlined).map((s) => s.what), 'no ring').toEqual([]);
  expect(seen.filter((s) => !s.box).map((s) => s.what), 'out of the screen').toEqual([]);
  expect(seen.at(-1).what).toMatch(/^A /);
});

test('the shelf moves with the arrows, the way the language reads', async ({ page }) => {
  await page.goto(SITE);
  await page.locator('#shelf').scrollIntoViewIfNeeded();
  await expect(page.locator('.face')).toHaveCount(BOOK.pets.length);
  const id = (i) => BOOK.pets[i].id;
  await page.focus(`[data-pet="${id(0)}"]`);
  for (const [key, at] of [['ArrowDown', 1], ['ArrowDown', 2], ['ArrowRight', 5], ['ArrowUp', 4], ['ArrowLeft', 1], ['End', BOOK.pets.length - 1], ['Home', 0]]) {
    await page.keyboard.press(key);
    expect(await focused(page), key).toBe(id(at));
  }
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('#meetName')).toHaveText(BOOK.pets[3].name);
  await setLang(page, 'ar');
  await page.focus(`[data-pet="${id(3)}"]`);
  await page.keyboard.press('ArrowLeft');
  expect(await focused(page)).toBe(id(6));
});

test('the day can be done with the keyboard alone', async ({ page }) => {
  await page.clock.install();
  await page.goto(SITE);
  await page.focus('#dayInput');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Water the plants');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dayTask')).toHaveText('Water the plants');
  await page.clock.runFor(5000);
  await expect(page.locator('#dayAsk')).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.dataset.answer)).toBe('yes');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dayForm')).toBeVisible();
  expect(await focused(page)).toBe('dayInput');
});
