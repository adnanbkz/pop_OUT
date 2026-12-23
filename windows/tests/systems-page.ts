// A page with just enough of a browser for the main window to run in a test: elements to make, find and
// press. It draws nothing. Import it before anything from src/ui.
type Listener = (e: unknown) => void;

const camel = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

class Text {
  parent: Element | null = null;
  readonly textContent: string;
  constructor(text: string) {
    this.textContent = text;
  }
}

export class Element {
  [key: string]: unknown;
  parent: Element | null = null;
  children: Array<Element | Text> = [];
  className = '';
  scrollTop = 0;
  value = '';
  readonly tag: string;
  readonly attributes: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly style = { setProperty() {} } as Record<string, unknown>;
  readonly classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, on: boolean) => {
      const others = this.className.split(' ').filter((c) => c && c !== name);
      this.className = (on ? [...others, name] : others).join(' ');
    },
  };

  constructor(tag: string) {
    this.tag = tag;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
    if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = value;
  }
  appendChild(child: Element | Text): void {
    child.parent?.children.splice(child.parent.children.indexOf(child), 1);
    child.parent = this;
    this.children.push(child);
  }
  append(...all: Array<Element | Text | string>): void {
    for (const c of all) this.appendChild(typeof c === 'string' ? new Text(c) : c);
  }
  replaceChildren(...all: Array<Element | Text>): void {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this.append(...all);
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  get isConnected(): boolean {
    return this === body || Boolean(this.parent?.isConnected);
  }
  get textContent(): string {
    return this.children.map((c) => c.textContent).join('');
  }
  set textContent(text: string) {
    this.replaceChildren(new Text(text));
  }
  /** This one and everything inside. */
  *all(): Generator<Element> {
    yield this;
    for (const c of this.children) if (c instanceof Element) yield* c.all();
  }
  contains(el: Element): boolean {
    return [...this.all()].includes(el);
  }
  /** `#id`, `[data-x]` or `[data-x="value"]`: what the app looks for. */
  querySelectorAll(selector: string): Element[] {
    const [, id, name, value] = /^(?:#([\w-]+)|\[data-([\w-]+)(?:="(.*)")?\])$/.exec(selector) ?? [];
    if (!id && !name) throw new Error(`this page cannot look for ${selector}`);
    return [...this.all()].filter((el) =>
      el !== this && (id ? el.id === id : value === undefined ? camel(name) in el.dataset : el.dataset[camel(name)] === value),
    );
  }
  querySelector(selector: string): Element | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  addEventListener(): void {}
  focus(): void {}
  showModal(): void {}
  close(): void {
    (this.onclose as (() => void) | undefined)?.();
  }
}

export const body = new Element('body');
const listeners = new Map<string, Listener[]>();
const listen = (event: string, cb: Listener) => void listeners.set(event, [...(listeners.get(event) ?? []), cb]);
/** Something happens to the page: a key, say. */
export const happens = (event: string, detail: object) => listeners.get(event)?.forEach((cb) => cb({ preventDefault() {}, ...detail }));

const document = {
  body,
  documentElement: new Element('html'),
  activeElement: null,
  // Nobody looks at it, so no clock runs once a second.
  hidden: true,
  hasFocus: () => false,
  createElement: (tag: string) => new Element(tag),
  createTextNode: (text: string) => new Text(text),
  getElementById: (id: string) => body.querySelector(`#${id}`),
  querySelector: (selector: string) => body.querySelector(selector),
  addEventListener: listen,
};
Object.assign(globalThis, {
  window: globalThis,
  document,
  HTMLElement: Element,
  CSS: { escape: (text: string) => text },
  addEventListener: listen,
  matchMedia: () => ({ matches: false, addEventListener() {} }),
});

for (const id of ['bar', 'strips', 'view', 'app']) {
  const el = new Element('div');
  el.id = id;
  body.append(el);
}

/** Everything somebody could read or hear in `el`, one piece after another. */
export function words(el: Element): string[] {
  return [...el.all()].flatMap((e) => [
    ...e.children.filter((c) => c instanceof Text).map((c) => c.textContent),
    ...[e.title, e.placeholder, e.attributes['aria-label']].filter((w): w is string => typeof w === 'string'),
  ]);
}
