// The main window from its first line: ui/app.ts as it is, with its own files read from the disk, a
// made-up Windows that writes down what it is asked, and just enough of a page to draw on. No browser,
// so what is tested here is what the window does and says, not how it looks.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { TestContext } from 'node:test';
import type { ActiveWindow, PersistedState, Session } from '../src/shared/types.ts';
import { resetForNewSession } from './core.ts';

// ---------- A page ----------

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

class Text {
  parent: El | null = null;
  textContent: string;
  constructor(text: string) {
    this.textContent = text;
  }
}

export class El {
  [prop: string]: any;
  parent: El | null = null;
  children: Array<El | Text> = [];
  attributes: Record<string, string> = {};
  className = '';
  scrollTop = 0;
  value = '';
  style: Record<string, any> = { setProperty: () => {} };
  tag: string;
  dataset = new Proxy({} as Record<string, string | undefined>, {
    get: (_, key) => this.attributes[`data-${kebab(String(key))}`],
    set: (_, key, value) => Boolean((this.attributes[`data-${kebab(String(key))}`] = String(value))) || true,
  });
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, on: boolean) => {
      const others = this.className.split(' ').filter((c) => c && c !== name);
      this.className = (on ? [...others, name] : others).join(' ');
    },
  };
  constructor(tag: string) {
    this.tag = tag;
  }
  get textContent(): string {
    return this.children.map((c) => c.textContent).join('');
  }
  set textContent(text: string) {
    this.replaceChildren(new Text(text));
  }
  get isConnected(): boolean {
    return this === page.root || (this.parent?.isConnected ?? false);
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
  appendChild(child: El | Text) {
    child.parent?.children.splice(child.parent.children.indexOf(child), 1);
    child.parent = this;
    this.children.push(child);
  }
  append(...children: El[]) {
    children.forEach((c) => this.appendChild(c));
  }
  replaceChildren(...children: Array<El | Text>) {
    this.children.forEach((c) => (c.parent = null));
    this.children = [];
    children.forEach((c) => this.appendChild(c));
  }
  remove() {
    this.parent?.replaceChildren(...this.parent.children.filter((c) => c !== this));
  }
  contains(other: El | null): boolean {
    return other !== null && (other === this || this.contains(other.parent) || this.all().includes(other));
  }
  all(): El[] {
    return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all()] : []));
  }
  /** One simple selector: #id, .class, a tag, [data-k] or [data-k="value"]. */
  matches(selector: string): boolean {
    const [, name, value] = /^\[([\w-]+)(?:="(.*)")?\]$/.exec(selector) ?? [];
    if (name) return value === undefined ? name in this.attributes : this.attributes[name] === value;
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    return selector.startsWith('.') ? this.classList.contains(selector.slice(1)) : this.tag === selector;
  }
  querySelectorAll(selector: string): El[] {
    return this.all().filter((el) => el.matches(selector));
  }
  querySelector(selector: string): El | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  focus() {
    page.active = this;
  }
  click() {
    this.onclick?.({});
  }
  addEventListener() {}
  /** What is in it, or it itself, up the tree: `selector` is a list with commas, like the browser's. */
  closest(selector: string): El | null {
    return selector.split(',').some((one) => this.matches(one.trim())) ? this : (this.parent?.closest(selector) ?? null);
  }
  showModal() {}
  close() {
    this.onclose?.();
  }
}

const page = { root: new El('html'), active: null as El | null, listeners: new Map<string, Array<(e: object) => void>>() };

const doc = {
  hidden: false,
  hasFocus: () => !doc.hidden,
  createElement: (tag: string) => new El(tag),
  createTextNode: (text: string) => new Text(text),
  getElementById: (id: string) => page.root.querySelector(`#${id}`),
  querySelector: (selector: string) => page.root.querySelector(selector),
  addEventListener: (type: string, then: (e: object) => void) =>
    void page.listeners.set(type, [...(page.listeners.get(type) ?? []), then]),
  get activeElement() {
    return page.active;
  },
  get documentElement() {
    return page.root;
  },
  get body() {
    return page.root;
  },
};

function emptyPage(): void {
  page.root = new El('html');
  page.active = null;
  page.listeners.clear();
  doc.hidden = false;
  // What index.html has.
  for (const id of ['app', 'bar', 'strips', 'view']) {
    const el = Object.assign(new El('div'), { id });
    (id === 'app' ? page.root : (doc.getElementById('app') as El)).appendChild(el);
  }
}

// ---------- Windows ----------

export const code: ActiveWindow = { processName: 'Code.exe', windowTitle: 'main.rs - Visual Studio Code', exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 };
const noShield = { osActive: false, domainsCount: 0, ipsCount: 0, domains: [], ips: [], expiresAtMs: null, staleRecovery: false, isElevated: false };

type Answers = Record<string, (args: any) => unknown>;

/** What Windows was asked, in order, and how it answers. */
export const os = { asked: [] as Array<[string, any]>, answers: {} as Answers };
export const asked = (command: string) => os.asked.filter(([name]) => name === command).map(([, args]) => args);

let bubbles = 0;
const usual: Answers = {
  get_active_window: () => code,
  show_overlay: () => (bubbles += 1),
  show_toast: () => true,
  is_user_busy: () => false,
  launched_at_login: () => false,
  stayed_hidden: () => false,
  get_autostart: () => false,
  list_running_apps: () => [],
  set_hotkeys: () => [],
  get_shield_status: () => noShield,
  apply_os_shield: ({ plan }) => ({ ok: true, cancelled: false, message: '', status: { ...noShield, osActive: true, domains: plan.domains, ips: plan.ips } }),
  clear_os_shield: () => ({ ok: true, cancelled: false, message: '', status: noShield }),
};

const callbacks: Array<(e: object) => void> = [];
const heard = new Map<string, (e: object) => void>();

const files: Record<string, string> = { 'popout.wasm': 'crates/popout-wasm/popout.wasm', 'art/pets.json': 'pets/atlas/pets.json', 'art/heads.json': 'pets/wardrobe/heads.json' };

Object.assign(globalThis, {
  window: globalThis,
  document: doc,
  HTMLElement: El,
  CSS: { escape: (text: string) => text },
  devicePixelRatio: 1,
  matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  addEventListener: doc.addEventListener,
  fetch: async (path: string) => new Response(readFileSync(new URL(`../../${files[path] ?? `pets/${path}`}`, import.meta.url))),
  __TAURI_INTERNALS__: {
    transformCallback: (then: (e: object) => void) => callbacks.push(then) - 1,
    invoke: async (command: string, args: any) => {
      if (command === 'plugin:event|listen') return void heard.set(args.event, callbacks[args.handler]);
      os.asked.push([command, args]);
      return (os.answers[command] ?? usual[command] ?? (() => null))(args);
    },
  },
});

// ---------- Opening it ----------

/** The app starts when its first file is read, and a file is read once: each start gets files of its own. */
let starts = 0;
registerHooks({
  resolve(name, from, next) {
    const found = next(name, from);
    const start = /\?start=\d+$/.exec(from.parentURL ?? '')?.[0];
    return start && found.url.startsWith('file:') && !found.url.includes('/node_modules/') ? { ...found, url: found.url + start } : found;
  },
});

const turn = () => new Promise(setImmediate);

/** Lets everything already under way finish. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await turn();
}

/** Something Rust says. */
export async function tell(event: string, payload: unknown = null): Promise<void> {
  heard.get(event)?.({ event, id: 0, payload });
  await settle();
}

export interface Saved {
  now: number;
  state: PersistedState;
  session?: Session;
  answers?: Answers;
}

/** Opens pop_OUT with what the last run left on the disk, and waits until it has started. */
export async function openPage(t: TestContext, { now, state, session, answers = {} }: Saved) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now });
  emptyPage();
  heard.clear();
  resetForNewSession();
  os.asked = [];
  os.answers = {
    load_state: () => ({ json: JSON.stringify(state), recovery: null }),
    load_session: () => (session ? JSON.stringify(session) : null),
    ...answers,
  };
  const start = `?start=${(starts += 1)}`;
  await import(`../src/ui/app.ts${start}`);
  // The last thing it does is ask whether Windows started it. A start that breaks never gets there.
  const limit = performance.now() + 3000;
  while (!asked('launched_at_login').length && performance.now() < limit) await turn();
  await settle();
  const [{ app }, session_] = await Promise.all([
    import(`../src/ui/app-state.ts${start}`) as Promise<typeof import('../src/ui/app-state.ts')>,
    import(`../src/ui/session.ts${start}`) as Promise<typeof import('../src/ui/session.ts')>,
  ]);
  return {
    app,
    ...session_,
    /** Another file of this same start. */
    part: (name: string) => import(`../src/ui/${name}.ts${start}`),
    /** Everything the page says inside `selector`. */
    text: (selector: string) => page.root.querySelector(selector)?.textContent ?? '',
    find: (selector: string) => page.root.querySelector(selector),
    findAll: (selector: string) => page.root.querySelectorAll(selector),
    async click(key: string) {
      const el = page.root.querySelector(`[data-k="${key}"]`);
      if (!el) throw new Error(`nothing to press: ${key}`);
      el.onclick({});
      await settle();
    },
    tell,
    /** Something happens to the page, in what has that key: a press, say. */
    async happens(type: string, key: string | null, detail: object = {}) {
      const target = key === null ? page.root : page.root.querySelector(`[data-k="${key}"]`);
      page.listeners.get(type)?.forEach((then) => then({ target, preventDefault() {}, stopImmediatePropagation() {}, ...detail }));
      await settle();
    },
    async look(hidden: boolean) {
      doc.hidden = hidden;
      page.listeners.get('visibilitychange')?.forEach((then) => then({}));
      await settle();
    },
    async pass(ms: number) {
      for (let left = ms; left > 0; left -= 1000) {
        t.mock.timers.tick(Math.min(left, 1000));
        await settle();
      }
    },
    /** The clock moves on with nothing in between, as when the computer sleeps. */
    jump: (ms: number) => t.mock.timers.setTime(Date.now() + ms),
  };
}
