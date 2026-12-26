// Small helpers to build the page. No framework: a view is a function that makes elements.

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Child = Node | string | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/**
 * h('button.btn.main', { onclick }, 'Start') makes an element. Properties go in as they are,
 * attributes (with a dash, or role) as text, and null or false leaves one out.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K | `${K}.${string}`,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name) as HTMLElementTagNameMap[K];
  if (classes.length) el.className = classes.join(' ');
  if (name === 'button') (el as unknown as HTMLButtonElement).type = 'button';
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) continue;
    if (key === 'style') el.setAttribute('style', String(value));
    else if (key.includes('-') || key === 'role' || key === 'list' || key === 'for') el.setAttribute(key, String(value));
    else (el as Record<string, unknown>)[key] = value;
  }
  add(el, children);
  return el;
}

function add(el: Node, children: Child[]): void {
  for (const c of children) {
    if (Array.isArray(c)) add(el, c);
    else if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
}

/** What was typed in a number field, also with Arabic or Persian digits, or the wide ones of a Chinese keyboard. */
export const typedNumber = (text: string): number =>
  Number(text.normalize('NFKC').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15)));

/** A number field as wide as its number, so what follows it ("min") stays beside it. */
export const fitDigits = (input: HTMLInputElement): void => void (input.style.width = `calc(${Math.max(1, input.value.length)}ch + 4px)`);

/** Drawings of art/icons.png, in the order crates/popout-pets/src/icon.rs puts them. */
const ICONS = [
  'home', 'paw', 'shield', 'diary', 'gear', 'play', 'pause', 'stop', 'cup', 'check', 'close', 'minus',
  'plus', 'small', 'large', 'search', 'sound', 'quiet', 'lock', 'bell', 'trash', 'pencil', 'back', 'next',
  'heart', 'star', 'flame', 'moon', 'sun', 'app', 'globe', 'clock', 'info', 'warn', 'menu', 'tree',
] as const;
export type IconName = (typeof ICONS)[number];

/** A picture made of squares. It is always beside words or on a button with a name, so nobody reads it out. */
export function icon(name: IconName, big = false): HTMLElement {
  return h(big ? 'span.i.big' : 'span.i', { style: `--n:${ICONS.indexOf(name)}`, 'aria-hidden': 'true' });
}

/**
 * Puts new content in a view without losing the keyboard: whatever had the focus gets it back if
 * its `data-k` is still there, and the scroll stays where it was.
 */
export function swap(box: HTMLElement, ...children: Child[]): void {
  const active = document.activeElement as HTMLInputElement | null;
  const key = active && box.contains(active) ? active.dataset.k : undefined;
  const { scrollTop } = box;
  const scrolled = [...box.querySelectorAll<HTMLElement>('[data-scroll]')].map((el) => [el.dataset.scroll, el.scrollTop] as const);
  box.replaceChildren();
  add(box, children);
  box.scrollTop = scrollTop;
  for (const [name, top] of scrolled) {
    const el = box.querySelector<HTMLElement>(`[data-scroll="${name}"]`);
    if (el) el.scrollTop = top;
  }
  if (key) box.querySelector<HTMLElement>(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

/** What tells a button from the one that comes up in its place: Pause and Carry on have the same `data-k`. */
function nameOf(target: EventTarget | null): string {
  const el = (target as Element | null)?.closest?.('label, button, a, select, input, textarea') as HTMLElement | null;
  if (!el) return '';
  const control = (el as HTMLLabelElement).control ?? el;
  // A box is the same one also when the words beside it change with it.
  if (control.dataset.k && control.matches('input, select, textarea')) return control.dataset.k;
  return [el.dataset.k, el.getAttribute('aria-label'), el.textContent].join(' ');
}

/**
 * Many people click twice without thinking, and the second click falls on whatever has come up under the
 * mouse meanwhile, which nobody has read: after Start, on the button of the break. That one does not count.
 * The same button can be clicked as fast as anybody likes. Once per page.
 */
export function ignoreSecondClicks(): void {
  let last = '';
  document.addEventListener('click', (e) => {
    // The first, second... click of a quick row in the same place. 0: the keyboard, which is in nobody's way.
    if (!e.detail) return;
    const name = nameOf(e.target);
    if (e.detail > 1 && name !== last) {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else last = name;
  }, true);
}

// ---------- Pieces every view uses ----------

type Click = (e: MouseEvent) => void;

export function button(cls: string, label: Child, onclick: Click, props: Props = {}): HTMLButtonElement {
  return h(`button.btn${cls ? `.${cls.split(' ').join('.')}` : ''}`, { onclick, ...props }, label);
}

export function iconButton(name: IconName, label: string, onclick: Click, cls = 'tiny', props: Props = {}): HTMLButtonElement {
  return button(`icon ${cls}`, icon(name), onclick, { 'aria-label': label, title: label, ...props });
}

export interface Choice<T> {
  value: T;
  label: string;
}

/** One of several, as buttons that stay pressed. */
export function chips<T extends string | number>(
  name: string,
  choices: Array<Choice<T>>,
  current: T,
  pick: (value: T) => void,
): HTMLElement {
  return h(
    'div.row.wrap.chips',
    { role: 'group', 'aria-label': name },
    choices.map((c) =>
      h('button.chip', { 'aria-pressed': c.value === current, 'data-k': `${name}:${c.value}`, onclick: () => pick(c.value) }, c.label),
    ),
  );
}

/** On or off. A real checkbox, so the keyboard and screen readers know what it is. */
export function toggle(key: string, on: boolean, change: (on: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox', checked: on, role: 'switch', 'data-k': key, onchange: () => change(input.checked) });
  return h('span.switch', {}, input, h('i'));
}

/** A number with a smaller and a bigger button. */
export function stepper(
  key: string,
  value: number,
  { min, max, step, show, less, more }: { min: number; max: number; step: number; show: string; less: string; more: string },
  change: (value: number) => void,
): HTMLElement {
  const to = (dir: 1 | -1) => () => change(Math.max(min, Math.min(max, value + dir * step)));
  return h(
    'span.row.stepper',
    {},
    iconButton('minus', less, to(-1), 'tiny', { disabled: value <= min, 'data-k': `${key}-` }),
    h('output.num', { 'aria-live': 'polite' }, show),
    iconButton('plus', more, to(1), 'tiny', { disabled: value >= max, 'data-k': `${key}+` }),
  );
}

/** A row of a settings page: what it is, a line that explains it, and its control. */
export function line(title: string, hint: string | null, control: Child, first: Child = null): HTMLElement {
  const tag = control instanceof HTMLElement && control.classList.contains('switch') ? 'label' : 'div';
  return h(`${tag}.line` as 'div', {}, first, h('span.grow', {}, h('b', {}, title), hint && h('span.small.muted', {}, hint)), control);
}

/** A window in front of everything (the browser's own dialog: Esc closes it and the focus comes back). */
export function openDialog(title: string, closeLabel: string, ...body: Child[]): HTMLDialogElement {
  const box = h(
    'dialog.box.raised',
    { 'aria-label': title, onclose: () => box.remove() },
    h('div.row', {}, h('h2.grow', {}, title), iconButton('close', closeLabel, () => box.close())),
    body,
  );
  // A click on the dark part around it.
  box.addEventListener('click', (e) => {
    if (e.target === box) box.close();
  });
  document.body.append(box);
  box.showModal();
  return box;
}

/** Asks before something that cannot be undone. The safe answer has the focus. */
export function askFirst(texts: { title: string; text: string; yes: string; no: string }, run: () => void): void {
  const box = openDialog(
    texts.title,
    texts.no,
    h('p', {}, texts.text),
    h(
      'div.row.wrap',
      {},
      button('main', texts.no, () => box.close(), { autofocus: true }),
      button('stop', texts.yes, () => {
        box.close();
        run();
      }),
    ),
  );
}

/** Draws the view on screen. Its class says which kind of page it is. */
export function show(cls: string, ...children: Child[]): void {
  const view = $('view');
  if (view.className !== cls) view.scrollTop = 0;
  view.className = cls;
  swap(view, children);
}
