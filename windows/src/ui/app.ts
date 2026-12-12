// pop_OUT for Windows — Main Window Controller (100x Flagship UI)
// Coordinates Win32 active-window events, session engine, horological chronometer,
// ambient offline soundscapes, floating pet overlay, Windows system tray,
// 5-language i18n (with Arabic RTL), 4 curated themes, and local insights.
import { react, type BrainEvent } from '../shared/brain.ts';
import {
  CATALOG,
  createIconElement,
  resolveVisualItem,
  type CatalogCategory,
} from '../shared/catalog.ts';
import {
  applyOsShield,
  clearOsShield,
  closeOrHideWindow,
  dismissPetBubble,
  enforceWindowShield,
  exitReady,
  getActiveWindow,
  getShieldStatus,
  getWindowsAutostart,
  hideToTray,
  isTauriEnv,
  isUserBusy,
  listRunningApps,
  loadActiveSession,
  loadPersistedState,
  onActiveWindowChanged,
  onAppExiting,
  onPowerResume,
  onPowerSuspend,
  onUserReturned,
  onOverlayAction,
  onPetMoved,
  onTrayCommand,
  recordAllowedWindow,
  resetDesktopPetPosition,
  saveActiveSession,
  savePersistedState,
  watchUserReturn,
  setCompactWindowMode,
  setMinimizeToTrayPref,
  setWindowsAutostart,
  showPetOverlay,
  syncDesktopPet,
  updateTrayState,
} from '../shared/bridge.ts';
import {
  allowTargetInSession,
  checkpointSession,
  computeInsights,
  createSession,
  focusScorePercent,
  liveFocusedMs,
  mergeSessionIntoHistory,
  nextDeadlineMs,
  pauseSession,
  restoreSession,
  resumeSession,
  scrubLegacyDistractions,
  secondsUntilNudge,
} from '../shared/engine.ts';
import { applyDirection, fmtMinutes as fmtMinutesIn, LANGUAGES, t, type Key } from '../shared/i18n.ts';
import {
  defaultPresets,
  normalizeEntry,
  OTHER_APP_KEY,
  OTHER_LEGACY_KEY,
  OTHER_SITE_KEY,
} from '../shared/match.ts';
import {
  importErrorText,
  buildPrompt,
  loadBuiltinPets,
  manifestFor,
  MOODS,
  normalizeSheet,
  safeCustomPetId,
  slug,
  spriteStyle,
  validateManifest,
} from '../shared/pets.ts';
import { debounce } from '../shared/debounce.ts';
import { Evaluator, type EvaluationResult } from '../shared/evaluation.ts';
import { prefersReducedMotion, shouldWalkIn } from '../shared/motion.ts';
import { mayShowScheduledMotivation, wantsMotivationTimer } from '../shared/motivation.ts';
import { keepNudgeMirror, type NudgeMirror } from '../shared/nudge.ts';
import { createPetSyncer, fmtClock, petTimer, timerLeftMs } from '../shared/petsync.ts';
import { buildShieldPlan, validateIpOrCidr } from '../shared/shield.ts';
import { playChime, setAmbientSound, stopAmbient } from '../shared/sound.ts';
import type {
  ActiveWindow,
  AmbientSound,
  BlockMode,
  DesktopPetState,
  Lang,
  Mood,
  OverlayCorner,
  OverlayPayload,
  PersistedState,
  PetSize,
  Preset,
  RunningApp,
  Session,
  ShieldApplyResult,
  ShieldStatus,
  StoredPet,
  Theme,
} from '../shared/types.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RING_CIRCUMFERENCE = 2 * Math.PI * 104; // r=104 -> 653.45

let state: PersistedState;
let builtinPets: StoredPet[] = [];
let session: Session | null = null;
let latestWindow: ActiveWindow | null = null;
let runningApps: RunningApp[] = [];
let activeTab: 'focus' | 'presets' | 'pets' | 'insights' | 'settings' = 'focus';
let selectedPresetId = '';
let activePresetEditorId = '';
let previewPetsMood: Mood = 'happy';
let compactMode = false;
let stopConfirmUntil = 0;
let clearConfirmUntil = 0;
let sessionDeadlineTimer: number | undefined;
let visualClockTimer: number | undefined;
let motivationTimer: number | undefined;
let lastTraySync = 0;
let previewSimMode: 'vscode' | 'youtube' | 'discord' | 'idle' = 'vscode';
let shieldStatus: ShieldStatus = {
  osActive: false,
  domainsCount: 0,
  ipsCount: 0,
  domains: [],
  ips: [],
  expiresAtMs: null,
  staleRecovery: false,
  isElevated: false,
};
let shieldNoticeMsg = '';
let shieldNoticeTimer: number | undefined;
/** Set while Windows is asked to add or remove the network block (UAC prompt, then netsh). */
let shieldBusy: 'applying' | 'clearing' | null = null;
/** Network-block changes run one after another, never two UAC prompts at once. */
let shieldQueue: Promise<unknown> = Promise.resolve();
/** One-off notice shown above the views until the user dismisses it. */
let appNotice: { key: Key; vars?: Record<string, string | number> } | null = null;
let lastSessionSaveAt = 0;
/** Whether the one-shot "mouse moved" watch is armed (only while the session is idle). */
let watchingReturn = false;
/** Between event-driven checkpoints (status changes, nudges, pauses) save at most once a minute. */
const SESSION_CHECKPOINT_MS = 60_000;

function allPets(): StoredPet[] {
  return [...builtinPets, ...state.customPets];
}

function currentPet(): StoredPet {
  const list = allPets();
  return list.find((p) => p.manifest.id === state.settings.petId) ?? list[0];
}

function resolvedTheme(): Exclude<Theme, 'auto'> {
  if (state.settings.theme !== 'auto') return state.settings.theme;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'obsidian';
}

function applyTheme(): void {
  document.documentElement.dataset.theme = resolvedTheme();
}

function fmtMinutes(min: number): string {
  return fmtMinutesIn(state.settings.lang, min);
}

function moodForSession(s: Session | null): Mood {
  if (!s) return 'idle';
  if (s.done) return 'celebrate';
  if (s.status === 'distracted') return s.streakNudges > 0 ? 'annoyed' : 'alert';
  if (s.status === 'focus') return 'happy';
  return 'idle';
}

function setPetEl(el: HTMLElement, pet: StoredPet, mood: Mood, size: number): void {
  const baseClass = el.className.split(' ')[0] || 'pet';
  el.className = `${baseClass} pet-sprite`;
  el.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, mood, size));
}

async function persist(): Promise<void> {
  await savePersistedState(state);
}

/**
 * Dragging the pet reports a new position for every step of the mouse. Saving state.json (with
 * any imported pet images in it) for each one meant dozens of full rewrites per drag; now it's
 * saved once, half a second after the pet stops moving.
 */
const persistPetPosition = debounce(persist, 500);

/**
 * Save the running session to its own small file, so a crash, reboot or update can resume it.
 * `force` for real changes (status, nudge, pause); otherwise at most once a minute. Either way it
 * only runs when the session is evaluated, which is already event-driven.
 */
function saveSessionCheckpoint(force: boolean): void {
  const now = Date.now();
  if (!force && now - lastSessionSaveAt < SESSION_CHECKPOINT_MS) return;
  lastSessionSaveAt = now;
  void saveActiveSession(session && !session.done ? session : null);
}

/** Add a finished (or abandoned) session to history and clear its checkpoint. */
async function bankIntoHistory(s: Session, completed: boolean, at: number): Promise<void> {
  state.history = mergeSessionIntoHistory(state.history, s, completed, at);
  // Saved together with history, so a crash before the checkpoint is cleared can't count it twice.
  state.lastBankedSessionStart = s.startedAt;
  await persist();
  lastSessionSaveAt = Date.now();
  await saveActiveSession(null);
}

// ==================== HOROLOGICAL 60-TICK WATCH BEZEL ====================

function buildChronometerTicks(): void {
  const g = document.getElementById('ringTicks');
  if (!g || g.childElementCount > 0) return;
  const ns = 'http://www.w3.org/2000/svg';
  const cx = 130;
  const cy = 130;
  for (let i = 0; i < 60; i++) {
    const isMajor = i % 5 === 0;
    const angle = (i / 60) * Math.PI * 2;
    const rOuter = 119;
    const rInner = isMajor ? 113.5 : 116;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (cx + Math.cos(angle) * rInner).toFixed(2));
    line.setAttribute('y1', (cy + Math.sin(angle) * rInner).toFixed(2));
    line.setAttribute('x2', (cx + Math.cos(angle) * rOuter).toFixed(2));
    line.setAttribute('y2', (cy + Math.sin(angle) * rOuter).toFixed(2));
    if (isMajor) line.setAttribute('class', 'major');
    g.append(line);
  }
}

// ==================== I18N & HEADER ====================

function applyTranslations(): void {
  const lang = state.settings.lang;
  applyDirection(lang);
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as Key;
    el.textContent = t(lang, key);
  });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder as Key;
    el.placeholder = t(lang, key);
  });
  // Buttons that show only an icon still need a name screen readers can say.
  document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(lang, el.dataset.i18nAria as Key));
  });

  const info = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
  $('quickLangBtn').textContent = info.nativeName;
  $('compactBtn').title = t(lang, 'compactMode');
  $('compactBtn').setAttribute('aria-label', t(lang, 'compactMode'));
  $('expandBtn').title = t(lang, 'expandMode');
  $('expandBtn').setAttribute('aria-label', t(lang, 'expandMode'));
  $('trayBtn').title = t(lang, 'hideToTray');
  $('trayBtn').setAttribute('aria-label', t(lang, 'hideToTray'));
  $('closeBtn').title = t(lang, 'closeWindow');
  $('closeBtn').setAttribute('aria-label', t(lang, 'closeWindow'));
  $('previewChip').textContent = t(lang, 'simulationBadge');
}

// ==================== AMBIENT SOUNDSCAPE PILLS ====================

function renderAmbientPills(): void {
  const lang = state.settings.lang;
  const options: Array<{ id: AmbientSound; key: Key }> = [
    { id: 'off', key: 'ambientOff' },
    { id: 'rain', key: 'ambientRain' },
    { id: 'brown', key: 'ambientBrown' },
    { id: 'drone', key: 'ambientDrone' },
  ];

  const fillContainer = (id: string) => {
    const box = $(id);
    const nodes = options.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'amb-chip' + (state.settings.ambientSound === opt.id ? ' active' : '');
      btn.textContent = t(lang, opt.key);
      btn.onclick = async () => {
        state.settings.ambientSound = opt.id;
        setAmbientSound(opt.id, state.settings.ambientVolume);
        await persist();
        renderAmbientPills();
      };
      return btn;
    });
    box.replaceChildren(...nodes);
  };

  fillContainer('ambientPillsSetup');
  fillContainer('ambientPillsRun');
}

// ==================== FLOATING DRAGGABLE DESKTOP PET ====================

function buildDesktopPetState(now: number, pet: StoredPet): DesktopPetState {
  const hasSession = Boolean(session && !session.done);
  return {
    visible: state.settings.desktopPetEnabled,
    petId: pet.manifest.id,
    mood: moodForSession(session),
    lang: state.settings.lang,
    theme: resolvedTheme(),
    corner: state.settings.overlayCorner,
    petSize: state.settings.petSize,
    petPosition: state.settings.petPosition,
    status: session ? (session.done ? 'focus' : session.status) : 'ready',
    timer: petTimer(session, now, state.settings.idleMinutes),
    hasSession,
    isPaused: session?.status === 'paused',
    soundEnabled: state.settings.soundEnabled,
  };
}

/** Sends the pet a snapshot only when something it shows changed (it counts its timer itself). */
const petSyncer = createPetSyncer((petState) => void syncDesktopPet(petState));

function pushDesktopPetSync(force = false): void {
  const pet = currentPet();
  if (!pet) return;
  petSyncer.push(buildDesktopPetState(Date.now(), pet), pet, force);
}

async function setDesktopPetEnabled(enabled: boolean): Promise<void> {
  state.settings.desktopPetEnabled = enabled;
  await persist();
  renderDesktopPetControls();
  syncMotivationTimer();
  pushDesktopPetSync(true);
}

async function setDesktopPetSize(size: PetSize): Promise<void> {
  state.settings.petSize = size;
  await persist();
  renderDesktopPetControls();
  pushDesktopPetSync(true);
}

async function handleResetPetPosition(): Promise<void> {
  state.settings.petPosition = null;
  previewPetPos = null;
  const pos = await resetDesktopPetPosition(state.settings.overlayCorner, state.settings.petSize);
  if (pos) state.settings.petPosition = pos;
  await persist();
  pushDesktopPetSync(true);
}

function renderDesktopPetControls(): void {
  const lang = state.settings.lang;
  const enabled = state.settings.desktopPetEnabled;
  const tbBtn = $('desktopPetBtn');
  tbBtn.classList.toggle('active', enabled);
  tbBtn.setAttribute('aria-pressed', String(enabled));

  $<HTMLInputElement>('petsDesktopToggle').checked = enabled;
  $<HTMLInputElement>('desktopPetToggle').checked = enabled;

  const sizes: Array<{ id: PetSize; key: Key }> = [
    { id: 'sm', key: 'petSizeSm' },
    { id: 'md', key: 'petSizeMd' },
    { id: 'lg', key: 'petSizeLg' },
  ];
  for (const id of ['petsSizePills', 'settingsSizePills']) {
    const box = $(id);
    const pills = sizes.map((sz) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'size-pill' + (state.settings.petSize === sz.id ? ' active' : '');
      btn.textContent = t(lang, sz.key);
      btn.onclick = () => void setDesktopPetSize(sz.id);
      return btn;
    });
    box.replaceChildren(...pills);
  }
}

/** The distraction nudge still on screen, if any (id null in browser preview mode). */
let openNudge: { id: number | null } | null = null;

/**
 * Close a nudge the user has already acted on (went back to work through Alt-Tab or the
 * taskbar, paused, or ended the session). Nudges don't auto-close quickly, so without this the
 * pet could stay in the middle of the screen. Rust ignores the id if that bubble is gone.
 */
function closeOpenNudge(): void {
  if (!openNudge) return;
  const { id } = openNudge;
  openNudge = null;
  void dismissPetBubble(id);
}

/** The nudge shown in the main window and the tray too (see nudge.ts). */
let nudgeMirror: NudgeMirror | null = null;
/** Focus moved to the copy once already, the first time the main window came to the front. */
let nudgeMirrorFocused = false;

function setNudgeMirror(next: NudgeMirror | null): void {
  if (next === nudgeMirror) return;
  nudgeMirror = next;
  nudgeMirrorFocused = false;
  renderNudgeBanner();
  syncTray(Date.now(), true);
}

/** The user answered the nudge (main window, tray or the pet): close it everywhere. */
function answerNudge(): void {
  closeOpenNudge();
  setNudgeMirror(null);
}

function renderNudgeBanner(): void {
  const banner = $('nudgeBanner');
  const mirror = nudgeMirror;
  if (!mirror) {
    banner.hidden = true;
    return;
  }
  const lang = state.settings.lang;
  $('nudgeBannerText').textContent = mirror.text;
  const button = (label: string, cls: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.onclick = onClick;
    return b;
  };
  const actions = [button(t(lang, 'backToWork'), 'btn-solid sm', answerNudge)];
  if (mirror.offerBreak) actions.push(button(t(lang, 'break5'), 'btn-soft sm', handleBreak5));
  const target = mirror.allowTarget;
  if (target) {
    actions.push(
      button(t(lang, 'allowOnce'), 'btn-soft sm', () => {
        answerNudge();
        handleAllowTarget(target);
      }),
    );
  }
  $('nudgeBannerActions').replaceChildren(...actions);
  banner.hidden = false;
}

/** Coming to the main window with a nudge waiting: move focus to it once, so it is read out. */
function focusNudgeOnArrival(): void {
  if (!nudgeMirror || nudgeMirrorFocused || document.hidden) return;
  nudgeMirrorFocused = true;
  $('nudgeBanner').focus();
}

async function triggerOverlayEvent(event: BrainEvent): Promise<void> {
  const pet = currentPet();
  if (!pet) return;
  // A milestone cheer can wait: never over a full-screen app, game or presentation.
  if (event.kind === 'milestone' && (await isUserBusy())) return;
  const reaction = react(event, state.settings.lang);
  const walkIn = shouldWalkIn(event.kind, state.settings.walkOnDistraction, prefersReducedMotion());
  const kind: OverlayPayload['kind'] =
    event.kind === 'motivate'
      ? 'motivate'
      : event.kind === 'milestone'
        ? 'milestone'
        : event.kind === 'done'
          ? 'done'
          : event.kind === 'back'
            ? 'back'
            : 'nudge';

  const payload: OverlayPayload = {
    text: reaction.text,
    mood: reaction.mood,
    pet,
    lang: state.settings.lang,
    theme: resolvedTheme(),
    corner: state.settings.overlayCorner,
    petSize: state.settings.petSize,
    offerBreak: reaction.offerBreak,
    allowTarget: reaction.allowTarget,
    autoHide: reaction.autoHide,
    soundEnabled: state.settings.soundEnabled,
    walkIn,
    kind,
  };
  const showId = await showPetOverlay(payload);
  // Any new bubble replaces the previous one; only a distraction nudge needs closing later.
  openNudge = event.kind === 'distracted' ? { id: showId } : null;
  if (event.kind === 'distracted') {
    setNudgeMirror({ text: reaction.text, offerBreak: reaction.offerBreak, allowTarget: reaction.allowTarget });
  } else if (event.kind === 'back' || event.kind === 'done') {
    setNudgeMirror(null);
  }
  if (!isTauriEnv()) {
    const chime =
      event.kind === 'done'
        ? 'done'
        : event.kind === 'milestone'
          ? 'milestone'
          : event.kind === 'back' || event.kind === 'motivate'
            ? 'back'
            : 'nudge';
    playChime(chime, state.settings.soundEnabled);
  }
}

/**
 * A cheerful line from the pet. Asked for by the user ("Say one now", the pet's menu): always.
 * From the timer: only while focus time is counted and nothing is full screen (see motivation.ts).
 */
async function triggerMotivationalBubble(source: 'user' | 'timer'): Promise<void> {
  if (source === 'timer' && !mayShowScheduledMotivation(state.settings, session, await isUserBusy())) return;
  await triggerOverlayEvent({
    kind: 'motivate',
    customPhrases: state.settings.motivationPhrases,
  });
}

/** Arm the motivation timer while a session runs, stop it otherwise. Called on every status change. */
function syncMotivationTimer(): void {
  const want = wantsMotivationTimer(state.settings, session);
  if (!want && motivationTimer !== undefined) {
    clearTimeout(motivationTimer);
    motivationTimer = undefined;
  } else if (want && motivationTimer === undefined) {
    motivationTimer = window.setTimeout(() => {
      motivationTimer = undefined;
      void triggerMotivationalBubble('timer');
      syncMotivationTimer();
    }, state.settings.motivationIntervalMin * 60_000);
  }
}

/** The interval changed: start counting again with the new one. */
function restartMotivationTimer(): void {
  clearTimeout(motivationTimer);
  motivationTimer = undefined;
  syncMotivationTimer();
}

// ---------- Interactive Freely-Draggable Preview Desktop Pet (Browser Mode) ----------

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
  if (isTauriEnv()) return;
  const mount = $('previewOverlayMount');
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
  previewPetPos.x = Math.max(8, Math.min(maxX, previewPetPos.x));
  previewPetPos.y = Math.max(46, Math.min(maxY, previewPetPos.y));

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

    const row = document.createElement('div');
    row.className = 'row';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn-solid';
    okBtn.textContent = bp.offerBreak ? t(bp.lang, 'backToWork') : t(bp.lang, 'ok');
    okBtn.onclick = () => {
      if (bp.offerBreak) setNudgeMirror(null);
      dismissPreviewBubbleAndWalkHome();
    };
    row.append(okBtn);

    if (bp.offerBreak) {
      const brk = document.createElement('button');
      brk.type = 'button';
      brk.className = 'btn-soft';
      brk.textContent = t(bp.lang, 'break5');
      brk.onclick = () => {
        handleBreak5();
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
        setNudgeMirror(null);
        if (bp.allowTarget) handleAllowTarget(bp.allowTarget);
        dismissPreviewBubbleAndWalkHome();
      };
      row.append(allow);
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
      void triggerMotivationalBubble('user');
    };
    menu.append(motBtn);
    if (st.hasSession) {
      const pauseBtn = document.createElement('button');
      pauseBtn.type = 'button';
      pauseBtn.textContent = st.isPaused ? t(st.lang, 'resume') : t(st.lang, 'pause');
      pauseBtn.onclick = () => {
        previewQuickMenuOpen = false;
        handleTogglePause();
      };
      menu.append(pauseBtn);
    }
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = t(st.lang, 'petMenuReset');
    resetBtn.onclick = () => {
      previewQuickMenuOpen = false;
      void handleResetPetPosition();
    };
    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'danger';
    hideBtn.textContent = t(st.lang, 'petMenuHide');
    hideBtn.onclick = () => {
      previewQuickMenuOpen = false;
      void setDesktopPetEnabled(false);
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
              ['♥', '✦', '♥'].forEach((sym, i) => {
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

// ==================== SESSION LIFECYCLE ====================

function buildSimulatedWindow(): ActiveWindow {
  const now = Date.now();
  switch (previewSimMode) {
    case 'youtube':
      return {
        processName: 'msedge.exe',
        windowTitle: 'lofi hip hop beats - YouTube - Microsoft\u200b Edge',
        exePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        isSelf: false,
        idleSeconds: 0,
        timestamp: now,
      };
    case 'discord':
      return {
        processName: 'Discord.exe',
        windowTitle: '#general - Discord',
        exePath: 'C:\\Users\\Adnan\\AppData\\Local\\Discord\\Discord.exe',
        isSelf: false,
        idleSeconds: 0,
        timestamp: now,
      };
    case 'idle':
      return {
        processName: 'Code.exe',
        windowTitle: 'app.ts - pop_OUT - Visual Studio Code',
        exePath: '',
        isSelf: false,
        idleSeconds: state.settings.idleMinutes * 60 + 15,
        timestamp: now,
      };
    default:
      return {
        processName: 'Code.exe',
        windowTitle: 'app.ts - pop_OUT - Visual Studio Code',
        exePath: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
        isSelf: false,
        idleSeconds: 0,
        timestamp: now,
      };
  }
}

function startVisualClockLoop(): void {
  stopVisualClockLoop();
  if (!session || session.done || document.hidden) return;
  visualClockTimer = window.setInterval(() => {
    if (!session || session.done || document.hidden) {
      stopVisualClockLoop();
      return;
    }
    // Pure UI-only clock frame update: zero OS polling, zero IPC.
    renderFocusView();
  }, 1000);
}

function stopVisualClockLoop(): void {
  if (visualClockTimer !== undefined) {
    clearInterval(visualClockTimer);
    visualClockTimer = undefined;
  }
}

function scheduleNextSessionDeadline(): void {
  if (sessionDeadlineTimer !== undefined) {
    clearTimeout(sessionDeadlineTimer);
    sessionDeadlineTimer = undefined;
  }
  if (!session || session.done) return;

  const now = Date.now();
  const next = nextDeadlineMs(session, state.settings, latestWindow, now);
  if (!next) return;

  // A timer that fires late after sleep needs no special case here: the engine itself skips
  // any gap longer than the deadlines it schedules (see maxObservedGapMs).
  sessionDeadlineTimer = window.setTimeout(() => {
    sessionDeadlineTimer = undefined;
    void runEvaluationStep(false, next.checkIdle);
  }, next.delayMs);
}

/** Arm the "user is back" watch only while idle, so nothing listens to the mouse otherwise. */
function syncReturnWatch(): void {
  const want = Boolean(session && !session.done && session.status === 'idle');
  if (want === watchingReturn) return;
  watchingReturn = want;
  void watchUserReturn(want);
}

function startSessionTickLoop(): void {
  scheduleNextSessionDeadline();
  startVisualClockLoop();
}

function stopSessionTickLoop(): void {
  if (sessionDeadlineTimer !== undefined) {
    clearTimeout(sessionDeadlineTimer);
    sessionDeadlineTimer = undefined;
  }
  stopVisualClockLoop();
  syncReturnWatch();
}

/**
 * Session checks run one at a time through the evaluator (see evaluation.ts); this is where they
 * meet Windows (the active window, the Instant Shield) and the pet.
 */
const evaluator = new Evaluator({
  now: () => Date.now(),
  getSession: () => session,
  setSession: (next) => {
    session = next;
  },
  settings: () => state.settings,
  readWindow: async (fromOsEvent, checkIdle) => {
    if (!isTauriEnv()) {
      latestWindow = buildSimulatedWindow();
    } else if (!fromOsEvent && (checkIdle || !latestWindow)) {
      // Only query OS on exact idle deadline or initial snapshot — zero periodic polling.
      latestWindow = await getActiveWindow().catch(() => latestWindow);
    }
    return latestWindow;
  },
  recordAllowed: () => void recordAllowedWindow(),
  enforceShield: (intercept, closeApp) => enforceWindowShield(intercept.processName, closeApp),
  showEvent: (event) => triggerOverlayEvent(event),
  closeNudge: closeOpenNudge,
});

function runEvaluationStep(fromOsEvent: boolean, checkIdle = false): Promise<void> {
  return evaluator.run(fromOsEvent, checkIdle, afterEvaluation).then(() => undefined);
}

/** What the app does with a finished check: bank a completed session, save, plan the next check. */
async function afterEvaluation({ before, out, now, alive }: EvaluationResult): Promise<void> {
  if (out.justCompleted) {
    if (alive) {
      stopSessionTickLoop();
      stopAmbient();
    }
    // Banked even if the user already pressed "New session": the goal was reached.
    // Bank first: removing the network block can wait on a UAC prompt.
    await bankIntoHistory(out.session, true, now);
    renderInsights();
    renderShieldControls();
    renderPresetDeleteState();
    if (shieldStatus.osActive && !shieldBelongsToSession()) void removeOsShield('sessionEnd');
  } else if (alive && session) {
    syncReturnWatch();
    // Switching between two work apps changes nothing worth a write; the minute throttle covers it.
    saveSessionCheckpoint(
      out.events.length > 0 ||
        before.status !== session.status ||
        before.distractions !== session.distractions ||
        before.tempAllowed.length !== session.tempAllowed.length,
    );
    scheduleNextSessionDeadline();
    if (!document.hidden && visualClockTimer === undefined) {
      startVisualClockLoop();
    }
  }
  syncMotivationTimer();
  if (!alive) return;
  renderFocusView();
  syncTray(now);
}

function syncTray(now: number, force = false): void {
  if (!isTauriEnv()) return;
  if (!force && now - lastTraySync < 15_000) return;
  lastTraySync = now;
  const lang = state.settings.lang;
  if (!session) {
    void updateTrayState(`pop_OUT · ${t(lang, 'tagline')}`, lang, false, false);
    return;
  }
  const live = liveFocusedMs(session, now, state.settings.idleMinutes);
  const leftMin = Math.max(0, Math.ceil((session.goalMin * 60_000 - live) / 60_000));
  const statusTxt = session.done ? t(lang, 'doneTitle') : t(lang, `status_${session.status}` as Key);
  const tip = session.done
    ? `pop_OUT · ${statusTxt}`
    : `pop_OUT · ${leftMin}${t(lang, 'minutesShort')} ${t(lang, 'remainingLabel')} · ${statusTxt}`;
  void updateTrayState(tip, lang, session.status === 'paused', !session.done, nudgeMirror !== null);
}

async function startNewSession(task: string, presetId: string, goalMin: number): Promise<void> {
  const now = Date.now();
  state.lastPresetId = presetId;
  state.lastGoalMin = goalMin;
  await persist();

  if (state.settings.ambientSound !== 'off') {
    setAmbientSound(state.settings.ambientSound, state.settings.ambientVolume);
  }

  session = createSession(
    presetId,
    task,
    goalMin,
    now,
    state.settings.presets.find((p) => p.id === presetId),
  );
  stopConfirmUntil = 0;
  evaluator.resetForNewSession();

  if (state.settings.blockMode === 'strict') {
    const preset = state.settings.presets.find((p) => p.id === presetId);
    if (preset) {
      const plan = buildShieldPlan(preset, now + goalMin * 60_000 + 300_000);
      if (plan.domains.length > 0 || plan.ips.length > 0) {
        const res = await runShieldOp('applying', () => applyOsShield(plan));
        if (!res.ok) {
          // The Instant Shield (minimizing blocked windows) still works without admin rights.
          showTemporaryShieldNotice(
            t(state.settings.lang, res.cancelled ? 'shieldUacCancelled' : 'shieldApplyFailed'),
          );
        }
      }
    }
  }

  renderPresetDeleteState();
  latestWindow = isTauriEnv() ? await getActiveWindow().catch(() => null) : buildSimulatedWindow();
  await runEvaluationStep(true);
  saveSessionCheckpoint(true);
  startSessionTickLoop();
  syncTray(now, true);
}

function handleTogglePause(): void {
  if (!session || session.done) return;
  const now = Date.now();
  if (session.status === 'paused') {
    session = resumeSession(session, now);
    if (state.settings.ambientSound !== 'off') {
      setAmbientSound(state.settings.ambientSound, state.settings.ambientVolume);
    }
  } else {
    session = pauseSession(session, null, now, state.settings.idleMinutes);
    stopAmbient();
    closeOpenNudge();
  }
  saveSessionCheckpoint(true);
  syncReturnWatch();
  syncMotivationTimer();
  scheduleNextSessionDeadline();
  renderFocusView();
  syncTray(now, true);
  // Resuming from the tray or the pet's menu fires no window event, so check the window now
  // instead of waiting in "neutral" for the next app switch.
  if (session.status !== 'paused') void runEvaluationStep(false, true);
}

function handleBreak5(): void {
  if (!session || session.done) return;
  const now = Date.now();
  session = pauseSession(session, 5, now, state.settings.idleMinutes);
  stopAmbient();
  closeOpenNudge();
  saveSessionCheckpoint(true);
  syncReturnWatch();
  syncMotivationTimer();
  scheduleNextSessionDeadline();
  renderFocusView();
  syncTray(now, true);
}

function handleAllowTarget(target: string): void {
  if (!session || session.done) return;
  session = allowTargetInSession(session, target);
  void runEvaluationStep(true);
}

async function handleEndSession(force = false): Promise<void> {
  if (!session) return;
  const now = Date.now();
  if (!force && !session.done && now > stopConfirmUntil) {
    stopConfirmUntil = now + 3500;
    const btn = $('stopBtn');
    btn.classList.add('confirming');
    btn.textContent = t(state.settings.lang, 'stopConfirm');
    window.setTimeout(() => {
      if (Date.now() >= stopConfirmUntil) {
        btn.classList.remove('confirming');
        btn.textContent = t(state.settings.lang, 'stop');
      }
    }, 3600);
    return;
  }
  stopConfirmUntil = 0;
  $('stopBtn').classList.remove('confirming');
  $('stopBtn').textContent = t(state.settings.lang, 'stop');

  stopAmbient();
  closeOpenNudge();
  // Close and bank the session first: removing the network block can wait on a UAC prompt,
  // and the session must not keep reacting to window switches (or lose its minutes) meanwhile.
  const ending = session;
  session = null;
  stopSessionTickLoop();
  syncMotivationTimer();
  if (!ending.done) {
    await bankIntoHistory(ending, false, now);
    renderInsights();
  }
  renderPresetDeleteState();
  renderShieldControls();
  renderFocusView();
  syncTray(now, true);
  if (shieldStatus.osActive) await removeOsShield('sessionEnd');
}

async function handleTestPop(): Promise<void> {
  const task = session?.task || t(state.settings.lang, 'testPopTask');
  await triggerOverlayEvent({ kind: 'test', target: 'YouTube', task });
}

// ==================== RENDER: SIDEBAR, FOCUS VIEW & COMPACT BAR ====================

let lastDrawnSetupKey = '';
let lastDrawnRunKey = '';
let lastDrawnSidebarKey = '';

function renderSidebarCompanion(): void {
  const pet = currentPet();
  const lang = state.settings.lang;
  const summary = computeInsights(state.history, Date.now());
  const mood = moodForSession(session);
  const key = `${pet?.manifest.id}:${mood}`;
  if (pet && key !== lastDrawnSidebarKey) {
    lastDrawnSidebarKey = key;
    setPetEl($('sidebarPet'), pet, mood, 38);
  }
  if (pet) $('sidebarPetName').textContent = pet.manifest.name;
  $('sidebarMomentum').textContent = `${fmtMinutes(summary.todayMin)} · ${summary.streakDays}${t(lang, 'daysUnit')}`;

  // Home momentum pod
  $('homeTodayMin').textContent = fmtMinutes(summary.todayMin);
  $('homeStreak').textContent = `${summary.streakDays}${t(lang, 'daysUnit')}`;
  $('homeSessions').textContent = `${summary.sessionsDone} ${t(lang, 'sessionsDone').toLowerCase()}`;
}

function renderPresetPills(): void {
  const box = $('presetPills');
  if (!state.settings.presets.some((p) => p.id === selectedPresetId)) {
    selectedPresetId = state.settings.presets[0]?.id ?? '';
  }
  const nodes = state.settings.presets.map((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-pill' + (p.id === selectedPresetId ? ' active' : '');
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(p.id === selectedPresetId));

    const badge = document.createElement('span');
    badge.className = 'preset-emoji-badge';
    badge.textContent = p.emoji;

    const textCol = document.createElement('span');
    textCol.className = 'preset-pill-text';
    const nm = document.createElement('span');
    nm.className = 'pname';
    nm.textContent = p.name;

    const previewItems: Array<{ raw: string; isSite: boolean }> = [
      ...p.apps.slice(0, 3).map((raw) => ({ raw, isSite: false })),
      ...p.browserKeywords.slice(0, 2).map((raw) => ({ raw, isSite: true })),
    ].slice(0, 4);
    const totalCount = p.apps.length + p.browserKeywords.length;
    if (previewItems.length) {
      const iconRow = document.createElement('span');
      iconRow.className = 'preset-mini-icons';
      for (const entry of previewItems) {
        const vis = resolveVisualItem(entry.raw, entry.isSite);
        const mini = createIconElement(vis.svg, vis.color, vis.viewBox, vis.known, 'sm');
        mini.title = vis.label;
        iconRow.append(mini);
      }
      if (totalCount > previewItems.length) {
        const more = document.createElement('span');
        more.className = 'preset-mini-more';
        more.textContent = `+${totalCount - previewItems.length}`;
        iconRow.append(more);
      }
      textCol.append(nm, iconRow);
    } else {
      const sub = document.createElement('span');
      sub.className = 'psub';
      // Shown only for a preset with nothing in it yet.
      sub.textContent = t(state.settings.lang, 'presetPillEmpty');
      textCol.append(nm, sub);
    }
    btn.append(badge, textCol);
    btn.onclick = () => {
      selectedPresetId = p.id;
      renderPresetPills();
    };
    return btn;
  });
  box.replaceChildren(...nodes);

  const cur = state.settings.presets.find((p) => p.id === selectedPresetId);
  $('selectedPresetMeta').textContent = cur
    ? t(state.settings.lang, 'presetSummaryApps', { apps: cur.apps.length, sites: cur.browserKeywords.length })
    : '';
}

function renderFocusView(): void {
  const lang = state.settings.lang;
  const pet = currentPet();
  const now = Date.now();

  $('focusSetup').hidden = Boolean(session);
  $('focusRunning').hidden = !session || session.done;
  $('focusDone').hidden = !session?.done;
  // Back on track, paused or stopped: the nudge copy goes away.
  setNudgeMirror(keepNudgeMirror(nudgeMirror, session));

  renderSidebarCompanion();
  pushDesktopPetSync();

  const pill = $('titleStatusPill');
  if (!session) {
    pill.hidden = true;
  } else {
    pill.hidden = false;
    pill.dataset.status = session.done ? 'focus' : session.status;
    const live = liveFocusedMs(session, now, state.settings.idleMinutes);
    const goal = session.goalMin * 60_000;
    pill.textContent = session.done ? t(lang, 'doneTitle') : fmtClock(Math.max(0, goal - live));
  }

  renderCompactBar(now, pet);

  if (!session) {
    $('setupGreeting').textContent = t(lang, 'petGreetingReady');
    const setupKey = `${pet?.manifest.id}:idle`;
    if (pet && setupKey !== lastDrawnSetupKey) {
      lastDrawnSetupKey = setupKey;
      setPetEl($('setupPet'), pet, 'idle', 94);
    }
    return;
  }

  if (session.done) {
    if (pet) setPetEl($('donePet'), pet, 'celebrate', 108);
    $('doneTask').textContent = session.task;
    $('doneFocused').textContent = fmtMinutes(session.goalMin);
    $('doneScore').textContent = `${focusScorePercent(session)}%`;
    $('doneNudges').textContent = String(session.totalNudges);
    return;
  }

  const live = liveFocusedMs(session, now, state.settings.idleMinutes);
  const goal = session.goalMin * 60_000;
  const ratio = Math.min(1, live / goal);

  const preset = state.settings.presets.find((p) => p.id === session?.presetId);
  $('runPresetEmoji').textContent = preset?.emoji ?? '🚀';
  $('sessionHero').dataset.status = session.status;
  $('runTask').textContent = session.task;

  const shieldPill = $('runShieldPill');
  if (state.settings.blockMode === 'nudge' && !shieldStatus.osActive) {
    shieldPill.hidden = true;
  } else {
    shieldPill.hidden = false;
    shieldPill.dataset.mode = shieldStatus.osActive ? 'strict' : 'shield';
    $('runShieldText').textContent = shieldStatus.osActive
      ? t(lang, 'shieldRunBadgeNetwork', {
          domains: shieldStatus.domainsCount,
          ips: shieldStatus.ipsCount,
        })
      : t(lang, 'shieldRunBadgeWindow', { count: session.shieldBlocks ?? 0 });
  }
  // A live region: only touch it when the words change, or screen readers repeat it every second.
  const statusText = t(lang, `status_${session.status}` as Key);
  const badge = $('runStatusBadge');
  if (badge.textContent !== statusText) badge.textContent = statusText;
  $('runTime').textContent = fmtClock(live);
  $('runLeft').textContent = `${fmtClock(Math.max(0, goal - live))} ${t(lang, 'remainingLabel')}`;

  // Precision chronometer progress arc + glowing orbiting tip bead
  const arc = $('ringArc') as unknown as SVGCircleElement;
  arc.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
  const tipOrbit = document.getElementById('ringTipOrbit');
  if (tipOrbit) {
    tipOrbit.style.transform = `rotate(${(ratio * 360).toFixed(2)}deg)`;
    tipOrbit.style.opacity = ratio > 0.004 ? '1' : '0';
  }

  $('ms25').classList.toggle('reached', ratio >= 0.25);
  $('ms50').classList.toggle('reached', ratio >= 0.5);
  $('ms75').classList.toggle('reached', ratio >= 0.75);

  // Live alcove thought bubble & pet mood
  const thoughtKey: Key =
    session.status === 'distracted'
      ? 'petGreetingDistracted'
      : session.status === 'paused' || session.status === 'idle'
        ? 'petGreetingPaused'
        : 'petGreetingFocus';
  $('runThought').textContent = t(lang, thoughtKey);

  const mood = moodForSession(session);
  const runKey = `${pet?.manifest.id}:${mood}`;
  if (pet && runKey !== lastDrawnRunKey) {
    lastDrawnRunKey = runKey;
    setPetEl($('runPet'), pet, mood, 98);
  }

  $('pauseBtn').textContent = session.status === 'paused' ? t(lang, 'resume') : t(lang, 'pause');

  // Dynamic Island Live Radar
  const radar = $('radarCard');
  radar.dataset.status = session.status;
  $('radarKicker').textContent = t(lang, 'radarActive');
  $('radarTarget').textContent = session.currentTarget || t(lang, 'radarNone');

  const secLeft = secondsUntilNudge(session, state.settings, now);
  const cd = $('radarCountdown');
  const allowBtn = $('allowOnceBtn');
  const graceBar = $('radarGraceBar');
  const graceFill = $('radarGraceFill');

  if (session.status === 'distracted' && secLeft !== null) {
    cd.hidden = false;
    cd.textContent = t(lang, 'radarPopIn', { sec: secLeft });
    allowBtn.hidden = !session.currentTarget;
    graceBar.hidden = false;
    const totalWindow =
      session.lastNudgeAt === null ? state.settings.graceSeconds : state.settings.nudgeRepeatSeconds;
    const pct = Math.min(100, Math.max(0, ((totalWindow - secLeft) / Math.max(1, totalWindow)) * 100));
    graceFill.style.width = `${pct}%`;
  } else {
    cd.hidden = true;
    allowBtn.hidden = true;
    graceBar.hidden = true;
  }

  $('simBar').hidden = isTauriEnv();
}

function renderCompactBar(now: number, pet: StoredPet | undefined): void {
  if (!compactMode) return;
  const lang = state.settings.lang;
  const mood = moodForSession(session);
  if (pet) setPetEl($('compactPet'), pet, mood, 46);

  const dot = $('compactDot');
  if (!session) {
    dot.dataset.status = 'neutral';
    $('compactTime').textContent = `${state.lastGoalMin}:00`;
    $('compactSub').textContent = t(lang, 'tagline');
    $('compactPauseBtn').hidden = true;
  } else {
    dot.dataset.status = session.done ? 'focus' : session.status;
    const live = liveFocusedMs(session, now, state.settings.idleMinutes);
    const goal = session.goalMin * 60_000;
    $('compactTime').textContent = session.done ? '✓' : fmtClock(Math.max(0, goal - live));
    $('compactSub').textContent = session.currentTarget
      ? `${session.task} · ${session.currentTarget}`
      : session.task;
    $('compactPauseBtn').hidden = session.done;
    const pauseLabel = session.status === 'paused' ? t(lang, 'resume') : t(lang, 'pause');
    $('compactPauseBtn').title = pauseLabel;
    $('compactPauseBtn').setAttribute('aria-label', pauseLabel);
  }
}

// ==================== RENDER: VISUAL PRESETS VIEW & + PICKER MODAL ====================

const PROFILE_EMOJIS = ['🚀', '💼', '📚', '✍️', '🎨', '🧠', '⚡', '🛠️', '📊', '🎧', '🌿', '🎯'];

type AddModalMode = 'apps' | 'sites' | 'blocked';
let addModalMode: AddModalMode = 'apps';
let addModalCat: 'all' | CatalogCategory = 'all';
let newPresetEmoji = '🎯';
let savedToastTimer: number | undefined;

function activeEditorPreset(): Preset | undefined {
  if (!state.settings.presets.some((p) => p.id === activePresetEditorId)) {
    activePresetEditorId = state.settings.presets[0]?.id ?? '';
  }
  return state.settings.presets.find((p) => p.id === activePresetEditorId);
}

async function autoSavePresets(): Promise<void> {
  await persist();
  renderPresetPills();
  const toast = $('presetsSavedToast');
  toast.hidden = false;
  clearTimeout(savedToastTimer);
  savedToastTimer = window.setTimeout(() => (toast.hidden = true), 1400);
}

async function refreshRunningApps(): Promise<void> {
  runningApps = await listRunningApps().catch(() => []);
  if (!$('addItemModal').hidden) renderAddModalContent();
}

function presetArrayFor(preset: Preset, mode: AddModalMode): string[] {
  if (mode === 'apps') return preset.apps;
  if (mode === 'sites') return preset.browserKeywords;
  return preset.blockedKeywords;
}

function setPresetArrayFor(preset: Preset, mode: AddModalMode, next: string[]): void {
  if (mode === 'apps') preset.apps = next;
  else if (mode === 'sites') preset.browserKeywords = next;
  else preset.blockedKeywords = next;
}

function renderVisualItemList(ulId: string, preset: Preset, mode: AddModalMode, emptyKey: Key): void {
  const ul = $(ulId);
  const items = presetArrayFor(preset, mode);
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'visual-list-empty';
    const span = document.createElement('span');
    span.textContent = t(state.settings.lang, emptyKey);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini-chip-btn';
    btn.textContent = `+ ${t(state.settings.lang, 'addItemLabel')}`;
    btn.onclick = () => void openAddItemModal(mode);
    li.append(span, btn);
    ul.replaceChildren(li);
    return;
  }

  const rows = items.map((raw) => {
    const vis = resolveVisualItem(raw, mode === 'sites');
    const li = document.createElement('li');
    li.className = 'visual-item-row' + (vis.known ? ' compact-brand' : '');
    li.title = vis.subtitle !== vis.label ? `${vis.label} (${vis.subtitle})` : vis.label;

    const icon = createIconElement(vis.svg, vis.color, vis.viewBox, vis.known);
    const info = document.createElement('div');
    info.className = 'visual-item-info';
    const label = document.createElement('span');
    label.className = 'visual-item-label';
    label.textContent = vis.label;
    info.append(label);
    if (!vis.known) {
      const sub = document.createElement('span');
      sub.className = 'visual-item-sub';
      sub.textContent = vis.subtitle;
      info.append(sub);
    }

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'item-remove-btn';
    rm.textContent = '×';
    rm.title = t(state.settings.lang, 'remove');
    rm.setAttribute('aria-label', `${t(state.settings.lang, 'remove')} ${vis.label}`);
    rm.onclick = async () => {
      const next = presetArrayFor(preset, mode).filter((x) => x !== raw);
      setPresetArrayFor(preset, mode, next);
      renderPresetsView();
      await autoSavePresets();
    };

    li.append(icon, info, rm);
    return li;
  });

  ul.replaceChildren(...rows);
}

/** The preset a running session uses can't be deleted (its delete button says why). */
function renderPresetDeleteState(): void {
  const delBtn = $<HTMLButtonElement>('deletePresetBtn');
  const preset = activeEditorPreset();
  const inUse = Boolean(session && !session.done && preset && session.presetId === preset.id);
  delBtn.disabled = state.settings.presets.length <= 1 || inUse;
  delBtn.title = inUse ? t(state.settings.lang, 'presetInUseHint') : '';
}

function renderPresetsView(): void {
  const lang = state.settings.lang;
  const preset = activeEditorPreset();

  // 1. Profile selector strip
  const tabs = state.settings.presets.map((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    btn.className = 'profile-tab-card' + (p.id === preset?.id ? ' active' : '');
    btn.setAttribute('aria-selected', String(p.id === preset?.id));

    const em = document.createElement('span');
    em.className = 'profile-tab-emoji';
    em.textContent = p.emoji;

    const copy = document.createElement('span');
    copy.className = 'profile-tab-copy';
    const nm = document.createElement('span');
    nm.className = 'profile-tab-name';
    nm.textContent = p.name;

    const previewItems: Array<{ raw: string; isSite: boolean }> = [
      ...p.apps.slice(0, 2).map((raw) => ({ raw, isSite: false })),
      ...p.browserKeywords.slice(0, 1).map((raw) => ({ raw, isSite: true })),
    ].slice(0, 3);
    if (previewItems.length) {
      const miniRow = document.createElement('span');
      miniRow.className = 'preset-mini-icons';
      for (const entry of previewItems) {
        const vis = resolveVisualItem(entry.raw, entry.isSite);
        miniRow.append(createIconElement(vis.svg, vis.color, vis.viewBox, vis.known, 'sm'));
      }
      const total = p.apps.length + p.browserKeywords.length;
      if (total > previewItems.length) {
        const more = document.createElement('span');
        more.className = 'preset-mini-more';
        more.textContent = `+${total - previewItems.length}`;
        miniRow.append(more);
      }
      copy.append(nm, miniRow);
    } else {
      copy.append(nm);
    }

    btn.append(em, copy);
    btn.onclick = () => {
      activePresetEditorId = p.id;
      $('emojiPopover').hidden = true;
      renderPresetsView();
    };
    return btn;
  });
  $('profileStrip').replaceChildren(...tabs);

  if (!preset) return;

  // 2. Active profile header
  $('activePresetEmojiBtn').textContent = preset.emoji;
  $<HTMLInputElement>('activePresetNameInput').value = preset.name;
  $('activePresetStats').textContent = t(lang, 'profileStats', {
    apps: preset.apps.length,
    sites: preset.browserKeywords.length,
    blocked: preset.blockedKeywords.length,
  });
  $<HTMLInputElement>('activePresetUnknownToggle').checked = preset.allowUnknownBrowsers;
  renderPresetDeleteState();

  // Emoji popover palette
  const emojiNodes = PROFILE_EMOJIS.map((em) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-opt' + (preset.emoji === em ? ' active' : '');
    b.textContent = em;
    b.onclick = async () => {
      preset.emoji = em;
      $('emojiPopover').hidden = true;
      renderPresetsView();
      await autoSavePresets();
    };
    return b;
  });
  $('emojiPopover').replaceChildren(...emojiNodes);

  // 3. Visual lists
  $('appsCountPill').textContent = String(preset.apps.length);
  $('sitesCountPill').textContent = String(preset.browserKeywords.length);
  $('blockedCountPill').textContent = String(preset.blockedKeywords.length);
  const ips = preset.blockedIps ?? [];
  $('ipsCountPill').textContent = String(ips.length);

  renderVisualItemList('presetAppsList', preset, 'apps', 'emptyAppsList');
  renderVisualItemList('presetSitesList', preset, 'sites', 'emptySitesList');
  renderVisualItemList('presetBlockedList', preset, 'blocked', 'emptyBlockedList');
  renderIpsList(preset);
  renderShieldControls();
}

const IP_SHIELD_SVG =
  '<path d="M12 2.5 19 5.3v5.4c0 4.5-3 7.8-7 9.1-4-1.3-7-4.6-7-9.1V5.3L12 2.5Z" fill="#F59E0B" fill-opacity=".18" stroke="#F59E0B" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 10.5h6M9 13.5h4" stroke="#F59E0B" stroke-width="1.8" stroke-linecap="round"/>';

function renderIpsList(preset: Preset): void {
  const ul = $('presetIpsList');
  const lang = state.settings.lang;
  const ips = preset.blockedIps ?? [];
  if (!ips.length) {
    const li = document.createElement('li');
    li.className = 'visual-list-empty';
    const span = document.createElement('span');
    span.textContent = t(lang, 'emptyIpsList');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini-chip-btn';
    btn.textContent = `+ ${t(lang, 'addIpLabel')}`;
    btn.onclick = () => openAddIpModal();
    li.append(span, btn);
    ul.replaceChildren(li);
    return;
  }

  const rows = ips.map((ipRaw) => {
    const check = validateIpOrCidr(ipRaw);
    const li = document.createElement('li');
    li.className = 'visual-item-row';

    const icon = createIconElement(IP_SHIELD_SVG, '#F59E0B', '0 0 24 24', true);
    const info = document.createElement('div');
    info.className = 'visual-item-info';
    const label = document.createElement('span');
    label.className = 'visual-item-label ip-mono';
    label.textContent = ipRaw;
    const sub = document.createElement('span');
    sub.className = 'visual-item-sub';
    const firewall = t(state.settings.lang, 'firewallLabel');
    sub.textContent = check.ok
      ? `${check.family === 'v6' ? 'IPv6' : 'IPv4'}${check.isCidr ? ' CIDR' : ''} · ${firewall}`
      : firewall;
    info.append(label, sub);

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'item-remove-btn';
    rm.textContent = '×';
    rm.title = t(lang, 'remove');
    rm.setAttribute('aria-label', `${t(lang, 'remove')} ${ipRaw}`);
    rm.onclick = async () => {
      preset.blockedIps = (preset.blockedIps ?? []).filter((x) => x !== ipRaw);
      renderPresetsView();
      await autoSavePresets();
    };

    li.append(icon, info, rm);
    return li;
  });

  ul.replaceChildren(...rows);
}

function showTemporaryShieldNotice(msg: string): void {
  shieldNoticeMsg = msg;
  clearTimeout(shieldNoticeTimer);
  renderShieldControls();
  shieldNoticeTimer = window.setTimeout(() => {
    shieldNoticeMsg = '';
    renderShieldControls();
  }, 5500);
}

function renderShieldControls(): void {
  const lang = state.settings.lang;
  const mode = state.settings.blockMode;

  const descMap: Record<BlockMode, Key> = {
    nudge: 'shieldModeNudgeDesc',
    shield: 'shieldModeShieldDesc',
    strict: 'shieldModeStrictDesc',
  };
  document.querySelectorAll<HTMLButtonElement>('.shield-mode-card').forEach((card) => {
    const cardMode = card.dataset.blockMode as BlockMode;
    const active = cardMode === mode;
    card.classList.toggle('active', active);
    card.setAttribute('aria-checked', String(active));
    if (descMap[cardMode]) {
      card.title = t(lang, descMap[cardMode]);
    }
  });
  const safetyTip = document.getElementById('shieldSafetyTip');
  if (safetyTip) safetyTip.title = t(lang, 'shieldSafetyNote');

  const closeRow = $('shieldCloseRow');
  closeRow.hidden = mode === 'nudge';
  $<HTMLInputElement>('shieldCloseAppsToggle').checked = state.settings.shieldCloseApps;

  const livePill = $('shieldLivePill');
  if (shieldStatus.osActive) {
    livePill.dataset.state = 'network';
    livePill.textContent = t(lang, 'shieldStatusNetwork', {
      domains: shieldStatus.domainsCount,
      ips: shieldStatus.ipsCount,
    });
  } else if (mode === 'strict') {
    livePill.dataset.state = 'armed';
    livePill.textContent = t(lang, 'shieldModeStrictBadge');
  } else if (mode === 'shield') {
    livePill.dataset.state = 'window';
    livePill.textContent = t(lang, 'shieldStatusWindow');
  } else {
    livePill.dataset.state = 'idle';
    livePill.textContent = t(lang, 'shieldStatusIdle');
  }

  $('presetRestoreShieldBtn').hidden = !shieldStatus.osActive;

  // While Windows works on the block: no second Start, Stop or Restore (that would mean a
  // second UAC prompt racing the first).
  const busy = shieldBusy !== null;
  $<HTMLButtonElement>('startBtn').disabled = busy;
  for (const id of ['stopBtn', 'presetRestoreShieldBtn', 'settingsRestoreShieldBtn', 'shieldRecoveryBtn']) {
    $<HTMLButtonElement>(id).disabled = busy;
  }

  // Top banner: progress first, then the latest result, then a block nothing is using any more.
  const banner = $('shieldRecoveryBanner');
  const needsRecovery = shieldStatus.osActive && !shieldBelongsToSession();
  if (busy) {
    banner.hidden = false;
    banner.dataset.kind = 'info';
    $('shieldRecoveryText').textContent = t(lang, shieldBusy === 'applying' ? 'shieldApplying' : 'shieldClearing');
    $('shieldRecoveryBtn').hidden = true;
  } else if (shieldNoticeMsg) {
    banner.hidden = false;
    banner.dataset.kind = 'info';
    $('shieldRecoveryText').textContent = shieldNoticeMsg;
    $('shieldRecoveryBtn').hidden = true;
  } else if (needsRecovery) {
    banner.hidden = false;
    banner.dataset.kind = 'recovery';
    $('shieldRecoveryText').textContent = t(lang, 'shieldRecoveryBanner');
    $('shieldRecoveryBtn').hidden = false;
  } else {
    banner.hidden = true;
  }
}

/**
 * Run one network-block change: queued behind any change still in progress, with the busy
 * banner shown and Start, Stop and the restore buttons disabled while Windows works on it.
 */
function runShieldOp(
  kind: 'applying' | 'clearing',
  op: () => Promise<ShieldApplyResult>,
): Promise<ShieldApplyResult> {
  const run = async (): Promise<ShieldApplyResult> => {
    shieldBusy = kind;
    renderShieldControls();
    try {
      const res = await op();
      shieldStatus = res.status;
      return res;
    } finally {
      shieldBusy = null;
      renderShieldControls();
      renderFocusView();
    }
  };
  const next = shieldQueue.then(run, run);
  shieldQueue = next.catch(() => undefined);
  return next;
}

/** True when the network block belongs to the running Strict session (so it should stay on). */
function shieldBelongsToSession(): boolean {
  return Boolean(session && !session.done && state.settings.blockMode === 'strict');
}

/**
 * Remove the network block and say how it went. `sessionEnd` (Stop, goal reached, mode change)
 * only speaks up when something went wrong; the other cases are things the user asked for or
 * should know about.
 */
async function removeOsShield(reason: 'sessionEnd' | 'userRestore' | 'leftover'): Promise<void> {
  const res = await runShieldOp('clearing', () => clearOsShield());
  const lang = state.settings.lang;
  if (res.ok) {
    if (reason !== 'sessionEnd') showTemporaryShieldNotice(t(lang, 'shieldRestoreDone'));
  } else {
    showTemporaryShieldNotice(t(lang, res.cancelled ? 'shieldClearCancelled' : 'shieldClearFailed'));
  }
}

async function handleRestoreOsShield(): Promise<void> {
  await removeOsShield('userRestore');
}

function openAddIpModal(): void {
  const preset = activeEditorPreset();
  if (!preset) return;
  $('addIpProfileBadge').textContent = `${preset.emoji} ${preset.name}`;
  const input = $<HTMLInputElement>('addIpInput');
  input.value = '';
  $('addIpModal').hidden = false;
  updateIpValidationUi();
  window.setTimeout(() => input.focus(), 30);
}

function closeAddIpModal(): void {
  $('addIpModal').hidden = true;
}

function updateIpValidationUi(): void {
  const preset = activeEditorPreset();
  const lang = state.settings.lang;
  const raw = $<HTMLInputElement>('addIpInput').value.trim();
  const feedback = $('ipValidationFeedback');
  const submit = $<HTMLButtonElement>('submitAddIpBtn');

  if (!raw) {
    feedback.hidden = true;
    submit.disabled = true;
    return;
  }

  const res = validateIpOrCidr(raw);
  feedback.hidden = false;
  if (!res.ok) {
    feedback.dataset.state = 'error';
    const key: Key =
      res.reason === 'protected_local'
        ? 'ipErrProtected'
        : res.reason === 'too_broad'
          ? 'ipErrTooBroad'
          : 'ipErrInvalid';
    feedback.textContent = `⚠ ${t(lang, key)}`;
    submit.disabled = true;
    return;
  }

  const existing = (preset?.blockedIps ?? []).map((x) => x.toLowerCase());
  if (existing.includes(res.normalized.toLowerCase())) {
    feedback.dataset.state = 'error';
    feedback.textContent = `⚠ ${t(lang, 'ipErrDuplicate')}`;
    submit.disabled = true;
    return;
  }

  feedback.dataset.state = 'ok';
  const okKey: Key = res.isCidr ? 'ipValidCidr' : res.family === 'v6' ? 'ipValidV6' : 'ipValidV4';
  feedback.textContent = `✓ ${t(lang, okKey)}`;
  submit.disabled = false;
}

async function openAddItemModal(mode: AddModalMode): Promise<void> {
  const preset = activeEditorPreset();
  if (!preset) return;
  addModalMode = mode;
  addModalCat = mode === 'blocked' ? 'media' : 'all';

  const lang = state.settings.lang;
  const titleKey: Key =
    mode === 'apps' ? 'modalAddAppTitle' : mode === 'sites' ? 'modalAddSiteTitle' : 'modalAddBlockedTitle';
  $('addModalTitle').textContent = t(lang, titleKey);
  $('addModalProfileBadge').textContent = `${preset.emoji} ${preset.name}`;
  $('addModalDot').dataset.mode = mode;

  const search = $<HTMLInputElement>('addModalSearch');
  search.value = '';
  $('addItemModal').hidden = false;
  renderAddModalContent();
  window.setTimeout(() => search.focus(), 30);

  if (mode !== 'sites') {
    await refreshRunningApps();
  }
}

function closeAddItemModal(): void {
  $('addItemModal').hidden = true;
}

async function togglePresetItem(rawValue: string): Promise<void> {
  const preset = activeEditorPreset();
  if (!preset) return;
  const norm = normalizeEntry(rawValue);
  if (!norm) return;
  const list = presetArrayFor(preset, addModalMode);
  const exists = list.some((x) => normalizeEntry(x) === norm);
  const next = exists ? list.filter((x) => normalizeEntry(x) !== norm) : [...list, norm];
  setPresetArrayFor(preset, addModalMode, next);
  renderPresetsView();
  renderAddModalContent();
  await autoSavePresets();
}

function buildCatalogTile(
  rawValue: string,
  label: string,
  subtitle: string,
  svg: string,
  color: string,
  viewBox: string,
  known: boolean,
  selected: boolean,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className =
    'catalog-tile' +
    (selected ? ' selected' : '') +
    (addModalMode === 'blocked' ? ' bad-mode' : '');

  const icon = createIconElement(svg, color, viewBox, known);
  const copy = document.createElement('span');
  copy.className = 'tile-copy';
  const nm = document.createElement('span');
  nm.className = 'tile-name';
  nm.textContent = label;
  const sub = document.createElement('span');
  sub.className = 'tile-sub';
  sub.textContent = subtitle;
  copy.append(nm, sub);

  const chk = document.createElement('span');
  chk.className = 'tile-check';
  chk.textContent = '✓';

  btn.append(icon, copy, chk);
  btn.onclick = () => void togglePresetItem(rawValue);
  return btn;
}

function renderAddModalContent(): void {
  const preset = activeEditorPreset();
  if (!preset) return;
  const lang = state.settings.lang;
  const q = $<HTMLInputElement>('addModalSearch').value.trim().toLowerCase();
  const currentList = presetArrayFor(preset, addModalMode);
  const selectedSet = new Set(currentList.map((x) => normalizeEntry(x)));

  // Custom add banner when user types something not already in the list
  const customBtn = $('customAddBtn');
  const normQ = normalizeEntry(q);
  if (normQ && !selectedSet.has(normQ)) {
    customBtn.hidden = false;
    customBtn.textContent = `+ ${t(lang, 'modalCustomAdd', { value: normQ })}`;
    customBtn.onclick = async () => {
      await togglePresetItem(normQ);
      $<HTMLInputElement>('addModalSearch').value = '';
      renderAddModalContent();
    };
  } else {
    customBtn.hidden = true;
  }

  // Open on Windows right now section (apps & blocked modes)
  const openGroup = $('modalOpenAppsGroup');
  if (addModalMode === 'sites') {
    openGroup.hidden = true;
  } else {
    const filteredOpen = runningApps.filter((a) => {
      if (!q) return true;
      return a.processName.toLowerCase().includes(q) || a.windowTitle.toLowerCase().includes(q);
    });
    if (q && !filteredOpen.length) {
      openGroup.hidden = true;
    } else {
      openGroup.hidden = false;
      const grid = $('modalOpenAppsGrid');
      if (!filteredOpen.length) {
        const empty = document.createElement('span');
        empty.className = 'view-sub';
        empty.textContent = t(lang, 'noRunningApps');
        grid.replaceChildren(empty);
      } else {
        const tiles = filteredOpen.map((app) => {
          const vis = resolveVisualItem(app.processName, false);
          const norm = normalizeEntry(app.processName);
          return buildCatalogTile(
            norm,
            vis.label,
            app.processName,
            vis.svg,
            vis.color,
            vis.viewBox,
            vis.known,
            selectedSet.has(norm),
          );
        });
        grid.replaceChildren(...tiles);
      }
    }
  }

  // Category filter pills
  const cats: Array<{ id: 'all' | CatalogCategory; key: Key }> = [
    { id: 'all', key: 'catAll' },
    { id: 'code', key: 'catCode' },
    { id: 'work', key: 'catWork' },
    { id: 'study', key: 'catStudy' },
    { id: 'media', key: 'catMedia' },
  ];
  $('modalCatPills').replaceChildren(
    ...cats.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cat-pill' + (addModalCat === c.id ? ' active' : '');
      b.textContent = t(lang, c.key);
      b.onclick = () => {
        addModalCat = c.id;
        renderAddModalContent();
      };
      return b;
    }),
  );

  // Popular Visual Catalog Grid
  const catalogMatches = CATALOG.filter((item) => {
    if (addModalMode === 'apps' && item.kind === 'site') return false;
    if (addModalMode === 'sites' && item.kind === 'app') return false;
    if (addModalCat !== 'all' && item.category !== addModalCat) return false;
    if (!q) return true;
    return (
      item.label.toLowerCase().includes(q) ||
      item.value.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      Boolean(item.aliases?.some((a) => a.toLowerCase().includes(q)))
    );
  });

  const tiles = catalogMatches.map((item) => {
    const norm = normalizeEntry(item.value);
    const isSel =
      selectedSet.has(norm) || Boolean(item.aliases?.some((a) => selectedSet.has(normalizeEntry(a))));
    return buildCatalogTile(item.value, item.label, item.subtitle, item.svg, item.color, item.viewBox, true, isSel);
  });
  $('modalCatalogGrid').replaceChildren(...tiles);

  $('addModalCount').textContent = t(lang, 'profileStats', {
    apps: preset.apps.length,
    sites: preset.browserKeywords.length,
    blocked: preset.blockedKeywords.length,
  });
}

function openNewPresetModal(): void {
  newPresetEmoji = '🎯';
  const nameIn = $<HTMLInputElement>('newPresetNameInput');
  nameIn.value = '';
  renderNewPresetEmojiGrid();
  $('newPresetModal').hidden = false;
  window.setTimeout(() => nameIn.focus(), 30);
}

function renderNewPresetEmojiGrid(): void {
  $('newPresetEmojiGrid').replaceChildren(
    ...PROFILE_EMOJIS.map((em) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'emoji-opt' + (newPresetEmoji === em ? ' active' : '');
      b.textContent = em;
      b.onclick = () => {
        newPresetEmoji = em;
        renderNewPresetEmojiGrid();
      };
      return b;
    }),
  );
}

// ==================== RENDER: PETS COLLECTOR SHOWCASE ====================

function renderMoodPreviewPills(): void {
  const lang = state.settings.lang;
  const moodKeys: Record<Mood, Key> = {
    idle: 'moodIdle',
    happy: 'moodHappy',
    alert: 'moodAlert',
    annoyed: 'moodAnnoyed',
    celebrate: 'moodCelebrate',
  };
  const pills = MOODS.map((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mood-pill' + (previewPetsMood === m ? ' active' : '');
    btn.textContent = t(lang, moodKeys[m]);
    btn.onclick = () => {
      previewPetsMood = m;
      renderPetsView();
    };
    return btn;
  });
  $('moodPreviewPills').replaceChildren(...pills);
}

let activePetStyleFilter: 'all' | 'cozy' | 'pixel' | 'studio' = 'all';

function petStyleBadgeText(lang: Lang, pet: StoredPet): string {
  if (!pet.builtin) return t(lang, 'customBadge');
  switch (pet.style) {
    case 'pixel':
      return t(lang, 'petStylePixel');
    case 'studio':
      return t(lang, 'petStyleStudio');
    default:
      return t(lang, 'petStyleCozy');
  }
}

function renderPetStylePills(): void {
  const lang = state.settings.lang;
  const styles: Array<{ id: 'all' | 'cozy' | 'pixel' | 'studio'; key: Key }> = [
    { id: 'all', key: 'petStyleAll' },
    { id: 'cozy', key: 'petStyleCozy' },
    { id: 'pixel', key: 'petStylePixel' },
    { id: 'studio', key: 'petStyleStudio' },
  ];
  const pills = styles.map((s) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mood-pill' + (activePetStyleFilter === s.id ? ' active' : '');
    btn.textContent = t(lang, s.key);
    btn.onclick = () => {
      activePetStyleFilter = s.id;
      renderPetsView();
    };
    return btn;
  });
  $('petStylePills').replaceChildren(...pills);
}

function renderPetsView(): void {
  const lang = state.settings.lang;
  const list = allPets().filter((pet) => {
    if (activePetStyleFilter === 'all') return true;
    if (!pet.builtin) return true;
    return (pet.style ?? 'cozy') === activePetStyleFilter;
  });

  renderPetStylePills();
  renderMoodPreviewPills();

  const cards = list.map((pet) => {
    const isActive = pet.manifest.id === state.settings.petId;
    const card = document.createElement('div');
    card.className = 'pet-card' + (isActive ? ' active' : '');
    card.dataset.petId = pet.manifest.id;

    const badge = document.createElement('span');
    badge.className = 'pet-badge';
    badge.textContent = petStyleBadgeText(lang, pet);

    const stage = document.createElement('div');
    stage.className = 'pet-showcase-stage';
    const aura = document.createElement('div');
    aura.className = 'pet-card-aura';
    const sprite = document.createElement('div');
    sprite.className = 'pet-sprite';
    sprite.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, previewPetsMood, 96));
    const disc = document.createElement('div');
    disc.className = 'pedestal-disc sm';
    stage.append(aura, sprite, disc);

    const name = document.createElement('span');
    name.className = 'pet-name';
    name.textContent = pet.manifest.name;

    const actions = document.createElement('div');
    actions.className = 'pet-card-actions';

    const useBtn = document.createElement('button');
    useBtn.type = 'button';
    useBtn.className = isActive ? 'btn-solid' : 'btn-soft';
    useBtn.disabled = isActive;
    useBtn.textContent = isActive ? t(lang, 'inUse') : t(lang, 'usePet');
    useBtn.onclick = async () => {
      state.settings.petId = pet.manifest.id;
      lastDrawnSetupKey = '';
      lastDrawnRunKey = '';
      lastDrawnSidebarKey = '';
      await persist();
      renderPetsView();
      renderFocusView();
    };
    actions.append(useBtn);

    if (!pet.builtin) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn-danger-ghost';
      del.textContent = t(lang, 'remove');
      del.onclick = async () => {
        state.customPets = state.customPets.filter((p) => p.manifest.id !== pet.manifest.id);
        if (state.settings.petId === pet.manifest.id) state.settings.petId = 'pip';
        lastDrawnSetupKey = '';
        lastDrawnRunKey = '';
        lastDrawnSidebarKey = '';
        await persist();
        renderPetsView();
        renderFocusView();
      };
      actions.append(del);
    }

    card.append(badge, stage, name, actions);
    return card;
  });

  $('petsGrid').replaceChildren(...cards);
  updatePromptPreview();
}

function updatePromptPreview(): void {
  const name = $<HTMLInputElement>('promptPetName').value || 'Kitsune';
  const desc = $<HTMLTextAreaElement>('promptPetDesc').value;
  $('promptPreview').textContent = buildPrompt(name, desc);
}

// ==================== RENDER: INSIGHTS VIEW ====================

/** Saved detours use fixed keys for "other" buckets; show them in the user's language. */
function detourLabel(lang: Lang, name: string): string {
  if (name === OTHER_SITE_KEY) return t(lang, 'detourOtherSite');
  if (name === OTHER_APP_KEY) return t(lang, 'detourOtherApp');
  if (name === OTHER_LEGACY_KEY) return t(lang, 'detourOtherLegacy');
  return name;
}

function renderInsights(): void {
  const lang = state.settings.lang;
  const summary = computeInsights(state.history, Date.now());

  $('kpiToday').textContent = fmtMinutes(summary.todayMin);
  $('kpiWeek').textContent = fmtMinutes(summary.weekMin);
  $('kpiStreak').textContent = `${summary.streakDays}${t(lang, 'daysUnit')}`;
  $('kpiSessions').textContent = String(summary.sessionsDone);

  const maxMin = Math.max(30, ...summary.last7Days.map((d) => d.minutes));
  const chart = document.createElement('div');
  chart.className = 'bar-chart';
  for (const day of summary.last7Days) {
    const col = document.createElement('div');
    col.className = 'bar-col' + (day.isToday ? ' today' : '');

    const val = document.createElement('span');
    val.className = 'bar-val';
    val.textContent = day.minutes > 0 ? `${day.minutes}` : '';

    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.height = day.minutes > 0 ? `${Math.max(8, Math.round((day.minutes / maxMin) * 100))}%` : '4px';
    if (day.minutes === 0) fill.style.opacity = '0.2';
    track.append(fill);

    const lbl = document.createElement('span');
    lbl.className = 'bar-day';
    lbl.textContent = day.label;

    col.append(val, track, lbl);
    chart.append(col);
  }
  $('weekChart').replaceChildren(chart);

  const distBox = $('topDistractionsList');
  if (!summary.topDistractions.length) {
    const empty = document.createElement('p');
    empty.className = 'view-sub';
    empty.textContent = t(lang, 'noDistractionsYet');
    distBox.replaceChildren(empty);
    return;
  }

  const maxCount = Math.max(1, summary.topDistractions[0].count);
  const rows = summary.topDistractions.map((item) => {
    const row = document.createElement('div');
    row.className = 'dist-row';
    const meta = document.createElement('div');
    meta.className = 'dist-meta';
    const nm = document.createElement('span');
    nm.textContent = detourLabel(lang, item.name);
    const cnt = document.createElement('span');
    cnt.textContent = `${item.count}×`;
    meta.append(nm, cnt);

    const track = document.createElement('div');
    track.className = 'dist-track';
    const fill = document.createElement('div');
    fill.className = 'dist-fill';
    fill.style.width = `${Math.max(10, Math.round((item.count / maxCount) * 100))}%`;
    track.append(fill);

    row.append(meta, track);
    return row;
  });
  distBox.replaceChildren(...rows);
}

// ==================== RENDER: SETTINGS VIEW ====================

function renderSettingsView(): void {
  const s = state.settings;
  const lang = s.lang;

  // 5 Languages cards with ISO code badges
  const langCards = LANGUAGES.map((info) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-card' + (info.code === s.lang ? ' active' : '');
    const main = document.createElement('span');
    main.textContent = info.nativeName;
    const sub = document.createElement('small');
    sub.textContent = info.rtl ? `${info.code.toUpperCase()} · RTL` : info.code.toUpperCase();
    btn.append(main, sub);
    btn.onclick = () => void switchLanguage(info.code);
    return btn;
  });
  $('langGrid').replaceChildren(...langCards);

  // 7 Architectural Theme Preview Cards (including Astryx MIT Butter & Matcha)
  const themeDefs: Array<{ id: Theme; labelKey: Key; cls: string }> = [
    { id: 'auto', labelKey: 'themeAuto', cls: 'tp-auto' },
    { id: 'obsidian', labelKey: 'themeObsidian', cls: 'tp-obsidian' },
    { id: 'paper', labelKey: 'themePaper', cls: 'tp-paper' },
    { id: 'butter', labelKey: 'themeButter', cls: 'tp-butter' },
    { id: 'matcha', labelKey: 'themeMatcha', cls: 'tp-matcha' },
    { id: 'forest', labelKey: 'themeForest', cls: 'tp-forest' },
    { id: 'sakura', labelKey: 'themeSakura', cls: 'tp-sakura' },
  ];
  const themeCards = themeDefs.map((td) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-card' + (td.id === s.theme ? ' active' : '');

    const preview = document.createElement('div');
    preview.className = `theme-preview ${td.cls}`;
    const side = document.createElement('div');
    side.className = 'tp-side';
    const main = document.createElement('div');
    main.className = 'tp-main';
    const ring = document.createElement('span');
    ring.className = 'tp-ring';
    const bar = document.createElement('span');
    bar.className = 'tp-bar';
    main.append(ring, bar);
    preview.append(side, main);

    const lb = document.createElement('span');
    lb.textContent = t(lang, td.labelKey);
    btn.append(preview, lb);
    btn.onclick = async () => {
      state.settings.theme = td.id;
      applyTheme();
      await persist();
      renderSettingsView();
      pushDesktopPetSync(true);
    };
    return btn;
  });
  $('themeGrid').replaceChildren(...themeCards);

  $<HTMLInputElement>('graceInput').value = String(s.graceSeconds);
  $<HTMLInputElement>('repeatInput').value = String(s.nudgeRepeatSeconds);
  $<HTMLInputElement>('idleInput').value = String(s.idleMinutes);

  document.querySelectorAll<HTMLButtonElement>('.corner-btn').forEach((btn) => {
    const c = btn.dataset.corner as OverlayCorner;
    btn.classList.toggle('active', c === s.overlayCorner);
    const titleKey: Key =
      c === 'top-left'
        ? 'cornerTL'
        : c === 'top-right'
          ? 'cornerTR'
          : c === 'bottom-left'
            ? 'cornerBL'
            : 'cornerBR';
    btn.title = t(lang, titleKey);
    btn.setAttribute('aria-label', t(lang, titleKey));
  });

  $<HTMLInputElement>('soundToggle').checked = s.soundEnabled;
  $<HTMLInputElement>('trayToggle').checked = s.minimizeToTray;
  $<HTMLInputElement>('autostartToggle').checked = s.launchAtStartup;

  // Motivational Bubbles settings (frequency pills + walk toggle + custom phrases)
  const freqOpts: Array<{ min: number; key: Key }> = [
    { min: 0, key: 'motOff' },
    { min: 5, key: 'mot5m' },
    { min: 15, key: 'mot15m' },
    { min: 30, key: 'mot30m' },
  ];
  const freqNodes = freqOpts.map((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'size-pill' + (s.motivationIntervalMin === opt.min ? ' active' : '');
    btn.textContent = t(lang, opt.key);
    btn.onclick = async () => {
      state.settings.motivationIntervalMin = opt.min;
      await persist();
      restartMotivationTimer();
      renderSettingsView();
    };
    return btn;
  });
  $('motFreqPills').replaceChildren(...freqNodes);
  $<HTMLInputElement>('walkDistractionToggle').checked = s.walkOnDistraction;

  const phraseBox = $('motPhraseList');
  if (!s.motivationPhrases.length) {
    const p = document.createElement('p');
    p.className = 'mot-empty';
    p.textContent = t(lang, 'motCustomEmpty');
    phraseBox.replaceChildren(p);
  } else {
    const chips = s.motivationPhrases.map((txt, idx) => {
      const chip = document.createElement('span');
      chip.className = 'mot-phrase-chip';
      const label = document.createElement('span');
      label.textContent = txt;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '×';
      rm.setAttribute('aria-label', t(lang, 'remove'));
      rm.onclick = async () => {
        state.settings.motivationPhrases = state.settings.motivationPhrases.filter((_, i) => i !== idx);
        await persist();
        renderSettingsView();
      };
      chip.append(label, rm);
      return chip;
    });
    phraseBox.replaceChildren(...chips);
  }
}

async function switchLanguage(nextLang: Lang): Promise<void> {
  const prevLang = state.settings.lang;
  if (prevLang === nextLang) return;
  const prevDefaults = defaultPresets(prevLang);
  const nextDefaults = defaultPresets(nextLang);
  state.settings.presets = state.settings.presets.map((p) => {
    const prevDef = prevDefaults.find((d) => d.id === p.id);
    const nextDef = nextDefaults.find((d) => d.id === p.id);
    if (prevDef && nextDef && p.name === prevDef.name) {
      return { ...p, name: nextDef.name };
    }
    return p;
  });
  state.settings.lang = nextLang;
  previewBubblePayload = null;
  previewQuickMenuOpen = false;
  await persist();
  renderAll();
  pushDesktopPetSync(true);
  syncTray(Date.now(), true);
}

// ==================== NAVIGATION & COMPACT MODE ====================

function switchTab(tab: typeof activeTab): void {
  activeTab = tab;
  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll<HTMLElement>('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${tab}`);
  });
  if (tab === 'presets') void refreshRunningApps();
  if (tab === 'insights') renderInsights();
}

async function toggleCompactMode(next: boolean): Promise<void> {
  compactMode = next;
  document.body.classList.toggle('compact-mode', compactMode);
  $('compactBar').hidden = !compactMode;
  await setCompactWindowMode(compactMode);
  renderFocusView();
}

function renderAppNotice(): void {
  $('appNoticeBanner').hidden = appNotice === null;
  $('appNoticeText').textContent = appNotice ? t(state.settings.lang, appNotice.key, appNotice.vars) : '';
}

function renderAll(): void {
  applyTheme();
  applyTranslations();
  renderDesktopPetControls();
  renderPresetPills();
  renderAmbientPills();
  renderFocusView();
  renderPresetsView();
  renderPetsView();
  renderInsights();
  renderSettingsView();
  renderAppNotice();
  renderNudgeBanner();
  pushDesktopPetSync(true);
}

// ==================== EVENT WIRING ====================

function bindEvents(): void {
  $('desktopPetBtn').onclick = () => void setDesktopPetEnabled(!state.settings.desktopPetEnabled);
  $<HTMLInputElement>('petsDesktopToggle').onchange = (e) =>
    void setDesktopPetEnabled((e.target as HTMLInputElement).checked);
  $<HTMLInputElement>('desktopPetToggle').onchange = (e) =>
    void setDesktopPetEnabled((e.target as HTMLInputElement).checked);
  $('petsResetPosBtn').onclick = () => void handleResetPetPosition();
  $('settingsResetPosBtn').onclick = () => void handleResetPetPosition();

  $('quickLangBtn').onclick = () => {
    const idx = LANGUAGES.findIndex((l) => l.code === state.settings.lang);
    const next = LANGUAGES[(idx + 1) % LANGUAGES.length].code;
    void switchLanguage(next);
  };
  $('compactBtn').onclick = () => void toggleCompactMode(true);
  $('expandBtn').onclick = () => void toggleCompactMode(false);
  $('trayBtn').onclick = () => void hideToTray();
  $('closeBtn').onclick = () => void closeOrHideWindow();
  $('compactPauseBtn').onclick = handleTogglePause;

  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.tab as typeof activeTab);
  });

  const goalInput = $<HTMLInputElement>('goalInput');
  const syncDurationChips = (val: number) => {
    document.querySelectorAll<HTMLButtonElement>('.dur-chip').forEach((chip) => {
      chip.classList.toggle('active', Number(chip.dataset.min) === val);
    });
  };
  document.querySelectorAll<HTMLButtonElement>('.dur-chip').forEach((chip) => {
    chip.onclick = () => {
      const m = Number(chip.dataset.min) || 25;
      goalInput.value = String(m);
      syncDurationChips(m);
    };
  });
  goalInput.oninput = () => syncDurationChips(Number(goalInput.value) || 25);

  $('startForm').addEventListener('submit', (e) => {
    e.preventDefault();
    // Not while a session runs or Windows is still being asked about the network block.
    if (shieldBusy !== null || (session && !session.done)) return;
    const task = $<HTMLInputElement>('taskInput').value.trim();
    if (!task) {
      $('taskInput').focus();
      return;
    }
    const goalMin = Math.max(1, Math.min(600, Number(goalInput.value) || 25));
    void startNewSession(task, selectedPresetId, goalMin);
  });

  $('pauseBtn').onclick = handleTogglePause;
  $('break5Btn').onclick = handleBreak5;
  $('stopBtn').onclick = () => void handleEndSession(false);
  $('newSessionBtn').onclick = () => void handleEndSession(true);
  $('testPopSessionBtn').onclick = () => void handleTestPop();
  $('allowOnceBtn').onclick = () => {
    if (session?.currentTarget) handleAllowTarget(session.currentTarget);
  };

  document.querySelectorAll<HTMLButtonElement>('.sim-chip').forEach((chip) => {
    chip.onclick = () => {
      previewSimMode = chip.dataset.sim as typeof previewSimMode;
      document.querySelectorAll('.sim-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      void runEvaluationStep(true);
    };
  });

  // Visual Presets & + Picker Modal events
  $('addPresetBtn').onclick = () => openNewPresetModal();
  $('activePresetEmojiBtn').onclick = (e) => {
    e.stopPropagation();
    const pop = $('emojiPopover');
    pop.hidden = !pop.hidden;
  };
  document.addEventListener('click', (e) => {
    const pop = $('emojiPopover');
    if (!pop.hidden && !pop.contains(e.target as Node) && e.target !== $('activePresetEmojiBtn')) {
      pop.hidden = true;
    }
  });
  $<HTMLInputElement>('activePresetNameInput').onchange = async (e) => {
    const p = activeEditorPreset();
    if (!p) return;
    p.name = (e.target as HTMLInputElement).value.trim() || t(state.settings.lang, 'untitledPreset');
    renderPresetsView();
    await autoSavePresets();
  };
  $<HTMLInputElement>('activePresetUnknownToggle').onchange = async (e) => {
    const p = activeEditorPreset();
    if (!p) return;
    p.allowUnknownBrowsers = (e.target as HTMLInputElement).checked;
    await autoSavePresets();
  };
  $('deletePresetBtn').onclick = async () => {
    if (state.settings.presets.length <= 1) return;
    const p = activeEditorPreset();
    if (!p) return;
    if (session && !session.done && session.presetId === p.id) return;
    state.settings.presets = state.settings.presets.filter((x) => x.id !== p.id);
    activePresetEditorId = state.settings.presets[0]?.id ?? '';
    renderPresetsView();
    await autoSavePresets();
  };

  $('openAddAppsBtn').onclick = () => void openAddItemModal('apps');
  $('openAddSitesBtn').onclick = () => void openAddItemModal('sites');
  $('openAddBlockedBtn').onclick = () => void openAddItemModal('blocked');
  $('openAddIpBtn').onclick = () => openAddIpModal();
  $('closeAddIpModalBtn').onclick = closeAddIpModal;
  $('cancelAddIpBtn').onclick = closeAddIpModal;
  $('addIpModal').onclick = (e) => {
    if (e.target === $('addIpModal')) closeAddIpModal();
  };
  $<HTMLInputElement>('addIpInput').oninput = () => updateIpValidationUi();
  $('addIpForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const preset = activeEditorPreset();
    if (!preset) return;
    const res = validateIpOrCidr($<HTMLInputElement>('addIpInput').value);
    if (!res.ok) return;
    const list = preset.blockedIps ?? [];
    if (!list.some((x) => x.toLowerCase() === res.normalized.toLowerCase())) {
      preset.blockedIps = [...list, res.normalized];
      renderPresetsView();
      await autoSavePresets();
    }
    closeAddIpModal();
  });

  // Focus Shield mode selector & safe restore buttons
  document.querySelectorAll<HTMLButtonElement>('.shield-mode-card').forEach((card) => {
    card.onclick = async () => {
      const next = card.dataset.blockMode as BlockMode;
      state.settings.blockMode = next;
      if (next !== 'strict' && shieldStatus.osActive) await removeOsShield('sessionEnd');
      renderShieldControls();
      renderFocusView();
      await autoSavePresets();
    };
  });
  $<HTMLInputElement>('shieldCloseAppsToggle').onchange = async (e) => {
    state.settings.shieldCloseApps = (e.target as HTMLInputElement).checked;
    await autoSavePresets();
  };
  $('presetRestoreShieldBtn').onclick = () => void handleRestoreOsShield();
  $('settingsRestoreShieldBtn').onclick = () => void handleRestoreOsShield();
  $('shieldRecoveryBtn').onclick = () => void handleRestoreOsShield();

  $('closeAddModalBtn').onclick = closeAddItemModal;
  $('doneAddModalBtn').onclick = closeAddItemModal;
  $('modalRefreshAppsBtn').onclick = () => void refreshRunningApps();
  $('addItemModal').onclick = (e) => {
    if (e.target === $('addItemModal')) closeAddItemModal();
  };
  $<HTMLInputElement>('addModalSearch').oninput = () => renderAddModalContent();
  $<HTMLInputElement>('addModalSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const btn = $('customAddBtn');
      if (!btn.hidden) btn.click();
    }
  });

  // New Profile Modal events
  const closeNewPreset = () => {
    $('newPresetModal').hidden = true;
  };
  $('closeNewPresetBtn').onclick = closeNewPreset;
  $('cancelNewPresetBtn').onclick = closeNewPreset;
  $('newPresetModal').onclick = (e) => {
    if (e.target === $('newPresetModal')) closeNewPreset();
  };
  $('newPresetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = $<HTMLInputElement>('newPresetNameInput').value.trim();
    if (!label) return;
    const fresh: Preset = {
      id: `${slug(label)}-${Date.now().toString(36)}`,
      name: label,
      emoji: newPresetEmoji,
      apps: [],
      browserKeywords: [],
      blockedKeywords: ['youtube', 'discord.exe', 'steam.exe'],
      blockedIps: [],
      allowUnknownBrowsers: false,
    };
    state.settings.presets.push(fresh);
    activePresetEditorId = fresh.id;
    closeNewPreset();
    renderPresetsView();
    await autoSavePresets();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('addItemModal').hidden) closeAddItemModal();
      if (!$('addIpModal').hidden) closeAddIpModal();
      if (!$('newPresetModal').hidden) closeNewPreset();
      $('emojiPopover').hidden = true;
    }
  });

  $('appNoticeOkBtn').onclick = () => {
    appNotice = null;
    renderAppNotice();
  };
  $('testOverlayBtn').onclick = () => void handleTestPop();
  $('promptPetName').oninput = updatePromptPreview;
  $('promptPetDesc').oninput = updatePromptPreview;
  $('copyPromptBtn').onclick = async () => {
    await navigator.clipboard.writeText($('promptPreview').textContent ?? '').catch(() => {});
    const toast = $('copiedToast');
    toast.hidden = false;
    window.setTimeout(() => (toast.hidden = true), 1600);
  };
  $('importPetBtn').onclick = async () => {
    const out = $('importMsg');
    try {
      const sheetFile = $<HTMLInputElement>('petSheetInput').files?.[0];
      const jsonFile = $<HTMLInputElement>('petJsonInput').files?.[0];
      if (!sheetFile) throw new Error(t(state.settings.lang, 'importMissingImage'));
      const baseName =
        sheetFile.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() ||
        t(state.settings.lang, 'customPetName');
      const manifest = validateManifest(jsonFile ? JSON.parse(await jsonFile.text()) : manifestFor(baseName));
      manifest.id = safeCustomPetId(manifest.id);
      const sheetUrl = await normalizeSheet(sheetFile, manifest);
      state.customPets = state.customPets.filter((p) => p.manifest.id !== manifest.id);
      state.customPets.push({ manifest, sheetUrl, builtin: false });
      state.settings.petId = manifest.id;
      lastDrawnSetupKey = '';
      lastDrawnRunKey = '';
      lastDrawnSidebarKey = '';
      await persist();
      out.textContent = `✓ ${t(state.settings.lang, 'importOk')}`;
      renderPetsView();
      renderFocusView();
    } catch (err) {
      out.textContent = `⚠ ${importErrorText(state.settings.lang, err)}`;
    }
  };

  $('clearHistoryBtn').onclick = async () => {
    const now = Date.now();
    const btn = $('clearHistoryBtn');
    if (now > clearConfirmUntil) {
      clearConfirmUntil = now + 3500;
      btn.classList.add('confirming');
      btn.textContent = t(state.settings.lang, 'clearHistoryConfirm');
      window.setTimeout(() => {
        if (Date.now() >= clearConfirmUntil) {
          btn.classList.remove('confirming');
          btn.textContent = t(state.settings.lang, 'clearHistory');
        }
      }, 3600);
      return;
    }
    clearConfirmUntil = 0;
    btn.classList.remove('confirming');
    btn.textContent = t(state.settings.lang, 'clearHistory');
    state.history = [];
    await persist();
    renderInsights();
    renderSidebarCompanion();
  pushDesktopPetSync();
  };

  $<HTMLInputElement>('graceInput').onchange = async (e) => {
    state.settings.graceSeconds = Math.max(10, Math.min(600, Number((e.target as HTMLInputElement).value) || 30));
    await persist();
  };
  $<HTMLInputElement>('repeatInput').onchange = async (e) => {
    state.settings.nudgeRepeatSeconds = Math.max(
      30,
      Math.min(600, Number((e.target as HTMLInputElement).value) || 120),
    );
    await persist();
  };
  $<HTMLInputElement>('idleInput').onchange = async (e) => {
    const next = Math.max(1, Math.min(60, Number((e.target as HTMLInputElement).value) || 5));
    // Bank the running session under the old threshold first: its pending deadline was planned
    // with it, and a shorter threshold would otherwise read that wait as an unwatched gap.
    if (session && !session.done) await runEvaluationStep(false, true);
    state.settings.idleMinutes = next;
    await persist();
    if (session && !session.done) scheduleNextSessionDeadline();
  };
  document.querySelectorAll<HTMLButtonElement>('.corner-btn').forEach((btn) => {
    btn.onclick = async () => {
      state.settings.overlayCorner = btn.dataset.corner as OverlayCorner;
      state.settings.petPosition = null;
      previewPetPos = null;
      await resetDesktopPetPosition(state.settings.overlayCorner, state.settings.petSize);
      await persist();
      renderSettingsView();
      pushDesktopPetSync(true);
    };
  });
  $<HTMLInputElement>('soundToggle').onchange = async (e) => {
    state.settings.soundEnabled = (e.target as HTMLInputElement).checked;
    await persist();
  };
  $<HTMLInputElement>('trayToggle').onchange = async (e) => {
    state.settings.minimizeToTray = (e.target as HTMLInputElement).checked;
    await setMinimizeToTrayPref(state.settings.minimizeToTray);
    await persist();
  };
  $<HTMLInputElement>('autostartToggle').onchange = async (e) => {
    const want = (e.target as HTMLInputElement).checked;
    const ok = await setWindowsAutostart(want);
    state.settings.launchAtStartup = ok;
    (e.target as HTMLInputElement).checked = ok;
    await persist();
  };

  $('motivateNowBtn').onclick = () => void triggerMotivationalBubble('user');
  $<HTMLInputElement>('walkDistractionToggle').onchange = async (e) => {
    state.settings.walkOnDistraction = (e.target as HTMLInputElement).checked;
    await persist();
  };
  $('motPhraseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>('motPhraseInput');
    const txt = input.value.trim();
    if (!txt) return;
    state.settings.motivationPhrases = [...state.settings.motivationPhrases, txt].slice(-20);
    input.value = '';
    await persist();
    renderSettingsView();
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key >= '1' && e.key <= '5') {
      e.preventDefault();
      const order: Array<typeof activeTab> = ['focus', 'presets', 'pets', 'insights', 'settings'];
      switchTab(order[Number(e.key) - 1]);
    } else if (e.ctrlKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      void toggleCompactMode(!compactMode);
    }
  });

  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (state.settings.theme === 'auto') applyTheme();
  });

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
      const midX = Math.round(window.innerWidth / 2);
      const fromRight = previewPetPos.x + px / 2 >= midX;
      const targetX = fromRight
        ? Math.min(window.innerWidth - px - 24, midX + Math.round(px * 0.8))
        : Math.max(24, midX - Math.round(px * 1.8));
      const targetY = Math.max(90, Math.min(window.innerHeight - px - 48, Math.round(window.innerHeight * 0.56)));

      previewBubblePayload = null;
      previewAwayFromHome = true;
      previewFacing = targetX < previewPetPos.x ? 'left' : 'right';
      previewWalking = true;
      renderPreviewDesktopPet(false);
      requestAnimationFrame(() => {
        previewPetPos = { x: targetX, y: targetY };
        renderPreviewDesktopPet(true);
      });
      previewWalkTimer = window.setTimeout(showAfterArrival, 700);
      return;
    }

    showAfterArrival();
  });

  window.addEventListener('popout:preview-bubble-dismiss', () => {
    dismissPreviewBubbleAndWalkHome();
  });

  window.addEventListener('popout:preview-pet-reset', () => {
    previewPetPos = null;
    previewHomePos = null;
    previewAwayFromHome = false;
    previewWalking = false;
    previewFacing = null;
    renderPreviewDesktopPet();
  });

  window.addEventListener('resize', () => {
    if (!isTauriEnv()) renderPreviewDesktopPet();
  });

  // Browser preview (and a WebView reload): bank up to now and save; localStorage is synchronous.
  window.addEventListener('pagehide', () => {
    void persistPetPosition.flush();
    if (!session || session.done) return;
    session = checkpointSession(session, state.settings, Date.now());
    void saveActiveSession(session);
  });

  document.addEventListener('visibilitychange', () => {
    syncStill();
    if (document.hidden) {
      stopVisualClockLoop();
    } else if (session && !session.done) {
      renderFocusView();
      startVisualClockLoop();
    }
  });
  window.addEventListener('blur', syncStill);
  window.addEventListener('focus', () => {
    syncStill();
    focusNudgeOnArrival();
  });
  syncStill();
}

/**
 * In the background (another window in front, minimized or in the tray), the main window's
 * decorative motion (drifting orbs, sparkles, the pets) holds still: nobody is looking at it,
 * and each frame still costs a redraw. It picks up where it was on focus.
 */
function syncStill(): void {
  document.documentElement.toggleAttribute('data-still', document.hidden || !document.hasFocus());
}

// ==================== BOOT ====================

async function init(): Promise<void> {
  buildChronometerTicks();
  const [loaded, pets] = await Promise.all([loadPersistedState(), loadBuiltinPets()]);
  state = loaded.state;
  builtinPets = pets;
  if (loaded.recovery === 'restoredBackup') appNotice = { key: 'stateRestoredBackup' };
  if (loaded.recovery === 'reset') appNotice = { key: 'stateResetNotice' };
  shieldStatus = await getShieldStatus();

  // Older versions saved unknown tabs under their page title. Scrub that once, and save twice so
  // the backup copy (state.json.bak, the previous save) holds no titles either.
  if (state.historyFormat !== 2) {
    const hadHistory = state.history.length > 0;
    state.history = scrubLegacyDistractions(state.history, state.settings.presets);
    state.historyFormat = 2;
    if (hadHistory) {
      await persist();
      await persist();
    }
  }

  // Pick up the session the previous run left behind (crash, reboot, update, quit).
  const restored = restoreSession(await loadActiveSession(), Date.now(), state.lastBankedSessionStart);
  if (restored.bank) {
    const focusedMin = Math.floor(restored.bank.focusedMs / 60_000);
    await bankIntoHistory(restored.bank, false, restored.bank.lastTick);
    if (focusedMin >= 1 && !appNotice) appNotice = { key: 'sessionBankedNotice', vars: { min: focusedMin } };
  } else if (restored.session) {
    session = restored.session;
    if (!appNotice) appNotice = { key: 'sessionRestoredNotice' };
  }

  selectedPresetId = state.lastPresetId || state.settings.presets[0]?.id || '';
  $<HTMLInputElement>('goalInput').value = String(state.lastGoalMin || 25);
  document.querySelectorAll<HTMLButtonElement>('.dur-chip').forEach((chip) => {
    chip.classList.toggle('active', Number(chip.dataset.min) === (state.lastGoalMin || 25));
  });

  if (isTauriEnv()) {
    state.settings.launchAtStartup = await getWindowsAutostart();
    await setMinimizeToTrayPref(state.settings.minimizeToTray);

    await onActiveWindowChanged((win) => {
      latestWindow = win;
      if (session && !session.done) {
        void runEvaluationStep(true);
      }
    });
    await onTrayCommand((cmd) => {
      if (cmd === 'toggle-pause') handleTogglePause();
      if (cmd === 'toggle-pet') void setDesktopPetEnabled(!state.settings.desktopPetEnabled);
      if (cmd === 'test-pop') void handleTestPop();
      if (cmd === 'restore-shield') void handleRestoreOsShield();
      if (cmd === 'dismiss-nudge') answerNudge();
      if (cmd === 'break5') handleBreak5();
    });
    await onOverlayAction((ev) => {
      // Answered on the pet: the copy in the main window and the tray goes too.
      if (ev.action === 'dismiss') setNudgeMirror(null);
      if (ev.action === 'break5') handleBreak5();
      if (ev.action === 'allow-once') setNudgeMirror(null);
      if (ev.action === 'allow-once' && ev.target) handleAllowTarget(ev.target);
      if (ev.action === 'toggle-pause') handleTogglePause();
      if (ev.action === 'reset-pos') void handleResetPetPosition();
      if (ev.action === 'hide-pet') void setDesktopPetEnabled(false);
      if (ev.action === 'motivate-now') void triggerMotivationalBubble('user');
      // The pet page (re)loaded and has nothing yet: send it everything, image included.
      if (ev.action === 'ready') {
        petSyncer.reset();
        pushDesktopPetSync(true);
      }
    });
    await onPetMoved((pos) => {
      state.settings.petPosition = pos;
      persistPetPosition();
    });
    await onPowerSuspend((at) => {
      if (!session || session.done) return;
      // Keep the minutes up to the moment the PC went to sleep, and save them.
      session = checkpointSession(session, state.settings, at);
      evaluator.markAsleep(at);
      saveSessionCheckpoint(true);
    });
    await onPowerResume(() => {
      if (!session || session.done) return;
      void runEvaluationStep(false, true);
    });
    await onUserReturned(() => {
      if (session && !session.done && session.status === 'idle') void runEvaluationStep(false, true);
    });
    await onAppExiting(async () => {
      // Quitting: bank the minutes up to now so the next launch resumes (or banks) them.
      await persistPetPosition.flush();
      if (session && !session.done) {
        session = checkpointSession(session, state.settings, Date.now());
        await saveActiveSession(session);
      }
      await exitReady();
    });
  } else {
    $('previewChip').hidden = false;
  }

  bindEvents();
  renderAll();
  syncTray(Date.now(), true);

  // A crash, restart or forced quit can leave the network block on with no session using it.
  // Remove it now (Windows asks once). If the user says no, the banner keeps a Restore button.
  if (shieldStatus.osActive && !shieldBelongsToSession()) void removeOsShield('leftover');

  if (session && !session.done) {
    if (session.status !== 'paused' && state.settings.ambientSound !== 'off') {
      setAmbientSound(state.settings.ambientSound, state.settings.ambientVolume);
    }
    renderPresetDeleteState();
    latestWindow = isTauriEnv() ? await getActiveWindow().catch(() => null) : buildSimulatedWindow();
    await runEvaluationStep(true);
    startSessionTickLoop();
    syncTray(Date.now(), true);
  }
}

void init();
