// Injected into the current tab only when the pet needs to pop out.
// It draws inside a closed Shadow DOM so the page's CSS can't break it (and it can't break the
// page). When the bubble closes, it removes itself. Everything it shows comes inside the message:
// it knows no texts, loads no file and asks the page for nothing.
import { PetPlayer } from '../../pets/player.ts';
import { wholePixels } from '../../desktop/src/shared/pixel.ts';
import { base64Bytes, dataUrlBytes } from './shared/files';
import { isRtl } from './shared/langs';
import type { PopButton, PopMessage, TabMessage } from './shared/types';

declare global {
  interface Window {
    __popOutReady?: boolean;
  }
}

// The same shapes as design/retro.css: an outline, a filling and a lip below, in steps of --p.
// LETTERS and every "--" get a name of their own in each bubble (see show). After them only the system's
// letters by their generic name, the one thing that a page can't give another meaning to.
const CSS = `
*, ::before, ::after { box-sizing: border-box; }
.wrap {
  display: flex; flex-direction: column; align-items: flex-end;
  width: min(352px, 100vw - 24px); max-height: calc(100vh - 12px);
  color: var(--text); font: 400 20px/1.2 LETTERS, system-ui, sans-serif; font-synthesis: none;
  text-align: start; overflow-wrap: anywhere;
}
.wrap.system { font-family: system-ui, sans-serif; }
.wrap:hover, .wrap:focus-within { animation: here 1ms; }
@keyframes here {}
.bubble, button { position: relative; isolation: isolate; border: 0; background: none; }
.bubble { --line: var(--ink); --fill: var(--card); --lip: var(--card); --deep: 0px; --shape: var(--l); }
.bubble::before, .bubble::after, button::before, button::after {
  content: ""; position: absolute; inset: 0; z-index: -2; background: var(--line); clip-path: var(--shape); pointer-events: none;
}
.bubble::after, button::after {
  inset: var(--p); z-index: -1; background: linear-gradient(to top, var(--lip) var(--deep), var(--fill) 0);
}
.bubble { width: 100%; min-height: 0; display: flex; margin-bottom: calc(5 * var(--p)); filter: drop-shadow(0 calc(2 * var(--p)) 0 rgb(0 0 0 / .28)); }
.in { flex: 1; min-width: 0; overflow: auto; display: grid; gap: 10px; margin: var(--p); padding: 13px 17px 16px; scrollbar-width: thin; }
.tail { position: absolute; top: calc(100% - var(--p)); inset-inline-end: calc(78px - 4.5 * var(--p)); width: calc(9 * var(--p)); height: calc(5 * var(--p));
  background: var(--ink); clip-path: polygon(0 0, 100% 0, 100% 20%, 88.9% 20%, 88.9% 40%, 77.8% 40%, 77.8% 60%, 66.7% 60%, 66.7% 100%, 33.3% 100%, 33.3% 60%, 22.2% 60%, 22.2% 40%, 11.1% 40%, 11.1% 20%, 0 20%); }
.tail::after { content: ""; position: absolute; inset: 0 var(--p) var(--p); background: var(--card);
  clip-path: polygon(0 0, 100% 0, 100% 25%, 85.7% 25%, 85.7% 50%, 71.4% 50%, 71.4% 75%, 57.1% 75%, 57.1% 100%, 42.9% 100%, 42.9% 75%, 28.6% 75%, 28.6% 50%, 14.3% 50%, 14.3% 25%, 0 25%); }
p { margin: 0; padding-inline-end: 38px; }
.about { font-size: 18px; color: var(--muted); }
.row { display: flex; flex-wrap: wrap; gap: 8px; }
button {
  --line: var(--ink); --fill: var(--raise); --lip: var(--edge); --deep: calc(2 * var(--p)); --shape: var(--m);
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; margin: 0;
  min-height: 44px; padding: 5px 13px 11px; font: inherit; line-height: 1; color: var(--text); cursor: pointer;
}
button:hover { --fill: var(--up); color: var(--onBrand); }
.main { flex: 1 0 100%; min-height: 48px; font-size: 22px; --fill: var(--brand); --lip: var(--lipBrand); color: var(--onBrand); }
.plain, .x { --line: transparent; --fill: transparent; --deep: 0px; padding-block: 8px; }
.plain { top: -3px; }
.plain:hover, .x:hover { --fill: var(--well); color: var(--text); }
button:active { --deep: 0px; padding-block: 10px 6px; }
button:focus-visible { outline: var(--p) solid var(--focus); outline-offset: var(--p); }
.x { position: absolute; top: 6px; inset-inline-end: 6px; width: 44px; padding: 0; }
svg { flex: none; width: calc(8 * var(--p)); height: calc(8 * var(--p)); stroke: currentColor; shape-rendering: crispEdges; }
[dir="rtl"] .back { transform: scaleX(-1); }
.mute .row, .mute .x { display: none; }
.pet { flex: none; margin-inline-end: 6px; cursor: pointer; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-height: 400px) { .pet, .tail { display: none; } .bubble { margin-bottom: 8px; } }
@media (forced-colors: active) { .bubble, button { border: 1px solid; } }
@media (prefers-reduced-motion: no-preference) {
  .pet { animation: up .3s steps(6) both; }
  .bubble { animation: pop .2s .15s steps(3) both; }
  .out > * { animation: up .2s steps(4) reverse both; }
  @keyframes up { from { transform: translateY(60%); opacity: 0; } }
  @keyframes pop { from { transform: translateY(12px); opacity: 0; } }
}
`;

/** Three pictures of pets/atlas/icons.png, as lines of one square. */
const ICONS = {
  back: 'M4 1.5h2M3 2.5h2M2 3.5h2M1 4.5h10M0 5.5h12M0 6.5h12M1 7.5h10M2 8.5h2M3 9.5h2M4 10.5h2',
  play: 'M2 1.5h3M2 2.5h5M2 3.5h7M2 4.5h8M2 5.5h9M2 6.5h9M2 7.5h8M2 8.5h7M2 9.5h5M2 10.5h3',
  close: 'M1 1.5h2m6 0h2M1 2.5h3m4 0h3M2 3.5h3m2 0h3M3 4.5h6M4 5.5h4M4 6.5h4M3 7.5h6M2 8.5h3m2 0h3M1 9.5h3m4 0h3M1 10.5h2m6 0h2',
};

function icon(name: keyof typeof ICONS): SVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', name);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** A rounded corner made of steps: how far each row of squares starts from the side. */
function stepped(rows: number[]): string {
  const corner = rows.flatMap((x, y) => [[x, y], [x, y + 1]]).concat([[0, rows.length]]);
  const at = (n: number, far: boolean) => `calc(${far ? '100% - ' : ''}${n} * var(--p))`;
  const turn = (right: boolean, bottom: boolean) => {
    const points = corner.map(([x, y]) => `${at(x, right)} ${at(y, bottom)}`);
    return right === bottom ? points.reverse() : points;
  };
  return `polygon(${[turn(false, false), turn(true, false), turn(true, true), turn(false, true)].flat().join()})`;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text; // never HTML
  return el;
}

/** The bubble on this page, if there is one. */
interface Shown {
  host: HTMLElement;
  wrap: HTMLElement;
  /** Where the keyboard shortcut goes. */
  first: HTMLButtonElement;
  /** Where the keyboard was before the shortcut moved it to the bubble, to put it back on close. */
  before: HTMLElement | null;
  stamp?: string;
  /** Lets go of the picture, the letters and the timers. */
  release: () => void;
}
let shown: Shown | null = null;

/** What the page has in full screen, or with the keyboard, also when it is a part of a component with an open shadow tree. */
function inner(what: 'fullscreenElement' | 'activeElement'): Element | null {
  let el = document[what];
  while (el?.shadowRoot?.[what]) el = el.shadowRoot[what];
  return el;
}

function close(): void {
  if (!shown) return;
  const { host, wrap, before, release } = shown;
  shown = null;
  // If the keyboard was in the bubble, give it back to where it was, not to the top of the page.
  if (inner('activeElement') === host && before?.isConnected) before.focus();
  release();
  wrap.classList.add('out');
  setTimeout(() => host.remove(), 200);
}

/**
 * The keyboard shortcut (Alt+Shift+J by default, Control+Shift+J on a Mac) jumps to the bubble's
 * buttons. The bubble never takes the focus by itself: it would steal the keys from someone typing
 * on the page.
 */
function focusBubble(): void {
  if (!shown) return;
  const now = inner('activeElement');
  if (now !== shown.host && now instanceof HTMLElement) shown.before = now;
  shown.first.focus();
}

/**
 * Only a real click or key press answers for the person, never a script on the page. And only here:
 * the page could move the bubble to a frame of its own, where nobody sees it.
 */
function onPress(el: HTMLElement, run: () => void): void {
  el.addEventListener('click', (e) => {
    if (e.isTrusted && el.ownerDocument === document) run();
  });
}

// The pet's picture arrives inside the message as a data: URL (see forPage in background.ts).
// Some pages forbid loading such images (a strict "img-src" Content Security Policy), so we turn
// the data into bytes ourselves and draw on a <canvas>: no URL is ever loaded, so the page's rules
// don't apply. The shared player only writes CSS on an element; here that "element" is one that
// draws the asked cell instead, so both apps keep one player.

function petOn(canvas: HTMLCanvasElement, { pet, clip, times }: PopMessage, signal: AbortSignal): void {
  if (!pet) return canvas.remove();
  const { sheet } = pet;
  const ratio = window.devicePixelRatio || 1;
  const size = 48 * Math.max(1, Math.round((innerHeight < 480 ? 2 : 3) * ratio));
  canvas.width = canvas.height = size;
  canvas.style.width = canvas.style.height = `${size / ratio}px`;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.imageSmoothingEnabled = !sheet.pixelated;
  ctx.imageSmoothingQuality = 'high';

  let picture: ImageBitmap | undefined;
  let where = '0% 0%';
  const draw = () => {
    // The page removed the pop-up: stop moving instead of burning CPU.
    if (picture && !canvas.isConnected) return player.stop();
    if (!picture || signal.aborted) return;
    const [x, y] = where.split(' ').map((part) => parseFloat(part) / 100);
    const w = picture.width / sheet.columns;
    const h = picture.height / sheet.rows;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(picture, x * (picture.width - w), y * (picture.height - h), w, h, 0, 0, size, size);
  };
  const style = {
    set backgroundPosition(value: string) {
      where = value;
      draw();
    },
  };
  const player = new PetPlayer({ style } as unknown as HTMLElement);
  const act = (name: string, again: number) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return player.play(pet, name, { still: true });
    player.live(pet, 'idle', 'calm');
    player.play(pet, name, { times: again, back: true });
  };
  onPress(canvas, () => act('pat', 2));
  document.addEventListener('visibilitychange', () => player.hold(document.hidden), { signal });
  signal.addEventListener('abort', () => {
    player.stop();
    picture?.close();
  });
  const { type, bytes } = dataUrlBytes(sheet.url);
  createImageBitmap(new Blob([bytes as BlobPart], { type })).then(
    (bitmap) => {
      if (signal.aborted) return bitmap.close(); // closed or replaced while it was decoding
      picture = bitmap;
      act(clip, times);
    },
    () => canvas.remove(), // a picture that can't be read: the bubble says it alone
  );
}

/** Digits that no page can know beforehand, nor go through one by one. */
const secret = () => crypto.getRandomValues(new Uint32Array(3)).join('');

/**
 * The pixel letters, for as long as the bubble is there. Bytes, so the page's font rules don't apply.
 * Says whether they are still as we put them: the page can find them in its own list, change them, or
 * give the same name to others that draw nothing, or something else.
 */
function letters(font: string, name: string, signal: AbortSignal): () => boolean {
  if (!font) return () => true;
  try {
    const face = new FontFace(name, base64Bytes(font).buffer as ArrayBuffer);
    const drawn = () => {
      const { unicodeRange, featureSettings, ascentOverride, descentOverride, lineGapOverride, sizeAdjust } = face as FontFace & { sizeAdjust?: string };
      return [unicodeRange, featureSettings, ascentOverride, descentOverride, lineGapOverride, sizeAdjust].join();
    };
    const before = drawn();
    document.fonts.add(face);
    signal.addEventListener('abort', () => setTimeout(() => document.fonts.delete(face), 200));
    return () => drawn() === before && [...document.fonts].every((other) => other === face || other.family.toLowerCase() !== name);
  } catch {
    return () => true; // This browser doesn't let extensions add letters to a page: the system's are used.
  }
}

/** Puts a style in, and gives the way to write it. As an object, which no page rule forbids; where that isn't possible, as an element. */
function styleOf(root: ShadowRoot): (css: string) => void {
  try {
    const sheet = new CSSStyleSheet();
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return (css) => sheet.replaceSync(css);
  } catch {
    const el = make('style', '');
    root.append(el);
    return (css) => void (el.textContent = css);
  }
}

/**
 * A box of our own at the corner of the window. Written inside and as important, because the page can
 * write on the element itself: only from in here do our rules win over that too.
 */
const boxAt = (left: boolean, zoom: number) =>
  `:host{${`all:initial;display:block;position:fixed;inset:auto;bottom:0;${left ? 'left' : 'right'}:12px;overflow:visible;zoom:${zoom};unicode-bidi:normal;z-index:2147483647;`.replaceAll(';', '!important;')}}`;

/** On the page, always as big and wherever it can be pressed, for as long as it is there. Says when it has moved or changed. */
function keepInFront(host: HTMLElement, wrap: HTMLElement, box: (css: string) => void, left: boolean, signal: AbortSignal, changed: () => void): void {
  let inFront = false;
  // A page that changes its size with the CSS "zoom", now or later, would take the bubble out of the window or make it too small to see.
  const zoomed = () => (host as { currentCSSZoom?: number }).currentCSSZoom ?? 1;
  const fit = () => {
    box(boxAt(left, 1));
    // In front it is free of what the page does to everything around it. Taken out of there, it goes.
    box(boxAt(left, 1 / zoomed()) + (inFront ? ':host(:not(:popover-open)){display:none!important}' : ''));
  };
  /** Inside `parent` and in front of everything. Says whether a click on it reaches it. */
  const putInside = (parent: Element): boolean => {
    parent.append(host);
    try {
      host.popover = 'manual';
      host.showPopover();
      inFront = true;
    } catch {
      host.removeAttribute('popover'); // an older browser: the z-index above does it nearly always
      inFront = false;
    }
    fit();
    const { x, y, width, height } = host.getBoundingClientRect();
    return (host.getRootNode() as Document | ShadowRoot).elementsFromPoint(x + width / 2, y + height / 2).includes(host);
  };
  const place = () => {
    const button = (wrap.getRootNode() as ShadowRoot).activeElement as HTMLElement | null;
    // While a page has a modal dialog open, or something in full screen, nothing outside it can be pressed:
    // the bubble goes inside, and comes out when that ends.
    const dialog = [...document.querySelectorAll('dialog:modal')].pop();
    dialog?.addEventListener('close', place, { signal, once: true });
    const player = dialog ? null : inner('fullscreenElement');
    const reached = putInside(dialog ?? player ?? document.documentElement);
    // A bare video, a picture or a frame draws nothing that is put inside it. From outside, the bubble is seen
    // over it but the browser gives it no click, and taking somebody out of full screen is not for a pet to do.
    // So there it only says its words: the buttons come when full screen ends (Esc, as always).
    wrap.classList.toggle('mute', !!player && !reached && !putInside(document.documentElement));
    button?.focus(); // moving it took the keyboard off
    changed();
  };
  document.addEventListener('fullscreenchange', place, { signal });
  place();
  // Measured in dots of the screen where the browser can: in CSS pixels, "zoom" changes the size of nothing.
  // Put right in the next frame, because changing here what is being watched is an error for the browser.
  const size = new ResizeObserver(() => {
    changed();
    if (Math.abs(zoomed() - 1) > 0.001) requestAnimationFrame(fit);
  });
  size.observe(host, { box: 'devicePixelContentBoxSize' in ResizeObserverEntry.prototype ? 'device-pixel-content-box' : 'content-box' });
  signal.addEventListener('abort', () => size.disconnect());
}

/**
 * Whether the bubble has been whole and in sight for half a second, with nothing of the page on top.
 * `again` starts to count from zero: it moved, or changed, maybe where somebody was about to click.
 * Nothing where the browser can't tell: only Chrome and Edge can.
 */
function inSight(host: HTMLElement, root: ShadowRoot, signal: AbortSignal): { now: () => boolean; again: () => void } | undefined {
  if (!('isVisible' in IntersectionObserverEntry.prototype)) return undefined;
  let since = Infinity;
  const options = { threshold: 0.9, trackVisibility: true, delay: 100 };
  const watch = new IntersectionObserver((seen) => {
    const { isVisible, time } = seen.at(-1) as IntersectionObserverEntry & { isVisible: boolean };
    since = isVisible ? time : Infinity;
  }, options);
  signal.addEventListener('abort', () => watch.disconnect());
  return {
    // A page that takes it to a frame and back takes our styles off it: like that it could be invisible.
    now: () => root.adoptedStyleSheets.length > 0 && performance.now() - since > 500,
    again: () => {
      since = Infinity;
      watch.unobserve(host);
      watch.observe(host);
    },
  };
}

function show(msg: PopMessage): void {
  shown?.release();
  shown?.host.remove();
  const ended = new AbortController();
  const { signal } = ended;
  const rtl = isRtl(msg.lang);

  const host = document.createElement('pop-out-pet');
  const root = host.attachShadow({ mode: 'closed' });
  // A page can say what a "--name" means in the whole document, also in here, so it must not know ours. It can
  // read the name of the letters: that is another secret.
  const mark = `--${secret()}-`;
  const own = (css: string) => css.replaceAll('--', mark);
  const family = `pop-out-${secret()}`;
  styleOf(root)(own(CSS.replace('LETTERS', family)));
  const wrap = make('div', 'wrap');
  wrap.lang = msg.lang; // so a screen reader reads Spanish text with a Spanish voice
  // Set both ways: an English bubble on an Arabic website must not inherit the page's RTL.
  wrap.dir = rtl ? 'rtl' : 'ltr';
  const { lip, ...colors } = matchMedia('(prefers-color-scheme: dark)').matches ? msg.colors.dark : msg.colors.light;
  const vars = {
    ...colors, lipBrand: lip, p: `${wholePixels(3, devicePixelRatio || 1)}px`, m: stepped([4, 2, 1, 1]), l: stepped([6, 4, 3, 2, 1, 1]),
  };
  for (const [name, value] of Object.entries(vars)) wrap.style.setProperty(own(`--${name}`), own(value));

  const bubble = make('div', 'bubble');
  const inside = make('div', 'in');
  // Screen readers announce a change inside a live region, not one that arrives already filled
  // in. So they get their own copy of the text, filled in just after the bubble is on the page;
  // the visible text is there from the start and is skipped by them, so it isn't read twice.
  const words = make('div', '');
  words.setAttribute('aria-hidden', 'true');
  if (msg.about) words.append(make('p', 'about', msg.about));
  words.append(make('p', '', msg.text));
  const spoken = make('span', 'sr');
  spoken.id = 'said';
  // A nudge asks for an answer, so it is an alert dialog, read out at once. "Welcome back",
  // milestones and the goal are a polite status, read when the screen reader is free.
  if (msg.kind === 'news') {
    wrap.setAttribute('role', 'status'); // a polite live region: only the added text is read
  } else {
    wrap.setAttribute('role', 'alertdialog');
    wrap.setAttribute('aria-labelledby', spoken.id);
    spoken.setAttribute('aria-live', 'assertive');
  }
  inside.append(spoken, words);

  const sight = inSight(host, root, signal);
  const areOurs = letters(msg.font, family, signal);
  /** If the page has touched the letters, the system's from now on: those it can't change. */
  const canRead = () => {
    if (wrap.classList.contains('system') || areOurs()) return true;
    wrap.classList.add('system');
    sight?.again();
    return false;
  };
  // Also as soon as the pointer or the keyboard is on it, or the page could put them right just before the press.
  // Known by an animation that moves nothing (see "here"), because the page can't hear that event nor stop it.
  wrap.addEventListener('animationstart', canRead);
  // Ending the session, or changing the profile for good, can't be undone by pressing again. Where nobody
  // can tell if the page covers the bubble, only the window of the extension does that.
  const lasts = ({ send }: PopButton) => send?.type === 'stop' || (send?.type === 'allow-host' && send.toPreset);
  const buttons = msg.buttons.filter((button) => sight || !lasts(button));
  const answer = ({ label, look, icon: picture, send }: PopButton) => {
    const el = make('button', look);
    if (picture) el.append(icon(picture));
    el.append(label);
    onPress(el, () => {
      if (send && !canRead()) return;
      if (send && sight?.now() === false) {
        // It may be something small over a corner: in front of it again, so that the next press counts.
        host.hidePopover();
        return host.showPopover();
      }
      if (send) chrome.runtime.sendMessage({ ...send, stamp: msg.stamp });
      close();
    });
    return el;
  };
  const x = make('button', 'x');
  x.setAttribute('aria-label', msg.closeLabel);
  x.append(icon('close'));
  onPress(x, close);
  const row = make('div', 'row');
  row.append(...buttons.map(answer));
  if (buttons.length) inside.append(row);
  bubble.append(inside, x, make('i', 'tail'));

  const pet = make('canvas', 'pet');
  pet.setAttribute('aria-hidden', 'true');
  wrap.append(bubble, pet);
  root.append(wrap);
  // Inside a player, its "click to pause" and its keys are not for what is pressed here. But something of the
  // page that is dragged may be let go over the bubble: if the page didn't hear that, it would go on for ever.
  let ours = false;
  addEventListener('pointerdown', (e) => (ours = e.composedPath().includes(host)), { signal, capture: true, passive: true });
  for (const type of ['click', 'auxclick', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keydown', 'keyup', 'keypress']) {
    wrap.addEventListener(type, (e) => {
      if (ours || (type !== 'pointerup' && type !== 'mouseup')) e.stopPropagation();
    }, { passive: true });
  }
  // Nor is a link around the player to be followed.
  for (const type of ['click', 'auxclick']) wrap.addEventListener(type, (e) => e.preventDefault());
  keepInFront(host, wrap, styleOf(root), rtl, signal, () => sight?.again());

  petOn(pet, msg, signal);
  const say = setTimeout(() => (spoken.textContent = [msg.about, msg.text].filter(Boolean).join('. ')), 100);
  const hide = msg.autoHide > 0 ? setTimeout(close, msg.autoHide * 1000) : undefined;
  signal.addEventListener('abort', () => {
    clearTimeout(say);
    clearTimeout(hide);
  });
  shown = { host, wrap, first: row.querySelector('button') ?? x, before: null, stamp: msg.stamp, release: () => ended.abort() };
}

if (!window.__popOutReady) {
  window.__popOutReady = true;
  chrome.runtime.onMessage.addListener((msg: TabMessage) => {
    if (msg?.type === 'pop') show(msg);
    if (msg?.type === 'focus-pet') focusBubble();
    if (msg?.type === 'close-pet' && msg.stamp === shown?.stamp) close();
  });
  // On its way down: from inside the bubble it doesn't come back up (see show).
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.isTrusted) close();
  }, true);
}
