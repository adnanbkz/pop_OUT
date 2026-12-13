// Injected into the current tab only when the pet needs to pop out.
// It draws inside a closed Shadow DOM so the page's CSS can't break it
// (and it can't break the page). When the bubble closes, it removes itself.
import { isRtl } from './shared/langs';
import { dataUrlBytes, safeFps } from './shared/pets';
import type { Command, PopMessage, TabMessage } from './shared/types';

declare global {
  interface Window {
    __popOutReady?: boolean;
  }
}

const CSS = `
:host { all: initial; }
.wrap {
  /* inset-inline-end: the right corner, or the left one in Arabic (the .wrap's dir decides). */
  position: fixed; inset-inline-end: 20px; bottom: 20px; z-index: 2147483647;
  display: flex; align-items: flex-end; gap: 8px;
  font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  animation: pop-in .35s cubic-bezier(.2,1.4,.4,1) both;
}
.wrap.out { animation: pop-out .25s ease-in both; }
.bubble {
  max-width: 260px; background: #fff; color: #111;
  /* The pointed corner faces the pet: bottom right, or bottom left in Arabic. */
  border-radius: 16px; border-end-end-radius: 4px;
  padding: 12px 14px; box-shadow: 0 8px 30px rgba(0,0,0,.25);
}
.bubble p { margin: 0 0 10px; }
.row { display: flex; gap: 6px; flex-wrap: wrap; }
button {
  font: inherit; font-size: 13px; border: 0; border-radius: 999px; padding: 6px 12px; cursor: pointer;
  background: #111; color: #fff;
}
button.ghost { background: #eee; color: #111; }
button:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.pet { flex: none; filter: drop-shadow(0 6px 10px rgba(0,0,0,.25)); cursor: pointer; }
@keyframes pop-in { from { transform: translateY(140%) scale(.6); opacity: 0 } to { transform: none; opacity: 1 } }
@keyframes pop-out { to { transform: translateY(140%); opacity: 0 } }
@media (prefers-color-scheme: dark) {
  .bubble { background: #1f2937; color: #f9fafb; }
  button { background: #f9fafb; color: #111; }
  button.ghost { background: #374151; color: #f9fafb; }
  button:focus-visible { outline-color: #60a5fa; } /* 3:1 against the dark bubble */
}
@media (prefers-reduced-motion: reduce) { .wrap, .wrap.out { animation: none; } }
`;

let host: HTMLElement | null = null;
let wrapEl: HTMLElement | null = null;
/** The bubble's first button, for the keyboard shortcut. */
let firstButton: HTMLButtonElement | null = null;
/** Where the keyboard was before the shortcut moved it to the bubble, to put it back on close. */
let returnFocus: HTMLElement | null = null;
let hideTimer: number | undefined;
let frameTimer: number | undefined;
/** Bumped every time a pop-up opens or closes, so late image loads know they are stale. */
let popId = 0;

function close(): void {
  popId += 1;
  clearInterval(frameTimer);
  if (!host) return;
  const el = host;
  host = null;
  firstButton = null;
  // If the keyboard was in the bubble, give it back to where it was, not to the top of the page.
  if (document.activeElement === el && returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
  wrapEl?.classList.add('out');
  setTimeout(() => el.remove(), 260);
}

/**
 * The keyboard shortcut (Alt+Shift+G by default, Control+Shift+G on a Mac) jumps to the bubble's
 * buttons. The bubble never takes the focus by itself: it would steal the keys from someone typing
 * on the page.
 */
function focusBubble(): void {
  if (!host || !firstButton) return;
  if (document.activeElement !== host && document.activeElement instanceof HTMLElement) returnFocus = document.activeElement;
  firstButton.focus();
}

// The pet's picture arrives inside the message as a data: URL (see inlineSheet in background.ts).
// Some pages forbid loading such images (a strict "img-src" Content Security Policy), so we turn
// the data into bytes ourselves and draw the frames on a <canvas>: no URL is ever loaded, so the
// page's rules don't apply.

/** The last decoded row of frames, so a pet that pops out again on this page isn't decoded again. */
let cachedRow: { sheetUrl: string; row: number; px: number; bitmap: ImageBitmap } | null = null;

/**
 * Decode only the row of the mood we need, already scaled to the size we draw. A whole sheet
 * at full size would take about 5 MB of memory for as long as the page is open; one row at
 * 96 px is under 1 MB.
 */
async function rowBitmap(msg: PopMessage, px: number, myId: number): Promise<ImageBitmap> {
  const m = msg.pet.manifest;
  const row = m.rows[msg.mood] ?? 0;
  const c = cachedRow;
  if (c && c.sheetUrl === msg.pet.sheetUrl && c.row === row && c.px === px) return c.bitmap;
  const { type, bytes } = dataUrlBytes(msg.pet.sheetUrl);
  const bitmap = await createImageBitmap(
    new Blob([bytes as BlobPart], { type }),
    0,
    row * m.frameHeight,
    m.frameWidth * m.frames,
    m.frameHeight,
    // Pixel art keeps hard edges; anything else is scaled smoothly.
    { resizeWidth: px * m.frames, resizeHeight: px, resizeQuality: m.pixelated ? 'pixelated' : 'high' },
  );
  // A newer pop-up replaced this one while it was decoding: leave the cache (and the
  // picture the newer one may be drawing) alone.
  if (myId !== popId) {
    bitmap.close();
    throw new Error('stale');
  }
  cachedRow?.bitmap.close();
  cachedRow = { sheetUrl: msg.pet.sheetUrl, row, px, bitmap };
  return bitmap;
}

/** The frame timer (6 fps for standard pets, never above MAX_FPS) only runs while the pet is visible. */
function canvasPet(msg: PopMessage, size: number): HTMLElement {
  const m = msg.pet.manifest;
  const ratio = window.devicePixelRatio || 1;
  const px = Math.round(size * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  canvas.style.width = canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = !m.pixelated; // in case the browser ignored the resize above
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const myId = popId;
  rowBitmap(msg, px, myId)
    .then((frames) => {
      // Closed or replaced while the image was decoding: don't start a timer.
      if (myId !== popId) return;
      // Measured on the bitmap: a browser that ignores the resize options still lines up.
      const fw = frames.width / m.frames;
      const fh = frames.height;
      let frame = 0;
      let timer: number | undefined;
      const draw = () => {
        // The page removed the pop-up (or it closed): stop drawing instead of burning CPU.
        if (!canvas.isConnected) {
          clearInterval(timer);
          return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(frames, frame * fw, 0, fw, fh, 0, 0, canvas.width, canvas.height);
        frame = (frame + 1) % m.frames;
      };
      draw();
      if (still) return;
      timer = frameTimer = window.setInterval(draw, 1000 / safeFps(m.fps)); // capped: old imports may ask for any fps
    })
    .catch(() => {
      // A picture that can't be decoded (or a stale one): the bubble still works without the pet.
    });
  return canvas;
}

function show(msg: PopMessage): void {
  if (host) host.remove();
  clearTimeout(hideTimer);
  clearInterval(frameTimer);
  popId += 1;

  host = document.createElement('pop-out-pet');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = CSS;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.lang = msg.lang; // so a screen reader reads Spanish text with a Spanish voice
  // Set both ways: an English bubble on an Arabic website must not inherit the page's RTL.
  wrap.dir = isRtl(msg.lang) ? 'rtl' : 'ltr';
  wrapEl = wrap;

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  const p = document.createElement('p');
  p.textContent = msg.text; // textContent: never inject HTML
  // Screen readers announce a change inside a live region, not one that arrives already filled
  // in. So they get their own copy of the text, filled in just after the bubble is on the page;
  // the visible text is there from the start and is skipped by them, so it isn't read twice.
  p.setAttribute('aria-hidden', 'true');
  const spoken = document.createElement('span');
  spoken.className = 'sr';
  spoken.id = 'pop-out-message';
  // A nudge asks for an answer, so it is an alert dialog, read out at once. "Welcome back",
  // milestones and the goal are a polite status, read when the screen reader is free.
  if (msg.offerBreak) {
    wrap.setAttribute('role', 'alertdialog');
    wrap.setAttribute('aria-labelledby', spoken.id);
    spoken.setAttribute('aria-live', 'assertive');
  } else {
    wrap.setAttribute('role', 'status'); // a polite live region: only the added text is read
  }
  const row = document.createElement('div');
  row.className = 'row';

  const ok = document.createElement('button');
  ok.textContent = msg.labels.first;
  if (msg.goBack) {
    // One click back to the tab you were working in, instead of hunting for it.
    ok.onclick = (e) => {
      if (!e.isTrusted) return; // only a real click or key press, never a script on the page
      const cmd: Command = { type: 'back-to-work' };
      chrome.runtime.sendMessage(cmd);
      close();
    };
  } else {
    ok.onclick = close;
  }
  row.append(ok);
  firstButton = ok;

  if (msg.offerBreak) {
    const brk = document.createElement('button');
    brk.className = 'ghost';
    brk.textContent = msg.labels.break5;
    brk.onclick = () => {
      const cmd: Command = { type: 'pause', minutes: 5 };
      chrome.runtime.sendMessage(cmd);
      close();
    };
    row.append(brk);
  }
  if (msg.allowHost) {
    // The site belongs in this session after all (a docs page, a tool the preset forgot).
    const allow = document.createElement('button');
    allow.className = 'ghost';
    allow.textContent = msg.labels.allow;
    allow.onclick = (e) => {
      if (!e.isTrusted) return; // only a real click or key press, never a script on the page
      const cmd: Command = { type: 'allow-host', host: msg.allowHost ?? '' };
      chrome.runtime.sendMessage(cmd);
      close();
    };
    row.append(allow);
  }
  bubble.append(spoken, p, row);

  const pet = canvasPet(msg, 96);
  pet.className = 'pet';
  pet.title = 'pop_OUT';
  pet.onclick = close; // a mouse shortcut; the first button does the same for everyone
  pet.setAttribute('aria-hidden', 'true');

  wrap.append(bubble, pet);
  root.append(style, wrap);
  document.documentElement.append(host);
  const myId = popId;
  setTimeout(() => {
    if (myId === popId) spoken.textContent = msg.text;
  }, 100);

  if (msg.autoHide > 0) hideTimer = window.setTimeout(close, msg.autoHide * 1000);
}

if (!window.__popOutReady) {
  window.__popOutReady = true;
  chrome.runtime.onMessage.addListener((msg: TabMessage) => {
    if (msg?.type === 'pop') show(msg);
    if (msg?.type === 'focus-pet') focusBubble();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
}
