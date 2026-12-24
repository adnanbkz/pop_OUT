// Every language must have every string, so no visitor ever sees a blank or an English leftover.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO, LANGS, PRIVACY, REPO_ROOT, SITE, readI18n, setLang } from './helpers.mjs';

test('all 5 languages have the same keys, none empty', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const enKeys = Object.keys(i18n.en).sort();
  for (const lang of LANGS) {
    expect(Object.keys(i18n[lang]).sort(), lang).toEqual(enKeys);
    for (const [key, value] of Object.entries(i18n[lang])) expect(String(value).trim(), `${lang}.${key}`).not.toBe('');
  }
});

test('every text the pages ask for exists, and none is left over', async ({ page }) => {
  const asked = new Set();
  let i18n;
  for (const url of [SITE, PRIVACY]) {
    await page.goto(url);
    i18n = await readI18n(page);
    const keys = await page.$$eval('[data-i18n], [data-i18n-label], [data-i18n-hint]', (els) => els.flatMap((el) => [el.dataset.i18n, el.dataset.i18nLabel, el.dataset.i18nHint]).filter(Boolean));
    expect(keys.length).toBeGreaterThan(5);
    for (const key of keys) {
      expect(Object.keys(i18n.en), key).toContain(key);
      asked.add(key);
    }
  }
  // The others are asked for by name in the scripts.
  const scripts = ['app', 'scene', 'day', 'shelf'].map((name) => readFileSync(join(REPO_ROOT, `site/${name}.js`), 'utf8')).join();
  expect(Object.keys(i18n.en).filter((key) => !asked.has(key) && !scripts.includes(`'${key}'`))).toEqual([]);
});

test('the page as served (what crawlers and no-JS visitors see) matches the English dictionary (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const html = readFileSync(join(REPO_ROOT, 'site/index.html'), 'utf8');
  expect(html).toContain(`<title>${i18n.en.metaTitle}</title>`);
  expect(html).toContain(`<meta name="description" content="${i18n.en.metaDesc}" />`);
  for (const url of [SITE, PRIVACY]) {
    const served = await page.evaluate(async (address) => {
      const doc = new DOMParser().parseFromString(await (await fetch(address)).text(), 'text/html');
      return [...doc.querySelectorAll('[data-i18n]')].map((el) => [el.dataset.i18n, el.textContent.replace(/\s+/g, ' ').trim()]);
    }, url);
    for (const [key, text] of served) expect(text, `${url} ${key}`).toBe(i18n.en[key].replace(/\{\w+\}/g, '').trim());
  }
});

test.describe('language memory (SIT-12)', () => {
  test.use({ locale: 'en-US' });

  test('a chosen language survives a reload', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await setLang(page, 'es');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page).toHaveTitle(/mascota/);
  });

  test('a ?lang= link wins, and a later choice drops it from the address', async ({ page }) => {
    await page.goto(`${SITE}?lang=fr`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await setLang(page, 'zh');
    expect(new URL(page.url()).searchParams.has('lang')).toBe(false);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  });
});

test.describe('browser languages in order (SIT-12)', () => {
  test.use({ locale: 'de-DE', extraHTTPHeaders: { 'Accept-Language': 'de-DE,fr;q=0.8' } });

  test('falls through an unsupported first language to the next one', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['de-DE', 'fr-FR', 'en'] }));
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });
});

test.describe('browsers that say little about their language', () => {
  const pretend = (page, languages, language) => page.addInitScript(([all, one]) => {
    Object.defineProperty(navigator, 'languages', { get: () => all });
    Object.defineProperty(navigator, 'language', { get: () => one });
  }, [languages, language]);

  for (const [languages, language, lang] of [
    [[], 'fr-CA', 'fr'], // An empty list: navigator.language still knows.
    [undefined, 'es', 'es'],
    [[], '', 'en'],
    [['arn-CL', 'es-CL'], 'arn-CL', 'es'], // Mapudungun is not Arabic…
    [['est'], 'est', 'en'], // …and Estonian is not Spanish.
    [['ZH-Hant-TW'], 'ZH-Hant-TW', 'zh'],
  ]) {
    test(`${JSON.stringify(languages)} and "${language}" open the page in ${lang}`, async ({ page }) => {
      await pretend(page, languages, language);
      await page.goto(SITE);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
    });
  }
});

test('nothing English is left in the titles, texts and labels after switching (SIT-12)', async ({ page }) => {
  // Names that are the same in every language.
  const same = /^(?:pop_OUT|English|GitHub|Windows|Linux|Android|iOS|EN|beta|v\d.*|[\d:.% ]*|[A-Z][a-z]+(?:, .*)?)$/;
  const read = () => page.evaluate(() => ({
    title: document.title,
    desc: document.querySelector('meta[name="description"]')?.content,
    labels: [...document.querySelectorAll('[aria-label]:not(.lang-btn), [title], [placeholder]')].flatMap((el) => [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('placeholder')]).filter(Boolean),
    texts: [...document.querySelectorAll('[data-i18n], [data-copy], #simStatus, #simSkip, #dayList li, #petBubbleText, #heroSays, #heroDownload')].map((el) => el.textContent.trim()).filter(Boolean),
  }));
  for (const url of [SITE, PRIVACY, DEMO]) {
    await page.goto(url);
    await setLang(page, 'en');
    if (url === SITE) await page.click('[data-open="videos"]');
    const english = await read();
    const known = new Set([...english.labels, ...english.texts].filter((t) => !same.test(t)));
    for (const lang of ['es', 'zh', 'ar', 'fr']) {
      await setLang(page, lang);
      const now = await read();
      if (url !== PRIVACY) expect(now.title, lang).not.toBe(english.title);
      if (url !== PRIVACY) expect(now.desc, lang).not.toBe(english.desc);
      expect([...now.labels, ...now.texts].filter((t) => known.has(t)), `${url} ${lang}`).toEqual([]);
    }
  }
});

test('French speaks to the visitor as "tu" everywhere, on the site and in the demo (SIT-U1)', async ({ page }) => {
  // The rest of the French copy says "Nomme ta tâche", "ton écran": no "vous" or "-ez" commands.
  const formal = /\b(?:vous|votre|vos)\b|\b(?!chez\b|assez\b)[a-zà-ÿ]+ez\b/i;
  await page.goto(SITE);
  const site = await readI18n(page);
  for (const [key, value] of Object.entries(site.fr)) expect(String(value), `site fr.${key}`).not.toMatch(formal);
  await page.goto('/demo/index.html');
  const demo = await page.evaluate(() => text.fr); // eslint-disable-line no-undef
  for (const [key, value] of Object.entries(demo)) expect(String(value), `demo fr.${key}`).not.toMatch(formal);
});

test('French never starts a line with : ; ! ? or %, on the site and in the demo', async ({ page }) => {
  // French puts a space before these marks. A plain space lets the browser wrap there, so a line
  // could start with ": module temporaire". A no-break space (U+00A0, U+202F) keeps them together.
  const plainSpaceBefore = / [:;!?%»]|« /;
  await page.goto(SITE);
  const site = await readI18n(page);
  await page.goto('/demo/index.html');
  const demo = await page.evaluate(() => text.fr); // eslint-disable-line no-undef
  let spaced = 0;
  for (const [where, table] of [['site', site.fr], ['demo', demo]]) {
    for (const [key, value] of Object.entries(table)) {
      expect(String(value), `${where} fr.${key}`).not.toMatch(plainSpaceBefore);
      spaced += (String(value).match(/[\u00A0\u202F][:;!?%]/g) || []).length;
    }
  }
  // The French copy does use these marks, so the check above had something to look at.
  expect(spaced).toBeGreaterThan(10);
});

test('French punctuation stays on the line of the word before it at 320 px', async ({ browser }) => {
  // What the review saw: the Browser download note wrapped before ": module temporaire".
  const context = await browser.newContext({
    viewport: { width: 320, height: 800 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();
  await page.goto(`${SITE}?lang=fr`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  const starts = await page.evaluate(() => {
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || !el.getClientRects().length || !/[:;!?]/.test(node.data)) continue;
      // Find each line's first character: a character whose box sits lower than the one before it.
      const range = document.createRange();
      let lastTop = null;
      for (let i = 0; i < node.data.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getClientRects()[0];
        if (!box || !box.width) continue;
        if (lastTop !== null && box.top > lastTop + 2 && /[:;!?]/.test(node.data[i])) found.push(node.data.slice(Math.max(0, i - 20), i + 20));
        lastTop = box.top;
      }
    }
    return found;
  });
  expect(starts).toEqual([]);
  await context.close();
});

test('an open question switches language with the page (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  await page.click('[data-open="videos"]');
  await expect(page.locator('#bubbleBackBtn')).toBeVisible();
  const before = await page.textContent('#petBubbleText');
  const i18n = await readI18n(page);
  await setLang(page, 'es');
  await expect(page.locator('#petBubbleText')).not.toHaveText(before);
  await expect(page.locator('#bubbleBackBtn')).toHaveText(i18n.es.takeBack);
  // Coming back to the first language, it says what it had said.
  await setLang(page, 'en');
  await expect(page.locator('#petBubbleText')).toHaveText(before);
});

test('what the pet says has every value filled in, in every language', async ({ page }) => {
  await page.goto(SITE);
  const voice = await page.evaluate(() => FIRST_VOICE); // eslint-disable-line no-undef
  const known = { distracted: ['task', 'target', 'leftMin'], breakOver: ['task', 'target', 'leftMin'], done: ['task', 'goalMin'], start: ['task', 'minutes'], blocked: ['target', 'task'] };
  for (const lang of LANGS) {
    for (const [moment, lines] of Object.entries(voice[lang])) {
      expect(lines.length, `${lang} ${moment}`).toBeGreaterThan(0);
      for (const line of lines) for (const [, value] of line.matchAll(/\{(\w+)\}/g)) expect(known[moment] ?? [], `${lang} ${moment}: ${line}`).toContain(value);
    }
  }
});

test('privacy links open the Spanish section for Spanish readers, demo links carry the language (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  await setLang(page, 'es');
  for (const href of await page.$$eval('a[data-privacy-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe('privacy.html#es');
  for (const href of await page.$$eval('a[data-demo-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe('../demo/index.html?lang=es');
  await setLang(page, 'fr');
  for (const href of await page.$$eval('a[data-privacy-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe('privacy.html');
});
