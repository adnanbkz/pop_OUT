// The built Chrome extension (dist/chrome) in a real headless Chromium, for the tests of this folder.
// Run them with `npm run test:e2e` (first time: `npx playwright install chromium`). One file at a
// time, so there is only ever one browser open.
//
// No network: every web page is a tiny fake page served by Playwright itself.
// Traps this avoids:
// - The Settings tab that opens on install can interrupt the first navigation, so we wait for it.
// - Chromium reports the real computer's idle state, so a machine nobody is touching would read
//   as "Away". We stub the check in the background.
// - The background sleeps when it has nothing to do, so the tests read the session from an
//   extension page instead of waiting on the background.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext, type Page, type Worker } from 'playwright';

const EXT = fileURLToPath(new URL('../dist/chrome', import.meta.url));
export const GITHUB = 'https://github.com/adnanbkz/pop_OUT';
export const YOUTUBE = 'https://www.youtube.com/watch?v=1';
/** A page that forbids everything from outside, like some banking sites: the pet must still be drawn. */
export const STRICT = 'https://strict.example/';
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The local date n days ago, as the diary writes it. */
export const dayBefore = (n: number) => {
  const d = new Date(Date.now() - n * 86_400_000);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
};
/** What ui/dom.ts writes on every control, so the keyboard finds it again after a redraw. */
export const k = (name: string) => `[data-k="${name}"]`;

/** Poll until `check` passes or the time runs out (the browser works on its own schedule). */
export async function waitFor<T>(what: string, read: () => Promise<T>, check: (v: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();
  while (!check(value)) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}: ${JSON.stringify(value)}`);
    await sleep(150);
    value = await read();
  }
  return value;
}

export interface AxNode {
  role: string;
  name: string;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Browser {
  ctx: BrowserContext;
  id: string;
  /** An extension page kept in a background tab, used to read the extension's state. */
  probe: Page;
  /** Errors of any page, ours or the fake ones. */
  errors: string[];
  open(url: string): Promise<Page>;
  popup(): Promise<Page>;
  settings(view?: string): Promise<Page>;
  state(): Promise<{ session: any; settings: any; store: Record<string, any>; badge: string; alarms: string[] }>;
  set(values: Record<string, unknown>): Promise<void>;
  /** Forget everything and start as after closing the welcome. */
  clean(values?: Record<string, unknown>): Promise<void>;
  send(cmd: Record<string, unknown>): Promise<{ ok?: boolean }>;
  /** Ring the reminder now instead of after the 30 s a browser alarm needs. */
  nudgeNow(): Promise<void>;
  /** The same for the question of a pause, instead of after 15 minutes. */
  remindNow(): Promise<void>;
  bubbleOn(page: Page): Promise<void>;
  bubbleGone(page: Page): Promise<void>;
  /** What the keyboard shortcut does (the browser's own key handling can't be driven from a test). */
  focusPet(): Promise<void>;
  close(): Promise<void>;
}

/** The page's accessibility tree, as a screen reader gets it (closed shadow roots included). */
export async function axNodes(page: Page): Promise<AxNode[]> {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as {
    nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
  };
  await cdp.detach();
  return nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value ?? '', name: n.name?.value ?? '' }));
}

export const buttonsOf = async (page: Page) => (await axNodes(page)).filter((n) => n.role === 'button').map((n) => n.name);

/** Where the parts of the bubble are, by class or tag (its shadow root is closed, so through CDP). */
export async function bubbleBoxes(page: Page): Promise<Record<string, Rect[]>> {
  type DomNode = { nodeId: number; localName?: string; attributes?: string[]; children?: DomNode[]; shadowRoots?: DomNode[]; contentDocument?: DomNode };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  const { root } = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: DomNode };
  const kids = (n: DomNode) => [...(n.children ?? []), ...(n.shadowRoots ?? []), ...(n.contentDocument ? [n.contentDocument] : [])];
  const find = (n: DomNode): DomNode | undefined => (n.localName === 'pop-out-pet' ? n : kids(n).map(find).find(Boolean));
  const host = find(root);
  assert.ok(host, 'the bubble is on the page');
  const boxes: Record<string, Rect[]> = {};
  const walk = async (n: DomNode): Promise<void> => {
    const a = n.attributes ?? [];
    const at = a.indexOf('class');
    const box = (await cdp.send('DOM.getBoxModel', { nodeId: n.nodeId }).catch(() => null)) as { model: { border: number[] } } | null;
    if (box && n.localName) {
      const [left, top, , , right, bottom] = box.model.border;
      for (const name of new Set([n.localName, ...(at >= 0 ? a[at + 1].split(' ') : [])])) {
        if (name) (boxes[name] ??= []).push({ left, top, right, bottom });
      }
    }
    for (const kid of kids(n)) await walk(kid);
  };
  await walk(host);
  await cdp.detach();
  return boxes;
}

export async function startBrowser(options: { colorScheme?: 'light' | 'dark'; reducedMotion?: 'reduce'; locale?: string } = {}): Promise<Browser> {
  const profile = mkdtempSync(join(tmpdir(), 'pop-out-e2e-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1200, height: 800 },
    locale: 'en-US',
    ...options,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const errors: string[] = [];
  await ctx.route(/^https?:\/\//, (route) => {
    const { hostname, href } = new URL(route.request().url());
    if (!/(^|\.)(github\.com|youtube\.com|google\.com|example)$/.test(hostname)) return route.abort(); // nothing else, ever
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      headers: href.startsWith(STRICT) ? { 'content-security-policy': "default-src 'none'" } : {},
      body: `<!doctype html><title>${hostname}</title><h1>${hostname}</h1><p>A page</p>`,
    });
  });

  const stubIdle = (sw: Worker) =>
    sw.evaluate(() => {
      chrome.idle.queryState = async () => 'active';
    });
  ctx.on('serviceworker', (sw) => void stubIdle(sw).catch(() => {}));
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  await stubIdle(sw);
  const id = new URL(sw.url()).host;
  const base = `chrome-extension://${id}`;

  const open = async (url: string) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
    await page.goto(url);
    return page;
  };
  // Wait for the Settings tab opened on install, then close it.
  const opened = await waitFor('the install tab', async () => ctx.pages().find((p) => p.url().startsWith(`${base}/options/`)), Boolean);
  await opened!.close();
  const probe = await open(`${base}/icons/icon-16.png`);

  const ring = (alarm: string) =>
    ctx.serviceWorkers()[0].evaluate((name) => {
      const event = chrome.alarms.onAlarm as unknown as { dispatch(alarm: { name: string; scheduledTime: number }): void };
      event.dispatch({ name, scheduledTime: Date.now() });
    }, alarm);

  const browser: Browser = {
    ctx,
    id,
    probe,
    errors,
    open,
    popup: async () => {
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`popup: ${e.message}`));
      await page.setViewportSize({ width: 380, height: 600 });
      await page.goto(`${base}/popup/popup.html`);
      await page.waitForSelector('#tabs button');
      return page;
    },
    settings: async (view = 'pets') => {
      const page = await open(`${base}/options/options.html#${view}`);
      await page.waitForSelector('.tab');
      return page;
    },
    state: () =>
      probe.evaluate(async () => {
        const store = await chrome.storage.local.get(null);
        return {
          store,
          session: (store.session as object) ?? null,
          settings: (store.settings as object) ?? null,
          badge: await chrome.action.getBadgeText({}),
          alarms: (await chrome.alarms.getAll()).map((a) => a.name).sort(),
        };
      }),
    set: (values) => probe.evaluate((v) => chrome.storage.local.set(v), values),
    clean: async (values = {}) => {
      await probe.evaluate(async (v) => {
        await chrome.runtime.sendMessage({ type: 'stop' });
        await chrome.storage.local.clear();
        await chrome.storage.local.set({ welcomed: true, incognitoTipHidden: true, ...v });
      }, values);
    },
    send: (cmd) => probe.evaluate((c) => chrome.runtime.sendMessage(c), cmd),
    remindNow: async () => {
      await probe.evaluate(async () => {
        const { session } = (await chrome.storage.local.get('session')) as { session: object };
        await chrome.storage.local.set({ session: { ...session, remindAt: Date.now() } });
      });
      await ring('pause-reminder');
    },
    nudgeNow: async () => {
      await probe.evaluate(async () => {
        // As if the time before it had gone by: the rules look at how long it was, not only at the alarm.
        const { session } = (await chrome.storage.local.get('session')) as { session: { since: number } };
        const past = { since: session.since - 60_000, nudgedAt: 0, nudgeAt: Date.now() };
        await chrome.storage.local.set({ session: { ...session, ...past } });
      });
      await ring('nudge');
    },
    bubbleOn: async (page) => {
      await waitFor('the pet', () => page.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
      await sleep(900); // it comes in, the spoken text goes in just after, and half a second later it can be answered
    },
    bubbleGone: async (page) => {
      await waitFor('the bubble to close', () => page.evaluate(() => !document.querySelector('pop-out-pet')), Boolean);
    },
    focusPet: () =>
      ctx.serviceWorkers()[0].evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        await chrome.tabs.sendMessage(tab.id!, { type: 'focus-pet' });
      }),
    close: async () => {
      await ctx.close();
      rmSync(profile, { recursive: true, force: true });
    },
  };
  return browser;
}

/** Inputs without a name, which a screen reader reads as just "edit". */
export const unnamed = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>('input, select, textarea, button, a')]
      .filter((el) => !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.textContent?.trim())
      .map((el) => el.outerHTML.slice(0, 120)),
  );

/** Browsers show at most 600 px of the popup: what matters must be in sight without scrolling. */
export const popupFits = async (popup: Page, what: string) =>
  assert.ok((await popup.evaluate(() => document.documentElement.scrollHeight)) <= 600, `${what} fits in the popup`);

/** What sticks out of the page to the sides, or is cut inside its own button. */
export const tooWide = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const out = root.scrollWidth > root.clientWidth ? [`page ${root.scrollWidth} > ${root.clientWidth}`] : [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a, h1, h2, label')) {
      const box = el.getBoundingClientRect();
      if (!box.width || el.closest('.sr') || el.matches('.sr')) continue;
      if (box.left < -1 || box.right > root.clientWidth + 1 || (el.matches('button') && el.scrollWidth > el.clientWidth + 1)) {
        out.push(`${el.tagName} ${el.textContent?.trim().slice(0, 40)} [${Math.round(box.left)}, ${Math.round(box.right)}] ${el.scrollWidth}/${el.clientWidth}`);
      }
    }
    return out;
  });
