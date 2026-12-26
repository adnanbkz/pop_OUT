// A small fake of the browser APIs background.ts uses, with a clock the test controls.
//
// bootBackground() bundles the REAL src/background.ts with esbuild and runs it
// against this fake, so tests exercise the same code the browser runs. Time only
// moves when the test says so: advance() is time passing with the computer awake
// (alarms ring on time), sleep() is the computer suspended (alarms ring late, on wake).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PopMessage, TabMessage } from '../../src/shared/types.ts';
import { otherServer } from '../../board-server.mjs';
import { COPIED } from '../../shared-files.mjs';

type Listener = (...args: any[]) => unknown;

export interface FakeEvent {
  addListener(l: Listener): void;
  fire(...args: any[]): unknown[];
  count(): number;
}

function fakeEvent(): FakeEvent {
  const listeners: Listener[] = [];
  return {
    addListener: (l) => void listeners.push(l),
    fire: (...args) => listeners.map((l) => l(...args)),
    count: () => listeners.length,
  };
}

export type OptionalApi = 'idle' | 'notifications' | 'windows' | 'commands';

export interface BootOptions {
  /** Firefox and not Chrome, where they are not the same. */
  firefox?: boolean;
  /** Remove these APIs, like Safari (idle, notifications) or Firefox for Android (windows). */
  missing?: OptionalApi[];
  /** Chrome won't ring an alarm sooner than 30 s after it was set. 0 = like an unpacked extension. */
  minAlarmDelayMs?: number;
  /** Start with this tab open. */
  url?: string;
  /** The browser's preferred languages. English unless a test asks for others. */
  languages?: string[];
  /** The build has a leaderboard, and accounts, at this server (see board-server.mjs). Without it, whatever src/ says. */
  board?: { url: string; key: string; accounts?: boolean };
}

interface Alarm {
  name: string;
  scheduledTime: number;
}

const extensionDir = fileURLToPath(new URL('../../', import.meta.url));

/**
 * The file behind an address of the extension ("ext://art/pets.json"). The pets, their words and the
 * letters are copied from the rest of the repository when it is built, so they are read from there.
 */
export function ownFile(url: string): Buffer {
  const path = url.replace(/^(ext:\/\/|moz-extension:\/\/pop-out)\/?/, '');
  for (const [from, to] of Object.entries(COPIED as Record<string, string>)) {
    if (path === to || path.startsWith(`${to}/`)) return readFileSync(`${extensionDir}../${from}${path.slice(to.length)}`);
  }
  return readFileSync(`${extensionDir}src/${path}`);
}

/** What fetch() gives for the extension's own files, and nothing else. */
export async function fakeFetch(url: string) {
  const bytes = ownFile(url);
  return {
    ok: true,
    json: async () => JSON.parse(bytes.toString('utf8')),
    arrayBuffer: async () => new Uint8Array(bytes).buffer,
  };
}

const bundles = new Map<string, string>();

async function backgroundBundle(board?: BootOptions['board']): Promise<string> {
  const which = board ? JSON.stringify(board) : '';
  const had = bundles.get(which);
  if (had) return had;
  const made = (
    await build({
      entryPoints: [`${extensionDir}src/background.ts`],
      bundle: true,
      format: 'iife',
      write: false,
      logLevel: 'silent',
      plugins: otherServer(which),
    })
  ).outputFiles[0].text;
  bundles.set(which, made);
  return made;
}

/** Bytes one stored item takes, counted like Chrome: the key plus the value written as JSON. */
const itemBytes = (key: string, value: unknown) => Buffer.byteLength(key) + Buffer.byteLength(JSON.stringify(value) ?? '');

export class FakeBrowser {
  now = 1_700_000_000_000;
  store: Record<string, unknown> = {};
  /**
   * Room in storage.local, like Chrome's 10 MB. A write that would go over it fails as a whole
   * (nothing of it is saved), with Chrome's message. Removing never needs room.
   */
  quotaBytes = Infinity;
  alarms = new Map<string, Alarm>();
  /** The active tab. Other open tabs (see openTab) wait in `tabs`. */
  tab = { id: 1, url: 'https://github.com/adnanbkz/pop_OUT', active: true, windowId: 1 };
  tabs = new Map<number, FakeBrowser['tab']>([[1, this.tab]]);
  /** The bubble each tab shows now (one that closes by itself, or by a click, is still here). */
  onPage = new Map<number, PopMessage & { tabId: number; at: number }>();
  windowFocused = true;
  idleState: 'active' | 'idle' | 'locked' = 'active';
  badge = '';
  minAlarmDelayMs = 30_000;
  log = {
    alarmsCreated: [] as { name: string; when: number; at: number }[],
    alarmsCleared: [] as { name: string; at: number }[],
    writes: 0,
    /** Every storage key read, in order. */
    reads: [] as string[],
    /** Every pop-up drawn on a page, with the message it got and when. */
    injected: [] as (PopMessage & { tabId: number; at: number })[],
    notified: [] as string[],
    /** The same ones, with everything they were asked with. */
    notes: [] as object[],
    /** Messages sent to tabs that aren't a pop-up, e.g. the keyboard shortcut. */
    tabMessages: [] as { tabId: number; msg: unknown }[],
    idleIntervals: [] as number[],
    /** The seconds without input that each question about it asked for. */
    idleAsked: [] as number[],
    optionsOpened: 0,
    /** Tabs and windows the background brought to the front. */
    activated: [] as number[],
    focusedWindows: [] as number[],
  };
  /** While set, drawing on a page waits until release() is called, like a slow page. */
  blockInjection = false;
  injectionStarted: Promise<void>;
  #releaseInjection: () => void = () => {};
  #injectionStarted: () => void = () => {};
  chrome: any;

  constructor(opts: BootOptions = {}) {
    if (opts.url) this.tab.url = opts.url;
    if (opts.minAlarmDelayMs !== undefined) this.minAlarmDelayMs = opts.minAlarmDelayMs;
    this.injectionStarted = new Promise<void>((r) => (this.#injectionStarted = r));
    const self = this;
    const storageChanged = fakeEvent();
    this.chrome = {
      storage: {
        onChanged: storageChanged,
        local: {
          async get(keys: string | string[] | null) {
            const out: Record<string, unknown> = {};
            const wanted = keys === null ? Object.keys(self.store) : [keys].flat();
            self.log.reads.push(...wanted);
            for (const k of wanted) if (k in self.store) out[k] = structuredClone(self.store[k]);
            return out;
          },
          async set(obj: Record<string, unknown>) {
            let used = self.bytesInUse();
            for (const [k, v] of Object.entries(obj)) used += itemBytes(k, v) - (k in self.store ? itemBytes(k, self.store[k]) : 0);
            if (used > self.quotaBytes) throw new Error('Resource::kQuotaBytes quota exceeded');
            self.log.writes += 1;
            const changes: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(obj)) {
              changes[k] = { oldValue: self.store[k], newValue: structuredClone(v) };
              self.store[k] = structuredClone(v);
            }
            storageChanged.fire(changes, 'local');
          },
          async remove(keys: string | string[]) {
            self.log.writes += 1;
            const changes: Record<string, unknown> = {};
            for (const k of [keys].flat()) {
              changes[k] = { oldValue: self.store[k] };
              delete self.store[k];
            }
            storageChanged.fire(changes, 'local');
          },
        },
      },
      alarms: {
        async create(name: string, info: { when?: number; delayInMinutes?: number }) {
          const asked = info.when ?? self.now + (info.delayInMinutes ?? 0) * 60_000;
          const scheduledTime = Math.max(asked, self.now + self.minAlarmDelayMs);
          self.alarms.set(name, { name, scheduledTime });
          self.log.alarmsCreated.push({ name, when: asked, at: self.now });
        },
        async clear(name: string) {
          self.log.alarmsCleared.push({ name, at: self.now });
          return self.alarms.delete(name);
        },
        onAlarm: fakeEvent(),
      },
      tabs: {
        query: async () => [{ ...self.tab }],
        sendMessage: async (tabId: number, msg: TabMessage) => {
          if (msg.type === 'pop') {
            const shown = { tabId, at: self.now, ...structuredClone(msg) };
            self.log.injected.push(shown);
            self.onPage.set(tabId, shown);
          } else if (msg.type === 'close-pet') {
            if (self.onPage.get(tabId)?.stamp === msg.stamp) self.onPage.delete(tabId);
          } else self.log.tabMessages.push({ tabId, msg });
        },
        get: async (tabId: number) => {
          const tab = self.tabs.get(tabId);
          if (!tab) throw new Error(`No tab with id: ${tabId}.`);
          return { ...tab };
        },
        update: async (tabId: number, props: { active?: boolean }) => {
          const tab = self.tabs.get(tabId);
          if (!tab) throw new Error(`No tab with id: ${tabId}.`);
          if (props.active) {
            self.log.activated.push(tabId);
            self.tab = tab;
            self.chrome.tabs.onActivated.fire({ tabId });
          }
          return { ...tab };
        },
        onActivated: fakeEvent(),
        onUpdated: fakeEvent(),
      },
      windows: {
        getLastFocused: async () => ({ focused: self.windowFocused }),
        update: async (windowId: number) => void self.log.focusedWindows.push(windowId),
        onFocusChanged: fakeEvent(),
      },
      idle: {
        queryState: async (seconds: number) => {
          self.log.idleAsked.push(seconds);
          return self.idleState;
        },
        setDetectionInterval: (seconds: number) => void self.log.idleIntervals.push(seconds),
        onStateChanged: fakeEvent(),
      },
      scripting: {
        executeScript: () => {
          self.#injectionStarted();
          if (!self.blockInjection) return Promise.resolve();
          return new Promise<void>((r) => (self.#releaseInjection = r));
        },
      },
      commands: {
        onCommand: fakeEvent(),
      },
      notifications: {
        create: (o: { message: string }) => {
          // What Firefox takes (toolkit/components/extensions/schemas/notifications.json). Anything else, and it
          // refuses the whole call.
          const odd = Object.keys(o).find((name) => !/^(type|iconUrl|appIconMaskUrl|title|message|contextMessage|priority|eventTime|buttons|imageUrl|items|progress|isClickable)$/.test(name));
          if (opts.firefox && odd) throw new Error(`Type error for parameter options (Unexpected property "${odd}") for notifications.create.`);
          self.log.notified.push(o.message);
          self.log.notes.push(o);
        },
      },
      action: {
        setBadgeText: async ({ text }: { text: string }) => {
          self.badge = text;
        },
        setBadgeBackgroundColor: async () => {},
      },
      runtime: {
        onMessage: fakeEvent(),
        onStartup: fakeEvent(),
        onInstalled: fakeEvent(),
        getManifest: () => ({ manifest_version: 3 }),
        getURL: (p: string) => (opts.firefox ? `moz-extension://pop-out/${p}` : `ext://${p}`),
        openOptionsPage: async () => {
          self.log.optionsOpened += 1;
        },
      },
    };
    for (const api of opts.missing ?? []) delete this.chrome[api];
  }

  /** The last pop-up drawn on a page, and the words on its buttons. */
  get bubble(): (PopMessage & { tabId: number }) | undefined {
    return this.log.injected.at(-1);
  }
  get answers(): string[] {
    return (this.bubble?.buttons ?? []).map((b) => b.label);
  }

  get session(): any {
    return this.store.session;
  }

  /** What storage.local holds, in bytes, counted like Chrome (see quotaBytes). */
  bytesInUse(): number {
    return Object.entries(this.store).reduce((sum, [k, v]) => sum + itemBytes(k, v), 0);
  }

  /** When an alarm will ring, or undefined if it isn't set. */
  alarm(name: string): number | undefined {
    return this.alarms.get(name)?.scheduledTime;
  }

  release(): void {
    this.#releaseInjection();
  }

  /** Let the background finish everything it started (it only waits on promises). */
  async settle(): Promise<void> {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  }

  /** Send a command like the popup does and wait for the reply. */
  send(cmd: unknown): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => this.chrome.runtime.onMessage.fire(cmd, {}, resolve));
  }

  /** Send a command like the pet's bubble does, from inside the page open in the current tab. */
  sendFromPage(cmd: object, bubble = this.onPage.get(this.tab.id)): Promise<{ ok: boolean; error?: string }> {
    const sender = { tab: { ...this.tab }, url: this.tab.url };
    return new Promise((resolve) => this.chrome.runtime.onMessage.fire({ ...cmd, stamp: bubble?.stamp }, sender, resolve));
  }

  /** Switch the active tab to a URL. */
  async goTo(url: string): Promise<void> {
    this.tab.url = url;
    this.chrome.tabs.onActivated.fire({ tabId: this.tab.id });
    await this.settle();
  }

  /** Open a new tab with this URL and switch to it. Returns its id. */
  async openTab(url: string): Promise<number> {
    const id = Math.max(...this.tabs.keys()) + 1;
    this.tab = { id, url, active: true, windowId: 1 };
    this.tabs.set(id, this.tab);
    this.chrome.tabs.onActivated.fire({ tabId: id });
    await this.settle();
    return id;
  }

  /**
   * The browser quits and starts again with these tabs restored, the last one active. Tab ids start
   * over at 1, like in a real browser, so an id from before may now name an unrelated tab.
   */
  async restart(urls: string[]): Promise<void> {
    this.alarms.clear();
    this.tabs.clear();
    urls.forEach((url, i) => this.tabs.set(i + 1, { id: i + 1, url, active: i === urls.length - 1, windowId: 1 }));
    this.tab = this.tabs.get(urls.length)!;
    this.chrome.runtime.onStartup.fire();
    await this.settle();
  }

  /** Close a tab (not the active one). */
  closeTab(id: number): void {
    this.tabs.delete(id);
  }

  async setWindowFocused(focused: boolean): Promise<void> {
    this.windowFocused = focused;
    this.chrome.windows?.onFocusChanged.fire(focused ? 1 : -1);
    await this.settle();
  }

  async setIdle(state: 'active' | 'idle' | 'locked'): Promise<void> {
    this.idleState = state;
    this.chrome.idle?.onStateChanged.fire(state);
    await this.settle();
  }

  async saveSettings(settings: unknown): Promise<void> {
    await this.chrome.storage.local.set({ settings });
    await this.settle();
  }

  /** Ring every alarm that is due by now, earliest first, the way the browser does. */
  async ringDue(): Promise<string[]> {
    const rung: string[] = [];
    for (;;) {
      const due = [...this.alarms.values()]
        .filter((a) => a.scheduledTime <= this.now)
        .sort((a, b) => a.scheduledTime - b.scheduledTime)[0];
      if (!due) return rung;
      this.alarms.delete(due.name);
      rung.push(due.name);
      this.chrome.alarms.onAlarm.fire({ name: due.name, scheduledTime: due.scheduledTime });
      await this.settle();
    }
  }

  /** Time passes with the computer awake: each alarm rings at its time. */
  async advance(ms: number): Promise<void> {
    const end = this.now + ms;
    for (;;) {
      const next = [...this.alarms.values()].filter((a) => a.scheduledTime <= end).sort((a, b) => a.scheduledTime - b.scheduledTime)[0];
      if (!next) break;
      this.now = Math.max(this.now, next.scheduledTime);
      await this.ringDue();
    }
    this.now = end;
    await this.settle();
  }

  /** The computer is suspended: nothing runs. On wake, missed alarms ring once, late. */
  async sleep(ms: number): Promise<string[]> {
    this.now += ms;
    return this.ringDue();
  }
}

/**
 * Node has a `navigator` of its own that speaks this computer's language, so without this the pet
 * would talk Spanish in the tests of a Spanish PC. Only the languages are replaced: storage.ts
 * needs Node's real navigator.locks.
 */
export function setBrowserLanguages(languages: string[] = ['en-US']): void {
  Object.defineProperties(globalThis.navigator, {
    language: { value: languages[0], configurable: true, enumerable: true },
    languages: { value: languages, configurable: true, enumerable: true },
  });
}

/** Load a fresh copy of the real background script against a new fake browser. */
export async function bootBackground(opts: BootOptions = {}): Promise<FakeBrowser> {
  const code = await backgroundBundle(opts.board);
  const fake = new FakeBrowser(opts);
  const g = globalThis as any;
  g.chrome = fake.chrome;
  setBrowserLanguages(opts.languages);
  g.fetch = fakeFetch;
  Date.now = () => fake.now;
  new Function(code)();
  return fake;
}
