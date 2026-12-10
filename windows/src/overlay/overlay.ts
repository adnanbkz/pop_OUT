// Transparent floating Windows pet overlay window controller.
// Receives `pop-show` events from Rust and sends back user actions (`dismiss`, `break5`, `allow-once`).
import { listen } from '@tauri-apps/api/event';
import { hidePetOverlay, isTauriEnv, sendOverlayAction } from '../shared/bridge';
import { applyDirection, t } from '../shared/i18n';
import { spriteStyle } from '../shared/pets';
import { playChime } from '../shared/sound';
import type { OverlayPayload } from '../shared/types';

const root = document.getElementById('overlayRoot') as HTMLElement;
const moodDot = document.getElementById('moodDot') as HTMLElement;
const petGlow = document.getElementById('petGlow') as HTMLElement;
const petSprite = document.getElementById('petSprite') as HTMLElement;
const bubbleText = document.getElementById('bubbleText') as HTMLElement;
const bubbleActions = document.getElementById('bubbleActions') as HTMLElement;
const dismissX = document.getElementById('dismissX') as HTMLButtonElement;
const petStage = document.getElementById('petStage') as HTMLElement;

let hideTimer: number | undefined;
let closingTimer: number | undefined;
let currentShowId = 0;

function dismiss(action: 'dismiss' | 'break5' | 'allow-once' = 'dismiss', target?: string | null): void {
  clearTimeout(hideTimer);
  clearTimeout(closingTimer);
  const myId = currentShowId;
  root.classList.add('leaving');
  void sendOverlayAction(action, target);
  closingTimer = window.setTimeout(() => {
    if (myId !== currentShowId) return;
    root.hidden = true;
    root.classList.remove('leaving');
    void hidePetOverlay();
  }, 220);
}

function renderPayload(payload: OverlayPayload): void {
  currentShowId += 1;
  clearTimeout(hideTimer);
  clearTimeout(closingTimer);

  applyDirection(payload.lang);
  document.documentElement.dataset.theme = payload.theme;
  root.dataset.corner = payload.corner;
  root.classList.remove('leaving');
  root.hidden = false;

  moodDot.dataset.mood = payload.mood;
  petGlow.dataset.mood = payload.mood;
  bubbleText.textContent = payload.text;

  // Sprite animation (capped at MAX_FPS = 12 inside spriteStyle)
  petSprite.setAttribute('style', spriteStyle(payload.pet.manifest, payload.pet.sheetUrl, payload.mood, 102));

  bubbleActions.replaceChildren();
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'primary';
  okBtn.textContent = payload.offerBreak ? t(payload.lang, 'backToWork') : t(payload.lang, 'ok');
  okBtn.onclick = () => dismiss('dismiss');
  bubbleActions.append(okBtn);

  if (payload.offerBreak) {
    const brkBtn = document.createElement('button');
    brkBtn.type = 'button';
    brkBtn.className = 'ghost';
    brkBtn.textContent = t(payload.lang, 'break5');
    brkBtn.onclick = () => dismiss('break5');
    bubbleActions.append(brkBtn);
  }

  if (payload.allowTarget) {
    const allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.className = 'ghost';
    allowBtn.textContent = t(payload.lang, 'allowOnce');
    allowBtn.onclick = () => dismiss('allow-once', payload.allowTarget);
    bubbleActions.append(allowBtn);
  }

  const chimeKind =
    payload.mood === 'celebrate'
      ? 'done'
      : payload.mood === 'happy'
        ? 'back'
        : 'nudge';
  playChime(chimeKind, payload.soundEnabled);

  if (payload.autoHide > 0) {
    hideTimer = window.setTimeout(() => dismiss('dismiss'), payload.autoHide * 1000);
  }
}

dismissX.onclick = () => dismiss('dismiss');
petStage.onclick = () => dismiss('dismiss');
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dismiss('dismiss');
});

async function init(): Promise<void> {
  if (isTauriEnv()) {
    await listen<OverlayPayload>('pop-show', (event) => {
      renderPayload(event.payload);
    });
  }
}

void init();
