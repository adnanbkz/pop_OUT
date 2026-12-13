// Accessibility checks: readable contrast, correct Arabic reading order, headings not hidden by the header.
import { test, expect } from '@playwright/test';
import { LANGS, SITE, contrastRatio, readI18n, setLang } from './helpers.mjs';

// Reads the theme's backgrounds and the colour of every kind of small text.
async function themeColours(page) {
  await page.goto(SITE);
  await page.locator('#pets').scrollIntoViewIfNeeded();
  const colours = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    const colour = (sel) => getComputedStyle(document.querySelector(sel)).color;
    return {
      backgrounds: [v('--bg'), v('--surface'), v('--surface-elevated')],
      text: {
        '.pet-sub': colour('.pet-sub'),
        '.interactive-hint': colour('.interactive-hint'),
        '.footer-bar': colour('.footer-bar'),
        '.hero-sub': colour('.hero-sub'),
        '.hero-trust': colour('.hero-trust'),
        '.where chip': colour('.where[data-where="win"] > span'),
        body: colour('body'),
      },
    };
  });
  return colours;
}

test('small grey text meets WCAG AA contrast (4.5:1) on every light background (SIT-10)', async ({ page }) => {
  const colours = await themeColours(page);
  expect(colours.backgrounds[0]).toBe('#fff4e8');
  for (const [sel, fg] of Object.entries(colours.text)) {
    for (const bg of colours.backgrounds) expect(contrastRatio(fg, bg), `${sel} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe('dark system setting (SIT-U8)', () => {
  test.use({ colorScheme: 'dark' });

  test('the site turns dark and every text keeps 4.5:1 contrast', async ({ page }) => {
    const colours = await themeColours(page);
    expect(colours.backgrounds[0]).toBe('#17130f');
    for (const [sel, fg] of Object.entries(colours.text)) {
      for (const bg of colours.backgrounds) expect(contrastRatio(fg, bg), `${sel} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('the light pieces (speech bubble, download capsule) keep readable text', async ({ page }) => {
    await page.goto(SITE);
    await page.click('[data-dock-app="youtube"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    const c = await page.evaluate(() => {
      const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
      return {
        bubble: [css('#petBubbleText', 'color'), css('#petBubble', 'backgroundColor')],
        back: [css('#bubbleBackBtn', 'color'), css('#bubbleBackBtn', 'backgroundColor')],
        shield: [css('#bubbleShieldBtn', 'color'), css('#bubbleShieldBtn', 'backgroundColor')],
        capsule: [css('.capsule-head h2', 'color'), css('.download-capsule', 'backgroundColor')],
        page: css('body', 'backgroundColor'),
      };
    });
    for (const [name, [fg, bg]] of Object.entries({ bubble: c.bubble, back: c.back, shield: c.shield, capsule: c.capsule })) {
      expect(contrastRatio(fg, bg), name).toBeGreaterThanOrEqual(4.5);
    }
    // The capsule stays a distinct panel on the dark page.
    expect(c.capsule[1]).not.toBe(c.page);
  });
});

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
      out.push({ word: m[0], x: Math.round(rects[0].left), boxes: rects.length });
    }
    return out;
  }, id);

  test('simulator texts keep Arabic reading order inside the left-to-right desktop (SIT-11)', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.click('#dockCelebrateBtn');
    await expect(page.locator('#petBubble')).toBeVisible();
    // Bubble: "25 دقيقة من التركيز الحقيقي!" -> 25 must sit to the right of the words, "!" must stay with the last word.
    const bubble = await words(page, 'petBubbleText');
    expect(bubble[0].word).toBe('25');
    expect(bubble[0].x).toBeGreaterThan(bubble[1].x);
    expect(bubble.at(-1).word.endsWith('!')).toBe(true);
    expect(bubble.at(-1).boxes).toBe(1);
    // Island: "25:00 · تحقق هدف التركيز!" -> the time is read first, so it sits rightmost.
    const island = await words(page, 'islandText');
    expect(island[0].word).toBe('25:00');
    expect(island[0].x).toBeGreaterThan(island[2].x);
    // The desktop itself keeps its left-to-right layout (dock, window, menu bar).
    await expect(page.locator('#desktopStage')).toHaveAttribute('dir', 'ltr');
  });

  test('window titles keep Arabic reading order, and app names stay whole (SIT-11)', async ({ page }) => {
    await page.goto(SITE);
    const titleLeft = () => page.$eval('#simWinTitle', (el) => el.getBoundingClientRect().left);
    await page.click('[data-dock-app="youtube"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    // "YouTube — المتصفح" (YouTube — Browser): YouTube is read first, so it sits rightmost.
    const yt = await words(page, 'simWinTitle');
    expect(yt[0].word).toBe('YouTube');
    expect(yt[0].x).toBeGreaterThan(yt.at(-1).x);
    // It still starts next to the traffic lights, like every other title.
    expect(Math.min(...yt.map((w) => w.x)) - (await titleLeft())).toBeLessThan(4);
    // "#general — Discord" has no Arabic: it reads left to right, with the "#" kept on "general".
    await page.click('#bubbleBackBtn');
    await page.click('[data-dock-app="discord"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    const dc = await words(page, 'simWinTitle');
    expect(dc[0].word).toBe('#general');
    expect(dc[0].boxes).toBe(1);
    expect(dc[0].x).toBeLessThan(dc.at(-1).x);
  });
});

// WCAG 2.5.3 (label in name): the header link's name is what it shows, so screen-reader users also
// hear the version and "beta". A hidden "pop_OUT home" label used to replace all of it.
test('the header link is named by its visible text, "beta" included, in every language (SIT-02)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const version = (await page.textContent('.version-pill')).trim();
  for (const lang of LANGS) {
    await setLang(page, lang);
    await expect(page.locator('.nav-brand'), lang).toHaveAccessibleName(`pop_OUT ${version} ${i18n[lang].betaWord}`);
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
    expect(await gap(page, '.download-capsule')).toBeGreaterThanOrEqual(8);
  });

  test('also on a phone (SIT-19)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    await page.click('.hero-actions a[href="#download"]');
    expect(await gap(page, '.download-capsule')).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => { location.hash = '#pets'; });
    expect(await gap(page, '#pets .section-title')).toBeGreaterThanOrEqual(8);
  });
});

test.describe('simulator by keyboard and screen reader (SIT-06)', () => {
  const hearts = (page) => page.locator('.heart-pop').count();

  test('Enter and Space on the pet pat it, like a click', async ({ page }) => {
    await page.goto(SITE);
    await page.focus('#desktopPetBtn');
    await page.keyboard.press('Enter');
    await expect.poll(() => hearts(page)).toBeGreaterThan(0);
    await expect(page.locator('#petBubbleText')).toHaveText('Purrr! ♥');
    await expect.poll(() => hearts(page), { timeout: 3000 }).toBe(0);
    await page.keyboard.press('Space');
    await expect.poll(() => hearts(page)).toBeGreaterThan(0);
  });

  test('a mouse click pats once, not twice', async ({ page }) => {
    await page.goto(SITE);
    await page.click('#desktopPetBtn');
    await page.waitForTimeout(150);
    expect(await hearts(page)).toBe(4);
  });

  test('dock buttons are named after their app, with the unread count in words', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('[data-dock-app="youtube"]')).toHaveAccessibleName('YouTube, 1 unread');
    await expect(page.locator('[data-dock-app="discord"]')).toHaveAccessibleName('Discord, 3 unread');
    await expect(page.locator('[data-dock-app="code"]')).toHaveAccessibleName('VS Code');
    await page.click('[data-dock-app="youtube"]');
    await expect(page.locator('[data-dock-app="youtube"]')).toHaveAccessibleName('YouTube');
    await expect(page.locator('[data-dock-app="youtube"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-dock-app="code"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('a nudge opened from the keyboard takes focus, and focus comes back to the dock', async ({ page }) => {
    await page.goto(SITE);
    await page.focus('[data-dock-app="youtube"]');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => document.activeElement.id), { timeout: 3000 }).toBe('bubbleBackBtn');
    await page.keyboard.press('Enter');
    await expect(page.locator('#petBubble')).toBeHidden();
    expect(await page.evaluate(() => document.activeElement.dataset.dockApp)).toBe('code');
    // Shield it: the buttons disappear, focus must not fall back to the top of the page.
    await page.focus('[data-dock-app="discord"]');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => document.activeElement.id), { timeout: 3000 }).toBe('bubbleBackBtn');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement.id)).toBe('bubbleShieldBtn');
    await page.keyboard.press('Enter');
    await expect(page.locator('#petBubbleActions')).toBeHidden();
    expect(await page.evaluate(() => document.activeElement.dataset.dockApp)).toBe('code');
  });

  test('a mouse click on a distraction does not steal focus', async ({ page }) => {
    await page.goto(SITE);
    await page.click('[data-dock-app="youtube"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement.id)).not.toBe('bubbleBackBtn');
  });

  test('nudges are read out on phones too, and the island no longer announces "pop_OUT"', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    await expect(page.locator('#dynamicIsland')).not.toHaveAttribute('role', 'status');
    await expect(page.locator('#dynamicIsland')).not.toHaveAttribute('aria-live', /./);
    const live = page.locator('#simAnnouncer');
    await expect(live).toHaveAttribute('role', 'status');
    await page.click('[data-dock-app="youtube"]');
    await expect(live).toContainText('Hey! YouTube?');
    expect(await live.evaluate((el) => el.checkVisibility())).toBe(true);
  });

  test('language, filter, pet and dock buttons expose which one is selected', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('.lang-btn[aria-pressed="true"]')).toHaveCount(1);
    await page.click('.lang-btn[data-lang="fr"]');
    await expect(page.locator('.lang-btn[aria-pressed="true"]')).toHaveAttribute('data-lang', 'fr');
    await page.click('[data-showcase-mood="happy"]');
    await expect(page.locator('[data-showcase-mood][aria-pressed="true"]')).toHaveAttribute('data-showcase-mood', 'happy');
    await page.click('[data-showcase-style="pixel"]');
    await expect(page.locator('[data-showcase-style][aria-pressed="true"]')).toHaveAttribute('data-showcase-style', 'pixel');
    await page.click('[data-pick-pet="byte"]');
    await expect(page.locator('[data-pick-pet][aria-pressed="true"]')).toHaveAttribute('data-pick-pet', 'byte');
    await expect(page.locator('[data-dock-app][aria-pressed="true"]')).toHaveCount(1);
  });

  test('language buttons are named in their own language', async ({ page }) => {
    await page.goto(SITE);
    const names = { en: 'English', es: 'Español', zh: '中文', ar: 'العربية', fr: 'Français' };
    for (const [lang, name] of Object.entries(names)) {
      const btn = page.locator(`.lang-btn[data-lang="${lang}"]`);
      await expect(btn).toHaveAccessibleName(name);
      await expect(btn).toHaveAttribute('lang', lang);
    }
  });
});
