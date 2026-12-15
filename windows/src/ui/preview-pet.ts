// The stand-in for the desktop pet when pop_OUT runs in a plain browser (the preview, the
// screenshots and the UI tests). The real app never loads this file: app.ts imports it only when
// it isn't running inside Tauri, so it ships as its own small chunk and costs the app nothing.
import { t } from '../shared/i18n.ts';
import { spriteStyle } from '../shared/pets.ts';
import { fmtClock, timerLeftMs } from '../shared/petsync.ts';
import { playChime } from '../shared/sound.ts';
import type { DesktopPetState, Mood, OverlayCorner, OverlayPayload, PetSize, StoredPet } from '../shared/types.ts';

/** What the preview pet asks of the app (the same things the pet window sends as actions). */
export interface PreviewPetHost {
  break5(): void;
  allow(target: string): void;
  alwaysAllow(target: string): void;
  /** The nudge was answered on the pet: the main-window copy goes too. */
  nudgeAnswered(): void;
  motivate(): void;
  togglePause(): void;
  resetPosition(): void;
  hidePet(): void;
}

export interface PreviewPetUi {
  /** Close the bubble and the menu (e.g. the language changed). */
  closeAll(): void;
}

let host: PreviewPetHost;

let previewPetPos: { x: number; y: number } | null = null;
let previewHomePos: { x: number; y: number } | null = null;
let previewAwayFromHome = false;
let previewWalking = false;
let previewFacing: 'left' | 'right' | null = null;
let previewWalkTimer: number | undefined;
let previewBubblePayload: OverlayPayload | null = null;
let previewBubbleTimer: number | undefined;
let previewQuickMenuOpen = false;
let previewPatMoodUntil = 0;
let previewPetDragging = false;
let previewPetState: DesktopPetState | null = null;
/** The preview pet's image arrives only when it changes, like in the real pet window. */
let previewPet: StoredPet | null = null;
let previewTimerTick: number | undefined;
/**
 * The ambush, like the real pet window: the pet vanishes from home, drops in from the top corner,
 * walks to the top middle and shouts. Set from the drop until it is back home.
 */
let previewAmbush = false;
/** Where it came in (above the top corner): it leaves the same way. */
let previewAmbushDoor: { x: number; y: number } | null = null;

/** Count the preview pet's timer down by itself, like overlay.ts does, only while it runs. */
function syncPreviewTimerTick(): void {
  const counting = Boolean(previewPetState?.hasSession && previewPetState.timer?.endsAt);
  if (counting && previewTimerTick === undefined) {
    previewTimerTick = window.setInterval(() => {
      const el = document.querySelector<HTMLElement>('.preview-pet-timer .time');
      if (el && previewPetState?.timer) el.textContent = fmtClock(timerLeftMs(previewPetState.timer, Date.now()));
    }, 1000);
  } else if (!counting && previewTimerTick !== undefined) {
    clearInterval(previewTimerTick);
    previewTimerTick = undefined;
  }
}

function previewPetPixels(sz: PetSize): number {
  return sz === 'sm' ? 68 : sz === 'lg' ? 116 : 92;
}

function dismissPreviewBubbleAndWalkHome(): void {
  previewBubblePayload = null;
  clearTimeout(previewBubbleTimer);
  if (previewAmbush && previewAwayFromHome && previewHomePos && previewPetPos && previewAmbushDoor) {
    // Back out through the top corner, then pop up at home.
    const door = { ...previewAmbushDoor };
    const home = { ...previewHomePos };
    previewFacing = door.x < previewPetPos.x ? 'left' : 'right';
    previewWalking = true;
    previewPetPos = { x: door.x, y: door.y };
    renderPreviewDesktopPet(true);
    clearTimeout(previewWalkTimer);
    previewWalkTimer = window.setTimeout(() => {
      previewAmbush = false;
      previewAmbushDoor = null;
      previewWalking = false;
      previewFacing = null;
      previewAwayFromHome = false;
      previewPetPos = home;
      renderPreviewDesktopPet(false);
    }, 720);
    return;
  }
  previewAmbush = false;
  if (previewAwayFromHome && previewHomePos && previewPetPos) {
    const home = { ...previewHomePos };
    previewFacing = home.x < previewPetPos.x ? 'left' : 'right';
    previewWalking = true;
    previewPetPos = home;
    previewAwayFromHome = false;
    renderPreviewDesktopPet(true);
    clearTimeout(previewWalkTimer);
    previewWalkTimer = window.setTimeout(() => {
      previewWalking = false;
      previewFacing = null;
      renderPreviewDesktopPet(false);
    }, 700);
    return;
  }
  renderPreviewDesktopPet(false);
}

function defaultPreviewPetPos(corner: OverlayCorner, px: number): { x: number; y: number } {
  const margin = 18;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const x = corner.endsWith('left') ? margin : Math.max(margin, w - px - margin);
  const y = corner.startsWith('top') ? 54 : Math.max(54, h - px - 34);
  return { x, y };
}

function renderPreviewDesktopPet(glide = false): void {
  const mount = document.getElementById('previewOverlayMount');
  if (!mount) return;
  const st = previewPetState;
  const pet = previewPet;
  const shouldShow = Boolean(st?.visible || previewBubblePayload || previewWalking);
  if (!st || !pet || !shouldShow) {
    mount.replaceChildren();
    return;
  }

  const px = previewPetPixels(st.petSize);
  if (!previewPetPos) {
    previewPetPos = defaultPreviewPetPos(st.corner, px);
    previewHomePos = { ...previewPetPos };
  }
  const maxX = Math.max(8, window.innerWidth - px - 8);
  const maxY = Math.max(46, window.innerHeight - px - 28);
  if (!previewAmbush) {
    // (During an ambush the pet waits above the top edge, out of sight, on purpose.)
    previewPetPos.x = Math.max(8, Math.min(maxX, previewPetPos.x));
    previewPetPos.y = Math.max(46, Math.min(maxY, previewPetPos.y));
  }

  const onRightHalf = previewPetPos.x + px / 2 >= window.innerWidth / 2;
  const nearTop = previewPetPos.y < 140;
  const side: 'left' | 'right' = onRightHalf ? 'left' : 'right';
  const vertical: 'bottom' | 'top' = nearTop ? 'top' : 'bottom';

  let dock = document.getElementById('previewPetDock');
  if (!dock) {
    dock = document.createElement('div');
    dock.id = 'previewPetDock';
    dock.className = 'preview-pet-dock';
    mount.replaceChildren(dock);
  }
  dock.classList.toggle('walking-glide', glide || previewWalking);
  dock.classList.toggle('ambush-anchor', previewAmbush);
  dock.classList.toggle('ambush', previewAmbush && Boolean(previewBubblePayload));
  dock.dataset.side = side;
  dock.dataset.vertical = vertical;

  // Position dock anchored strictly to pet's top-left (previewPetPos.x, previewPetPos.y)
  const dockContent: HTMLElement[] = [];

  if (previewBubblePayload) {
    const bp = previewBubblePayload;
    const bubble = document.createElement('div');
    bubble.className = 'preview-bubble';
    const p = document.createElement('p');
    p.textContent = bp.text;
    if (previewAmbush) {
      const shout = document.createElement('p');
      shout.className = 'shout';
      shout.textContent = t(bp.lang, 'ambushShout');
      bubble.append(shout);
    }

    const row = document.createElement('div');
    row.className = 'row';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn-solid';
    okBtn.textContent = bp.offerBreak ? t(bp.lang, 'backToWork') : t(bp.lang, 'ok');
    okBtn.onclick = () => {
      if (bp.offerBreak) host.nudgeAnswered();
      dismissPreviewBubbleAndWalkHome();
    };
    row.append(okBtn);

    if (bp.offerBreak) {
      const brk = document.createElement('button');
      brk.type = 'button';
      brk.className = 'btn-soft';
      brk.textContent = t(bp.lang, 'break5');
      brk.onclick = () => {
        host.break5();
        dismissPreviewBubbleAndWalkHome();
      };
      row.append(brk);
    }
    if (bp.allowTarget) {
      const allow = document.createElement('button');
      allow.type = 'button';
      allow.className = 'btn-soft';
      allow.textContent = t(bp.lang, 'allowOnce');
      allow.onclick = () => {
        host.nudgeAnswered();
        if (bp.allowTarget) host.allow(bp.allowTarget);
        dismissPreviewBubbleAndWalkHome();
      };
      row.append(allow);
      if (bp.alwaysAllowLabel) {
        const always = document.createElement('button');
        always.type = 'button';
        always.className = 'btn-soft';
        always.textContent = bp.alwaysAllowLabel;
        always.onclick = () => {
          host.nudgeAnswered();
          if (bp.allowTarget) host.alwaysAllow(bp.allowTarget);
          dismissPreviewBubbleAndWalkHome();
        };
        row.append(always);
      }
    }

    bubble.append(p, row);
    dockContent.push(bubble);
  } else if (previewQuickMenuOpen) {
    const menu = document.createElement('div');
    menu.className = 'preview-qmenu';
    const motBtn = document.createElement('button');
    motBtn.type = 'button';
    motBtn.textContent = t(st.lang, 'petMenuMotivate');
    motBtn.onclick = () => {
      previewQuickMenuOpen = false;
      host.motivate();
    };
    menu.append(motBtn);
    if (st.hasSession) {
      const pauseBtn = document.createElement('button');
      pauseBtn.type = 'button';
      pauseBtn.textContent = st.isPaused ? t(st.lang, 'resume') : t(st.lang, 'pause');
      pauseBtn.onclick = () => {
        previewQuickMenuOpen = false;
        host.togglePause();
      };
      menu.append(pauseBtn);
    }
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = t(st.lang, 'petMenuReset');
    resetBtn.onclick = () => {
      previewQuickMenuOpen = false;
      host.resetPosition();
    };
    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'danger';
    hideBtn.textContent = t(st.lang, 'petMenuHide');
    hideBtn.onclick = () => {
      previewQuickMenuOpen = false;
      host.hidePet();
    };
    menu.append(resetBtn, hideBtn);
    dockContent.push(menu);
  }

  const col = document.createElement('div');
  col.className = 'preview-pet-col';
  const hearts = document.createElement('div');
  hearts.className = 'preview-pet-hearts';
  const actor = document.createElement('div');
  actor.className =
    'preview-pet-actor' +
    (previewPetDragging ? ' dragging' : '') +
    (previewWalking ? ' walking' : '');
  if (previewFacing) actor.dataset.facing = previewFacing;
  actor.title = t(st.lang, 'petDragHint');

  const sprite = document.createElement('div');
  sprite.className = 'pet-sprite';
  const activeMood: Mood = previewWalking
    ? 'alert'
    : previewBubblePayload
      ? previewBubblePayload.mood
      : Date.now() < previewPatMoodUntil
        ? 'happy'
        : st.mood;
  sprite.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, activeMood, px));
  actor.append(sprite);
  col.append(hearts, actor);

  if (st.hasSession && st.timer) {
    const pill = document.createElement('div');
    pill.className = 'preview-pet-timer';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.dataset.status = st.status;
    const tm = document.createElement('span');
    tm.className = 'time';
    tm.textContent = fmtClock(timerLeftMs(st.timer, Date.now()));
    pill.append(dot, tm);
    col.append(pill);
  }

  // Drag & pat interaction on the preview pet
  const attachDrag = (el: HTMLElement) => {
    el.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = previewPetPos?.x ?? 0;
      const origY = previewPetPos?.y ?? 0;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) > 4) {
          moved = true;
          previewPetDragging = true;
          actor.classList.add('dragging');
        }
        if (moved) {
          previewPetPos = {
            x: Math.max(8, Math.min(window.innerWidth - px - 8, origX + dx)),
            y: Math.max(46, Math.min(window.innerHeight - px - 28, origY + dy)),
          };
          positionPreviewDock(dock!, px);
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        previewPetDragging = false;
        actor.classList.remove('dragging');
        if (!moved) {
          if (previewQuickMenuOpen) {
            previewQuickMenuOpen = false;
            renderPreviewDesktopPet();
          } else {
            previewPatMoodUntil = Date.now() + 2200;
            playChime('back', st.soundEnabled);
            renderPreviewDesktopPet();
            const liveActor = document.querySelector<HTMLElement>('.preview-pet-actor');
            const liveHearts = document.querySelector<HTMLElement>('.preview-pet-hearts');
            liveActor?.classList.add('patted');
            if (liveHearts) {
              ['♥', '♥', '♥'].forEach((sym, i) => {
                const h = document.createElement('span');
                h.className = 'preview-pet-heart';
                h.textContent = sym;
                h.style.left = `${20 + i * 26}%`;
                h.style.animationDelay = `${i * 70}ms`;
                liveHearts.append(h);
                window.setTimeout(() => h.remove(), 1000);
              });
            }
            window.setTimeout(() => renderPreviewDesktopPet(), 2250);
          }
        } else {
          // User dragged pet manually — save as new resting home position
          if (previewPetPos) previewHomePos = { ...previewPetPos };
          previewAwayFromHome = false;
          renderPreviewDesktopPet();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    el.oncontextmenu = (e) => {
      e.preventDefault();
      previewBubblePayload = null;
      previewQuickMenuOpen = !previewQuickMenuOpen;
      renderPreviewDesktopPet();
    };
  };

  attachDrag(actor);

  dockContent.push(col);
  dock.replaceChildren(...dockContent);
  positionPreviewDock(dock, px);
}

function positionPreviewDock(dock: HTMLElement, px: number): void {
  if (!previewPetPos) return;
  if (dock.classList.contains('ambush-anchor')) {
    // Always anchored by left/top so the drop and the walk glide; the shout hangs centered.
    const shouting = dock.classList.contains('ambush');
    dock.style.right = 'auto';
    dock.style.bottom = 'auto';
    dock.style.left = `${shouting ? previewPetPos.x + px / 2 : previewPetPos.x}px`;
    dock.style.top = `${previewPetPos.y}px`;
    dock.style.transform = shouting ? 'translateX(-50%)' : '';
    return;
  }
  dock.style.transform = '';
  const side = dock.dataset.side;
  const vertical = dock.dataset.vertical;
  if (side === 'left') {
    dock.style.left = 'auto';
    dock.style.right = `${Math.max(8, window.innerWidth - previewPetPos.x - px)}px`;
  } else {
    dock.style.right = 'auto';
    dock.style.left = `${previewPetPos.x}px`;
  }
  if (vertical === 'top') {
    dock.style.bottom = 'auto';
    dock.style.top = `${previewPetPos.y}px`;
  } else {
    dock.style.top = 'auto';
    dock.style.bottom = `${Math.max(8, window.innerHeight - previewPetPos.y - px - 22)}px`;
  }
}

/** Start listening for the app's pet events. Called once, only outside Tauri. */
export function installPreviewPet(h: PreviewPetHost): PreviewPetUi {
  host = h;
  window.addEventListener('popout:preview-pet-sync', (ev) => {
    previewPetState = (ev as CustomEvent<DesktopPetState>).detail;
    if (previewPetState.pet) previewPet = previewPetState.pet;
    renderPreviewDesktopPet();
    syncPreviewTimerTick();
  });

  window.addEventListener('popout:preview-overlay', (ev) => {
    const payload = (ev as CustomEvent<OverlayPayload>).detail;
    previewQuickMenuOpen = false;
    clearTimeout(previewBubbleTimer);
    clearTimeout(previewWalkTimer);

    const showAfterArrival = () => {
      previewWalking = false;
      previewFacing = null;
      previewBubblePayload = payload;
      renderPreviewDesktopPet(false);
      if (payload.autoHide > 0) {
        previewBubbleTimer = window.setTimeout(() => {
          dismissPreviewBubbleAndWalkHome();
        }, payload.autoHide * 1000);
      }
    };

    if (payload.walkIn && previewPetState) {
      const px = previewPetPixels(previewPetState.petSize);
      if (!previewPetPos) previewPetPos = defaultPreviewPetPos(previewPetState.corner, px);
      if (!previewAwayFromHome) previewHomePos = { ...previewPetPos };
      const home = previewHomePos ?? previewPetPos;
      const midX = Math.round(window.innerWidth / 2);
      const top = 52;
      const cornerX = home.x + px / 2 >= midX ? window.innerWidth - px - 16 : 16;
      const target = { x: midX - Math.round(px / 2), y: top };
      const door = { x: cornerX, y: -px - 12 };

      // Vanish from home and wait above the top corner...
      previewBubblePayload = null;
      previewAwayFromHome = true;
      previewAmbush = true;
      previewAmbushDoor = door;
      previewWalking = true;
      previewFacing = target.x < cornerX ? 'left' : 'right';
      previewPetPos = { ...door };
      renderPreviewDesktopPet(false);
      // ...drop in all of a sudden...
      requestAnimationFrame(() => {
        previewPetPos = { x: cornerX, y: top };
        document.getElementById('previewPetDock')?.classList.add('ambush-drop');
        renderPreviewDesktopPet(true);
        // ...look around for a beat, then walk to the top middle.
        previewWalkTimer = window.setTimeout(() => {
          document.getElementById('previewPetDock')?.classList.remove('ambush-drop');
          previewPetPos = { ...target };
          renderPreviewDesktopPet(true);
          previewWalkTimer = window.setTimeout(showAfterArrival, 760);
        }, 420);
      });
      return;
    }

    showAfterArrival();
  });

  window.addEventListener('popout:preview-bubble-dismiss', () => {
    dismissPreviewBubbleAndWalkHome();
  });

  window.addEventListener('popout:preview-pet-reset', () => {
    previewAmbush = false;
    previewAmbushDoor = null;
    previewPetPos = null;
    previewHomePos = null;
    previewAwayFromHome = false;
    previewWalking = false;
    previewFacing = null;
    renderPreviewDesktopPet();
  });

  window.addEventListener('resize', () => renderPreviewDesktopPet());

  return {
    closeAll() {
      if (previewAmbush) {
        dismissPreviewBubbleAndWalkHome();
        return;
      }
      previewBubblePayload = null;
      previewQuickMenuOpen = false;
      renderPreviewDesktopPet();
    },
  };
}
