// Interactive Draggable Windows Desktop Pet controller (Codex Pet style).
// Supports:
// - Smooth native Win32 dragging anywhere on the desktop (pointerdown + >4px move -> startDragging)
// - Single-click patting (squash-stretch bounce + rising hearts + happy smile burst)
// - Double-click to open/focus the main pop_OUT window
// - Right-click floating quick menu (Open, Pause/Resume, Reset position, Hide pet)
// - Live focus timer pill beneath the pet + inward-opening distraction/milestone speech bubbles
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  dismissPetBubble,
  isTauriEnv,
  sendOverlayAction,
  setOverlayExpanded,
} from '../shared/bridge.ts';
import { applyDirection, t } from '../shared/i18n.ts';
import { petCanRest } from '../shared/motion.ts';
import { fmtClock, timerLeftMs } from '../shared/petsync.ts';
import { spriteStyle } from '../shared/pets.ts';
import { playChime } from '../shared/sound.ts';
import type { DesktopPetState, Mood, OverlayPayload, PetSize, StoredPet } from '../shared/types.ts';

interface PositionedOverlayPayload extends OverlayPayload {
  bubbleSide?: 'left' | 'right';
  vertical?: 'bottom' | 'top';
}

interface PositionedPetState extends DesktopPetState {
  bubbleSide?: 'left' | 'right';
  vertical?: 'bottom' | 'top';
}

interface WalkStateEvent {
  walking: boolean;
  facing: 'left' | 'right' | 'center';
}

const root = document.getElementById('overlayRoot') as HTMLElement;
const bubble = document.getElementById('bubble') as HTMLElement;
const moodDot = document.getElementById('moodDot') as HTMLElement;
const bubbleText = document.getElementById('bubbleText') as HTMLElement;
const bubbleShout = document.getElementById('bubbleShout') as HTMLElement;
const bubbleActions = document.getElementById('bubbleActions') as HTMLElement;
const dismissX = document.getElementById('dismissX') as HTMLButtonElement;
const quickMenu = document.getElementById('quickMenu') as HTMLElement;
const qmOpen = document.getElementById('qmOpen') as HTMLButtonElement;
const qmMotivate = document.getElementById('qmMotivate') as HTMLButtonElement;
const qmPause = document.getElementById('qmPause') as HTMLButtonElement;
const qmReset = document.getElementById('qmReset') as HTMLButtonElement;
const qmHide = document.getElementById('qmHide') as HTMLButtonElement;
const petStage = document.getElementById('petStage') as HTMLElement;
const petGlow = document.getElementById('petGlow') as HTMLElement;
const petSprite = document.getElementById('petSprite') as HTMLElement;
const petHearts = document.getElementById('petHearts') as HTMLElement;
const petPill = document.getElementById('petPill') as HTMLElement;
const petPillDot = document.getElementById('petPillDot') as HTMLElement;
const petPillTime = document.getElementById('petPillTime') as HTMLElement;

let petState: PositionedPetState | null = null;
/** The pet and its image; the main window sends it only when it changes. */
let pet: StoredPet | null = null;
/** Counts the timer pill down once a second, only while focus time is running. */
let countdownTimer: number | undefined;
let bubbleOpen = false;
let menuOpen = false;
let patMoodUntil = 0;
let hideTimer: number | undefined;
let patResetTimer: number | undefined;
let currentShowId = 0;
/** Rust's id for the bubble on screen; sent back on close so stale closes are ignored. */
let shownBubbleId: number | null = null;
let lastSpriteKey = '';
/** After a pat the pet plays until this time, even with nothing else going on. */
let awakeUntil = 0;
let awakeTimer: number | undefined;

function pixelSize(sz: PetSize): number {
  if (sz === 'sm') return 68;
  if (sz === 'lg') return 116;
  return 92;
}

function drawSprite(mood: Mood): void {
  if (!petState || !pet) return;
  const px = pixelSize(petState.petSize);
  const key = `${pet.manifest.id}:${pet.sheetUrl.length}:${mood}:${px}`;
  petGlow.dataset.mood = mood;
  if (key === lastSpriteKey) return;
  lastSpriteKey = key;
  petSprite.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, mood, px));
}

function renderTimerPill(): void {
  const timer = petState?.timer;
  if (petState?.hasSession && timer) {
    petPill.hidden = false;
    petPillDot.dataset.status = petState.status;
    petPillTime.textContent = fmtClock(timerLeftMs(timer, Date.now()));
  } else {
    petPill.hidden = true;
  }
}

/** Run the 1 s countdown only while the pet is on screen and focus time is being counted. */
function syncCountdown(): void {
  const counting = Boolean(
    petState?.hasSession && petState.timer?.endsAt && (petState.visible || bubbleOpen),
  );
  if (counting && countdownTimer === undefined) {
    countdownTimer = window.setInterval(renderTimerPill, 1000);
  } else if (!counting && countdownTimer !== undefined) {
    clearInterval(countdownTimer);
    countdownTimer = undefined;
  }
}

/** Hold the sprite still when nothing is happening (see petCanRest); CSS still plays it on hover. */
function syncRest(): void {
  const rest = petCanRest({
    hasSession: petState?.hasSession ?? false,
    status: petState?.status ?? 'ready',
    bubbleOpen,
    menuOpen,
    walking: petStage.classList.contains('walking'),
    awake: Date.now() < awakeUntil,
  });
  petStage.classList.toggle('resting', rest);
}

function wakeBriefly(ms: number): void {
  awakeUntil = Date.now() + ms;
  clearTimeout(awakeTimer);
  awakeTimer = window.setTimeout(syncRest, ms);
  syncRest();
}

function effectiveIdleMood(): Mood {
  if (!petState) return 'idle';
  if (Date.now() < patMoodUntil) return 'happy';
  return petState.mood;
}

/** The ambush shout: the pet came down from the top of the screen; its big bubble hangs under it. */
function setAmbush(on: boolean): void {
  root.dataset.ambush = String(on);
  bubbleShout.hidden = !on;
}

function setLayoutAttrs(side?: 'left' | 'right', vertical?: 'bottom' | 'top'): void {
  if (side) root.dataset.side = side;
  if (vertical) root.dataset.vertical = vertical;
  root.dataset.expanded = String(bubbleOpen || menuOpen);
}

function applyPetSync(next: PositionedPetState): void {
  petState = next;
  if (next.pet) pet = next.pet;
  applyDirection(next.lang);
  document.documentElement.dataset.theme = next.theme;
  setLayoutAttrs(next.bubbleSide, next.vertical);

  petStage.title = t(next.lang, 'petDragHint');
  dismissX.setAttribute('aria-label', t(next.lang, 'closeWindow'));
  qmOpen.textContent = t(next.lang, 'petMenuOpen');
  qmMotivate.textContent = t(next.lang, 'petMenuMotivate');
  qmPause.hidden = !next.hasSession;
  qmPause.textContent = next.isPaused ? t(next.lang, 'resume') : t(next.lang, 'pause');
  qmReset.textContent = t(next.lang, 'petMenuReset');
  qmHide.textContent = t(next.lang, 'petMenuHide');

  renderTimerPill();
  syncCountdown();
  syncRest();

  if (!bubbleOpen) {
    drawSprite(effectiveIdleMood());
  }
}

function closeBubble(
  action: 'dismiss' | 'break5' | 'allow-once' | 'always-allow' = 'dismiss',
  target?: string | null,
  byUser = true,
): void {
  clearTimeout(hideTimer);
  const myId = currentShowId;
  const rustId = shownBubbleId;
  // The main window shows the same nudge for keyboard users; tell it this one was answered here.
  if (byUser && bubbleOpen) void sendOverlayAction(action, target);
  if (!bubbleOpen) return;
  bubble.classList.add('leaving');
  window.setTimeout(() => {
    if (myId !== currentShowId) return;
    hideBubbleLocally();
    // Rust ignores this if a newer bubble (e.g. a nudge walking in) has taken over meanwhile.
    void dismissPetBubble(rustId);
  }, 180);
}

/** Hide the bubble on this page only (Rust already knows, or will be told separately). */
function hideBubbleLocally(): void {
  clearTimeout(hideTimer);
  bubbleOpen = false;
  bubble.hidden = true;
  bubble.classList.remove('leaving');
  setAmbush(false);
  setLayoutAttrs();
  drawSprite(effectiveIdleMood());
  syncCountdown();
  syncRest();
}

async function closeQuickMenu(): Promise<void> {
  if (!menuOpen) return;
  menuOpen = false;
  quickMenu.hidden = true;
  setLayoutAttrs();
  syncRest();
  if (!bubbleOpen) {
    await setOverlayExpanded(false);
  }
}

async function openQuickMenu(): Promise<void> {
  if (bubbleOpen) {
    bubbleOpen = false;
    bubble.hidden = true;
  }
  setAmbush(false);
  const layout = await setOverlayExpanded(true);
  menuOpen = true;
  quickMenu.hidden = false;
  setLayoutAttrs(layout.side, layout.vertical);
  syncRest();
}

function showBubble(payload: PositionedOverlayPayload): void {
  currentShowId += 1;
  shownBubbleId = typeof payload.showId === 'number' ? payload.showId : null;
  clearTimeout(hideTimer);
  menuOpen = false;
  quickMenu.hidden = true;

  pet = payload.pet;
  if (!petState) {
    petState = {
      visible: true,
      petId: payload.pet.manifest.id,
      mood: payload.mood,
      lang: payload.lang,
      theme: payload.theme,
      corner: payload.corner,
      petSize: payload.petSize,
      petPosition: null,
      status: 'ready',
      timer: null,
      hasSession: false,
      isPaused: false,
      soundEnabled: payload.soundEnabled,
    };
  } else {
    petState.petId = payload.pet.manifest.id;
    petState.lang = payload.lang;
    petState.theme = payload.theme;
    petState.petSize = payload.petSize;
  }

  applyDirection(payload.lang);
  document.documentElement.dataset.theme = payload.theme;
  dismissX.setAttribute('aria-label', t(payload.lang, 'closeWindow'));
  bubbleOpen = true;
  bubble.classList.remove('leaving');
  bubble.hidden = false;
  setLayoutAttrs(payload.bubbleSide, payload.vertical);

  moodDot.dataset.mood = payload.mood;
  setAmbush(Boolean(payload.ambush));
  bubbleShout.textContent = payload.ambush ? t(payload.lang, 'ambushShout') : '';
  bubbleText.textContent = payload.text;
  drawSprite(payload.mood);

  bubbleActions.replaceChildren();
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'primary';
  okBtn.textContent = payload.offerBreak ? t(payload.lang, 'backToWork') : t(payload.lang, 'ok');
  okBtn.onclick = () => closeBubble('dismiss');
  bubbleActions.append(okBtn);

  if (payload.offerBreak) {
    const brkBtn = document.createElement('button');
    brkBtn.type = 'button';
    brkBtn.className = 'ghost';
    brkBtn.textContent = t(payload.lang, 'break5');
    brkBtn.onclick = () => closeBubble('break5');
    bubbleActions.append(brkBtn);
  }

  if (payload.allowTarget) {
    const allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.className = 'ghost';
    allowBtn.textContent = t(payload.lang, 'allowOnce');
    allowBtn.onclick = () => closeBubble('allow-once', payload.allowTarget);
    bubbleActions.append(allowBtn);

    if (payload.alwaysAllowLabel) {
      const alwaysBtn = document.createElement('button');
      alwaysBtn.type = 'button';
      alwaysBtn.className = 'ghost';
      alwaysBtn.textContent = payload.alwaysAllowLabel;
      alwaysBtn.onclick = () => closeBubble('always-allow', payload.allowTarget);
      bubbleActions.append(alwaysBtn);
    }
  }

  syncCountdown();
  syncRest();
  const chimeKind =
    payload.mood === 'celebrate' ? 'done' : payload.mood === 'happy' ? 'back' : 'nudge';
  playChime(chimeKind, payload.soundEnabled);

  if (payload.autoHide > 0) {
    hideTimer = window.setTimeout(() => closeBubble('dismiss', null, false), payload.autoHide * 1000);
  }
}

function spawnPatHearts(): void {
  const symbols = ['♥', '♥', '♥'];
  symbols.forEach((sym, i) => {
    const el = document.createElement('span');
    el.className = 'pet-heart';
    el.textContent = sym;
    el.style.left = `${22 + i * 26}%`;
    el.style.animationDelay = `${i * 75}ms`;
    petHearts.append(el);
    window.setTimeout(() => el.remove(), 1100);
  });
}

function triggerPat(): void {
  petStage.classList.remove('patted');
  void petStage.offsetWidth;
  petStage.classList.add('patted');
  spawnPatHearts();
  wakeBriefly(2450);

  if (!bubbleOpen && petState) {
    patMoodUntil = Date.now() + 2400;
    drawSprite('happy');
    playChime('back', petState.soundEnabled);
    clearTimeout(patResetTimer);
    patResetTimer = window.setTimeout(() => {
      if (!bubbleOpen) drawSprite(effectiveIdleMood());
    }, 2450);
  }
}

// ==================== DRAG, CLICK, DOUBLE-CLICK & RIGHT-CLICK ====================

function bindPetDragAndInteract(targetEl: HTMLElement): void {
  let downX = 0;
  let downY = 0;
  let dragging = false;
  let pointerActive = false;

  targetEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointerActive = true;
    dragging = false;
    downX = e.screenX;
    downY = e.screenY;
  });

  window.addEventListener('pointermove', (e) => {
    if (!pointerActive || dragging) return;
    if (Math.hypot(e.screenX - downX, e.screenY - downY) > 4) {
      dragging = true;
      pointerActive = false;
      petStage.classList.add('dragging');
      if (isTauriEnv()) {
        void getCurrentWindow()
          .startDragging()
          .finally(() => petStage.classList.remove('dragging'));
      }
    }
  });

  window.addEventListener('pointerup', () => {
    if (pointerActive && !dragging) {
      if (menuOpen) void closeQuickMenu();
      else triggerPat();
    }
    pointerActive = false;
    dragging = false;
    petStage.classList.remove('dragging');
  });

  targetEl.addEventListener('dblclick', (e) => {
    e.preventDefault();
    void sendOverlayAction('open-main');
  });

  targetEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (menuOpen) void closeQuickMenu();
    else void openQuickMenu();
  });
}

bindPetDragAndInteract(petStage);
bindPetDragAndInteract(petPill);

dismissX.onclick = () => closeBubble('dismiss');
qmOpen.onclick = () => {
  void closeQuickMenu();
  void sendOverlayAction('open-main');
};
qmMotivate.onclick = () => {
  void closeQuickMenu();
  void sendOverlayAction('motivate-now');
};
qmPause.onclick = () => {
  void closeQuickMenu();
  void sendOverlayAction('toggle-pause');
};
qmReset.onclick = () => {
  void closeQuickMenu();
  void sendOverlayAction('reset-pos');
};
qmHide.onclick = () => {
  void closeQuickMenu();
  void sendOverlayAction('hide-pet');
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (menuOpen) void closeQuickMenu();
    if (bubbleOpen) closeBubble('dismiss');
  }
});

async function init(): Promise<void> {
  if (isTauriEnv()) {
    await listen<PositionedPetState>('pet-sync', (event) => {
      applyPetSync(event.payload);
    });
    await listen<PositionedOverlayPayload>('pop-show', (event) => {
      showBubble(event.payload);
    });
    await listen<{ showId: number }>('bubble-closed', (event) => {
      // Closed from the main window (e.g. the user went back to work via Alt-Tab).
      if (bubbleOpen && event.payload.showId === shownBubbleId) {
        currentShowId += 1;
        hideBubbleLocally();
      }
    });
    await listen<WalkStateEvent>('pet-walk-state', (event) => {
      const { walking, facing } = event.payload;
      if (walking && bubbleOpen) {
        // A walk shrinks the window to the pet, so an older bubble can't stay on screen.
        // Drop it here (and its auto-hide timer) without asking Rust to close the new one.
        currentShowId += 1;
        hideBubbleLocally();
      }
      petStage.classList.toggle('walking', walking);
      syncRest();
      if (walking && (facing === 'left' || facing === 'right')) {
        petStage.dataset.facing = facing;
        drawSprite('alert');
      } else {
        delete petStage.dataset.facing;
        if (!bubbleOpen) drawSprite(effectiveIdleMood());
      }
    });
    // Listening now: ask the main window for the pet (it may have sent it before this page loaded).
    void sendOverlayAction('ready');
  }
}

void init();
