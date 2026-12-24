// The pet on the desktop. It lives in a small see-through window that is always in front, so it
// moves as little as it can: it breathes now and then, and it only really moves when it has
// something to say or somebody touches it.
import { getCurrentWindow } from '@tauri-apps/api/window';
import { PetPlayer, type Pet } from '../../../pets/player.ts';
import {
  dismissPetBubble,
  fitOverlayBubble,
  giveBackKeyboard,
  isTauriEnv,
  onBubble,
  onBubbleClosed,
  onPetSync,
  onPetWalk,
  previewReceive,
  connectPreview,
  sendOverlayAction,
  setOverlayExpanded,
  type BubbleShown,
  type OverlayAction,
  type PetLayout,
  type PetSynced,
} from '../shared/bridge.ts';
import { isRtl, t, type Key } from '../shared/i18n.ts';
import { prefersReducedMotion } from '../shared/motion.ts';
import { fitPixels, wholePixels } from '../shared/pixel.ts';
import { fmtClock, timerLeftMs } from '../shared/petsync.ts';
import { playChime } from '../shared/sound.ts';
import type { PetSize } from '../shared/types.ts';
import { $, button, h, icon, iconButton } from '../ui/dom.ts';

const desk = $('desk');
const bubble = $('bubble');
const menu = $('menu');
const stage = $('stage');
const petEl = $('pet');
const timerEl = $('timer');
const player = new PetPlayer(petEl);

let state: PetSynced | null = null;
/** The pet and its picture; the main window sends it only when it changes. */
let pet: Pet | null = null;

// ---------- The pet ----------

const ZOOM: Record<PetSize, number> = { sm: 2, md: 3, lg: 4 };

let restTimer: number | undefined;

/** What it does when it has nothing to say. For somebody who wants less motion it is a still picture. */
function rest(): void {
  clearTimeout(restTimer);
  if (!pet || !state) return;
  if (prefersReducedMotion()) player.play(pet, state.clip, { still: true });
  else player.live(pet, state.clip, 'calm');
}

function doOnce(clip: string, times = 1): void {
  if (!pet) return;
  rest();
  if (prefersReducedMotion()) {
    player.play(pet, clip, { still: true });
    if (!open) restTimer = window.setTimeout(rest, 1500);
  } else {
    player.play(pet, clip, { back: true, times });
  }
}

let countdown: number | undefined;

function drawTimer(): void {
  const timer = state?.hasSession ? state.timer : null;
  timerEl.hidden = !timer;
  if (timer) timerEl.textContent = fmtClock(timerLeftMs(timer, Date.now()));
}

/** With the desktop pet off this window is hidden, unless something has to be said. */
function settle(): void {
  player.hold(state?.visible === false && !open);
  drawTimer();
  syncCountdown();
}

/** Count down once a second, only while focus time is being counted and there is somebody to see it. */
function syncCountdown(): void {
  const counting = Boolean((state?.visible || open) && state?.hasSession && state.timer?.endsAt);
  if (counting === (countdown !== undefined)) return;
  clearInterval(countdown);
  countdown = counting ? window.setInterval(drawTimer, 1000) : undefined;
}

function place({ side, vertical }: Partial<PetLayout>): void {
  if (side) desk.dataset.side = side;
  if (vertical) desk.dataset.vertical = vertical;
}

/** The size and the language, which a bubble also brings. */
function dress(next: { lang: PetSynced['lang']; theme: PetSynced['theme']; petSize: PetSize; pet?: Pet }): void {
  if (next.pet) pet = next.pet;
  document.documentElement.lang = next.lang;
  document.documentElement.dataset.theme = next.theme;
  // The desk itself is never mirrored: Rust decides on which side the pet stands.
  bubble.dir = menu.dir = isRtl(next.lang) ? 'rtl' : 'ltr';
  petEl.style.setProperty('--z', `${wholePixels(ZOOM[next.petSize], window.devicePixelRatio || 1)}px`);
  petEl.setAttribute('aria-label', pet?.name ?? '');
}

const say = (key: Key) => t(state?.lang ?? 'en', key);

const hearsPet = onPetSync((next) => {
  state = next;
  dress(next);
  place({ side: next.bubbleSide, vertical: next.vertical });
  stage.title = say('petHint');
  settle();
  // While it says something it goes on with that, and then does what goes with the news.
  if (open) player.backTo(next.clip);
  else rest();
});

// ---------- What it says ----------

/** The bubble on screen, if any. Rust's id for it is sent back, so a late close cannot touch a newer one. */
let open: BubbleShown | null = null;
let hideTimer: number | undefined;

function closeHere(): void {
  clearTimeout(hideTimer);
  open = null;
  bubble.hidden = true;
  delete desk.dataset.ambush;
  settle();
  rest();
}

/** These put another window in front. Windows only lets the program that is in front do that, so the pet waits. */
const GOES_ELSEWHERE: OverlayAction[] = ['take-back', 'open-main'];
let goesElsewhere = false;

function tell(action: OverlayAction, target: string | null = null): void {
  goesElsewhere = GOES_ELSEWHERE.includes(action);
  void sendOverlayAction(action, target);
}

/**
 * On Windows a press puts the pet's window in front, and what the user types would go to it: when the
 * press is over, their own window gets the keyboard back. An open menu keeps it, so that Escape closes it.
 */
function handBack(): void {
  if (!goesElsewhere && menu.hidden) void giveBackKeyboard();
  goesElsewhere = false;
}

function answer(action: OverlayAction, target: string | null = null): void {
  if (!open) return;
  const { showId } = open;
  // The main window has the same nudge, for people who use the keyboard: it goes there too.
  tell(action, target);
  closeHere();
  void dismissPetBubble(showId ?? null);
}

function buttonsFor(b: BubbleShown): HTMLElement[] {
  const allow = b.allowTarget;
  const once = allow ? button(b.kind === 'ask' ? 'main' : 'tiny', say('itIsWork'), () => answer('allow-once', allow)) : null;
  const always = allow && b.alwaysAllowLabel ? button('tiny plain', b.alwaysAllowLabel, () => answer('always-allow', allow)) : null;
  const back = (cls: string) => button(cls, [icon('back'), say('takeBack')], () => answer('take-back'));
  const five = b.offerBreak ? button('tiny', say('giveMe5'), () => answer('break5')) : null;
  const all: Record<BubbleShown['kind'], Array<HTMLButtonElement | null>> = {
    nudge: [back('main'), five, once, always],
    ask: [once, b.offerBreak ? back('tiny') : null, five, always],
    pause: [
      button('main', [icon('play'), say('resume')], () => answer('resume')),
      button('tiny', say('stillPaused'), () => answer('dismiss')),
      button('tiny', say('stop'), () => answer('stop')),
    ],
    news: [],
  };
  return all[b.kind].filter((el) => el !== null);
}

/**
 * The window is still as small as the pet: write the bubble out of sight, measure it, ask for that
 * much room and only then show it. So the window never covers more of the screen than it needs.
 */
async function showBubble(b: BubbleShown): Promise<void> {
  closeHere();
  if (!menu.hidden) {
    void closeMenu();
    handBack();
  }
  open = b;
  settle();
  dress(b);
  if (state) state = { ...state, lang: b.lang, theme: b.theme, petSize: b.petSize };
  const actions = buttonsFor(b);
  bubble.replaceChildren(
    iconButton('close', say('close'), () => answer('dismiss'), 'tiny plain', {}),
    ...(b.about ? [h('p.small.muted', {}, b.about)] : []),
    h('p.words', {}, b.text),
    ...(actions.length ? [h('div.row.wrap', {}, actions)] : []),
    h('i'),
  );
  bubble.classList.add('measuring');
  bubble.hidden = false;
  const id = b.showId ?? 0;
  const layout = await fitOverlayBubble(id, Math.ceil(bubble.offsetHeight + BUBBLE_ROOM));
  // A newer bubble came while the window grew.
  if (open !== b) return;
  if (!layout) {
    closeHere();
    return;
  }
  place(layout);
  if (b.ambush) desk.dataset.ambush = '';
  bubble.classList.remove('measuring');
  doOnce(b.clip, b.kind === 'news' ? 1 : 3);
  playChime(b.clip === 'celebrate' ? 'done' : b.kind === 'news' ? 'back' : 'nudge', b.soundEnabled);
  if (b.autoHide > 0) {
    hideTimer = window.setTimeout(() => {
      if (open !== b) return;
      closeHere();
      void dismissPetBubble(id);
    }, b.autoHide * 1000);
  }
}

/** The tail and the air around the bubble. */
const BUBBLE_ROOM = 24;

const hearsBubbles = onBubble((b) => void showBubble(b));
const hearsCloses = onBubbleClosed(({ showId }) => {
  // Closed from the main window: the user went back to work with Alt-Tab, for example.
  if (open?.showId === showId) closeHere();
});
const hearsWalks = onPetWalk(({ walking, facing }) => {
  // To walk, the window shrinks to the pet, so an older bubble cannot stay.
  if (walking && open) closeHere();
  petEl.classList.toggle('mirrored', walking && facing === 'left');
  if (walking && pet) player.play(pet, 'run');
  else if (!open) rest();
});

// ---------- Its menu ----------

const MENU: Array<{ action: OverlayAction; label: () => Key; when?: () => boolean }> = [
  { action: 'open-main', label: () => 'petMenuOpen' },
  { action: 'toggle-pause', label: () => (state?.isPaused ? 'resume' : 'pause'), when: () => state?.hasSession === true },
  { action: 'motivate-now', label: () => 'petMenuMotivate' },
  { action: 'reset-pos', label: () => 'petMenuReset' },
  { action: 'hide-pet', label: () => 'petMenuHide' },
];

async function openMenu(): Promise<void> {
  if (open) answer('dismiss');
  menu.replaceChildren(
    ...MENU.filter((m) => m.when?.() ?? true).map((m) =>
      h(
        'button',
        {
          onclick: () => {
            void closeMenu();
            tell(m.action);
          },
        },
        say(m.label()),
      ),
    ),
  );
  menu.classList.add('measuring');
  menu.hidden = false;
  place(await setOverlayExpanded(true, menu.offsetHeight + BUBBLE_ROOM));
  menu.classList.remove('measuring');
}

async function closeMenu(): Promise<void> {
  if (menu.hidden) return;
  menu.hidden = true;
  // A bubble that is coming has already asked for its own room.
  if (!open) await setOverlayExpanded(false);
}

// ---------- Touching it ----------

function pat(): void {
  doOnce('pat');
  playChime('back', state?.soundEnabled ?? false);
  if (prefersReducedMotion()) return;
  for (const at of [20, 48, 74]) {
    const heart = h('span.heart', { style: `left:${at}%`, onanimationend: () => heart.remove() }, icon('heart'));
    stage.append(heart);
  }
}

let pressedAt: { x: number; y: number } | null = null;

stage.addEventListener('pointerdown', (e) => {
  if (e.button === 0) pressedAt = { x: e.screenX, y: e.screenY };
});
window.addEventListener('pointermove', (e) => {
  if (!pressedAt || Math.hypot(e.screenX - pressedAt.x, e.screenY - pressedAt.y) <= 4) return;
  pressedAt = null;
  if (!pet || !isTauriEnv()) return;
  player.play(pet, 'drag');
  void getCurrentWindow()
    .startDragging()
    .finally(() => doOnce('land'));
});
window.addEventListener('pointerup', (e) => {
  if (pressedAt) {
    pressedAt = null;
    if (menu.hidden) pat();
    else void closeMenu();
  }
  // Pressed here and let go outside the window: no "click" comes after this.
  if (!document.elementFromPoint(e.clientX, e.clientY)) handBack();
});
stage.addEventListener('dblclick', () => tell('open-main'));
stage.addEventListener('contextmenu', () => {
  if (menu.hidden) void openMenu();
  else void closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  void closeMenu();
  answer('dismiss');
  handBack();
});
// These come after what each button does. The second click of two is followed by its "dblclick".
window.addEventListener('click', (e) => {
  if (e.detail !== 2) handBack();
});
window.addEventListener('dblclick', handBack);
window.addEventListener('auxclick', (e) => {
  // The right button is followed by its "contextmenu".
  if (e.button !== 2) handBack();
});
window.addEventListener('contextmenu', (e) => {
  // The browser's menu ("Back", "Reload"...) never opens: the pet has its own.
  e.preventDefault();
  handBack();
});

async function start(): Promise<void> {
  fitPixels();
  if (!isTauriEnv()) {
    // In a browser this page is a frame inside the main one (see ui/preview.ts).
    (window as unknown as { popOut: unknown }).popOut = { receive: previewReceive, connect: connectPreview };
    window.parent.postMessage('pop-out-pet', window.location.origin);
    return;
  }
  // Without the letters ready, the first bubble would be measured with others.
  await document.fonts.load('20px "Jersey 10"').catch(() => []);
  await Promise.all([hearsPet, hearsBubbles, hearsCloses, hearsWalks]);
  // Now it can hear: ask for the pet, in case it was sent before this page was ready, and for a
  // bubble that Rust kept meanwhile.
  void sendOverlayAction('ready');
}
void start();
