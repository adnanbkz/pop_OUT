// pop_OUT for Windows — Main Window Controller
// Coordinates Win32 active-window events, session engine, floating pet overlay,
// Windows system tray, 5-language i18n (with Arabic RTL), 3 themes, and local insights.
import { react, type BrainEvent } from '../shared/brain';
import {
  closeOrHideWindow,
  getActiveWindow,
  getWindowsAutostart,
  hideToTray,
  isTauriEnv,
  listRunningApps,
  loadPersistedState,
  onActiveWindowChanged,
  onOverlayAction,
  onTrayCommand,
  savePersistedState,
  setCompactWindowMode,
  setMinimizeToTrayPref,
  setWindowsAutostart,
  showPetOverlay,
  updateTrayState,
} from '../shared/bridge';
import {
  allowTargetInSession,
  computeInsights,
  createSession,
  evaluateTick,
  focusScorePercent,
  liveFocusedMs,
  mergeSessionIntoHistory,
  pauseSession,
  resumeSession,
  secondsUntilNudge,
} from '../shared/engine';
import { applyDirection, LANGUAGES, t, type Key } from '../shared/i18n';
import { defaultPresets, normalizeEntry } from '../shared/match';
import {
  buildPrompt,
  loadBuiltinPets,
  manifestFor,
  normalizeSheet,
  safeCustomPetId,
  slug,
  spriteStyle,
  validateManifest,
} from '../shared/pets';
import { playChime } from '../shared/sound';
import type {
  ActiveWindow,
  Lang,
  Mood,
  OverlayCorner,
  OverlayPayload,
  PersistedState,
  Preset,
  RunningApp,
  Session,
  StoredPet,
  Theme,
} from '../shared/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RING_CIRCUMFERENCE = 2 * Math.PI * 96; // r=96 -> 603.19

let state: PersistedState;
let builtinPets: StoredPet[] = [];
let session: Session | null = null;
let latestWindow: ActiveWindow | null = null;
let runningApps: RunningApp[] = [];
let activeTab: 'focus' | 'presets' | 'pets' | 'insights' | 'settings' = 'focus';
let selectedPresetId = '';
let activePresetEditorId = '';
let compactMode = false;
let stopConfirmUntil = 0;
let clearConfirmUntil = 0;
let sessionTimer: number | undefined;
let lastTraySync = 0;

// In browser preview mode, simulate Windows apps smoothly
let previewSimMode: 'vscode' | 'youtube' | 'discord' | 'idle' = 'vscode';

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

function fmtClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function fmtMinutes(min: number): string {
  if (min < 60) return `${min}${t(state.settings.lang, 'minutesShort')}`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function moodForSession(s: Session | null): Mood {
  if (!s) return 'idle';
  if (s.done) return 'celebrate';
  if (s.status === 'distracted') return s.streakNudges > 0 ? 'annoyed' : 'alert';
  if (s.status === 'focus') return 'happy';
  return 'idle';
}

function setPetEl(el: HTMLElement, pet: StoredPet, mood: Mood, size: number): void {
  el.className = `${el.className.split(' ')[0]} pet-sprite`;
  el.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, mood, size));
}

async function persist(): Promise<void> {
  await savePersistedState(state);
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

// ==================== FLOATING PET OVERLAY ====================

async function triggerOverlayEvent(event: BrainEvent): Promise<void> {
  const pet = currentPet();
  if (!pet) return;
  const reaction = react(event, state.settings.lang);
  const payload: OverlayPayload = {
    text: reaction.text,
    mood: reaction.mood,
    pet,
    lang: state.settings.lang,
    theme: resolvedTheme(),
    corner: state.settings.overlayCorner,
    offerBreak: reaction.offerBreak,
    allowTarget: reaction.allowTarget,
    autoHide: reaction.autoHide,
    soundEnabled: state.settings.soundEnabled,
  };
  await showPetOverlay(payload);
  // In Tauri, overlay window plays its own chime; in preview mode, play here
  if (!isTauriEnv()) {
    const kind = event.kind === 'done' ? 'done' : event.kind === 'milestone' ? 'milestone' : event.kind === 'back' ? 'back' : 'nudge';
    playChime(kind, state.settings.soundEnabled);
  }
}

function renderPreviewOverlay(payload: OverlayPayload): void {
  const mount = $('previewOverlayMount');
  mount.replaceChildren();
  const box = document.createElement('div');
  box.className = 'preview-overlay';
  box.dataset.corner = payload.corner;

  const bubble = document.createElement('div');
  bubble.className = 'preview-bubble';
  const p = document.createElement('p');
  p.textContent = payload.text;

  const row = document.createElement('div');
  row.className = 'row';
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'btn-solid';
  okBtn.textContent = payload.offerBreak ? t(payload.lang, 'backToWork') : t(payload.lang, 'ok');
  okBtn.onclick = () => box.remove();
  row.append(okBtn);

  if (payload.offerBreak) {
    const brk = document.createElement('button');
    brk.type = 'button';
    brk.className = 'btn-soft';
    brk.textContent = t(payload.lang, 'break5');
    brk.onclick = () => {
      handleBreak5();
      box.remove();
    };
    row.append(brk);
  }
  if (payload.allowTarget) {
    const allow = document.createElement('button');
    allow.type = 'button';
    allow.className = 'btn-soft';
    allow.textContent = t(payload.lang, 'allowOnce');
    allow.onclick = () => {
      if (payload.allowTarget) handleAllowTarget(payload.allowTarget);
      box.remove();
    };
    row.append(allow);
  }

  bubble.append(p, row);
  const sprite = document.createElement('div');
  sprite.className = 'pet-sprite';
  sprite.setAttribute('style', spriteStyle(payload.pet.manifest, payload.pet.sheetUrl, payload.mood, 88));
  sprite.onclick = () => box.remove();

  box.append(bubble, sprite);
  mount.append(box);
  if (payload.autoHide > 0) {
    window.setTimeout(() => box.remove(), payload.autoHide * 1000);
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

function startSessionTickLoop(): void {
  stopSessionTickLoop();
  sessionTimer = window.setInterval(() => {
    void runEvaluationStep(false);
  }, 1000);
}

function stopSessionTickLoop(): void {
  if (sessionTimer !== undefined) {
    clearInterval(sessionTimer);
    sessionTimer = undefined;
  }
}

async function runEvaluationStep(fromOsEvent: boolean): Promise<void> {
  if (!session) return;
  const now = Date.now();

  if (!isTauriEnv()) {
    latestWindow = buildSimulatedWindow();
  } else if (!fromOsEvent) {
    // Only query lightweight Win32 idle/active check every 15s (OS hook drives instant changes!)
    if (!latestWindow || now - latestWindow.timestamp >= 15_000) {
      latestWindow = await getActiveWindow().catch(() => latestWindow);
    }
  }

  const out = evaluateTick(session, state.settings, latestWindow, now);
  session = out.session;

  for (const ev of out.events) {
    await triggerOverlayEvent(ev);
  }

  if (out.justCompleted) {
    stopSessionTickLoop();
    state.history = mergeSessionIntoHistory(state.history, session, true, now);
    await persist();
    renderInsights();
  }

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
  const live = liveFocusedMs(session, now);
  const leftMin = Math.max(0, Math.ceil((session.goalMin * 60_000 - live) / 60_000));
  const statusTxt = session.done ? t(lang, 'doneTitle') : t(lang, `status_${session.status}` as Key);
  const tip = session.done
    ? `pop_OUT · ${statusTxt}`
    : `pop_OUT · ${leftMin}${t(lang, 'minutesShort')} ${t(lang, 'remainingLabel')} · ${statusTxt}`;
  void updateTrayState(tip, lang, session.status === 'paused', !session.done);
}

async function startNewSession(task: string, presetId: string, goalMin: number): Promise<void> {
  const now = Date.now();
  state.lastPresetId = presetId;
  state.lastGoalMin = goalMin;
  await persist();

  session = createSession(presetId, task, goalMin, now);
  stopConfirmUntil = 0;
  latestWindow = isTauriEnv() ? await getActiveWindow().catch(() => null) : buildSimulatedWindow();
  await runEvaluationStep(true);
  startSessionTickLoop();
  syncTray(now, true);
}

function handleTogglePause(): void {
  if (!session || session.done) return;
  const now = Date.now();
  session = session.status === 'paused' ? resumeSession(session, now) : pauseSession(session, null, now);
  renderFocusView();
  syncTray(now, true);
}

function handleBreak5(): void {
  if (!session || session.done) return;
  const now = Date.now();
  session = pauseSession(session, 5, now);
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

  if (!session.done) {
    state.history = mergeSessionIntoHistory(state.history, session, false, now);
    await persist();
    renderInsights();
  }
  stopSessionTickLoop();
  session = null;
  renderFocusView();
  syncTray(now, true);
}

async function handleTestPop(): Promise<void> {
  const lang = state.settings.lang;
  const task = session?.task || (lang === 'es' ? 'tu proyecto' : lang === 'zh' ? '你的核心任务' : lang === 'ar' ? 'مهمتك الحالية' : lang === 'fr' ? 'ton projet' : 'your project');
  await triggerOverlayEvent({ kind: 'test', target: 'YouTube', task });
}

// ==================== RENDER: FOCUS VIEW & COMPACT BAR ====================

let lastDrawnSetupKey = '';
let lastDrawnRunKey = '';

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
    const em = document.createElement('span');
    em.className = 'emoji';
    em.textContent = p.emoji;
    const nm = document.createElement('span');
    nm.className = 'pname';
    nm.textContent = p.name;
    btn.append(em, nm);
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

  // Titlebar live status pill
  const pill = $('titleStatusPill');
  if (!session) {
    pill.hidden = true;
  } else {
    pill.hidden = false;
    pill.dataset.status = session.done ? 'focus' : session.status;
    const live = liveFocusedMs(session, now);
    const goal = session.goalMin * 60_000;
    pill.textContent = session.done ? t(lang, 'doneTitle') : fmtClock(Math.max(0, goal - live));
  }

  // Compact bar update
  renderCompactBar(now, pet);

  if (!session) {
    const setupKey = `${pet?.manifest.id}:idle`;
    if (pet && setupKey !== lastDrawnSetupKey) {
      lastDrawnSetupKey = setupKey;
      setPetEl($('setupPet'), pet, 'idle', 88);
    }
    return;
  }

  if (session.done) {
    if (pet) setPetEl($('donePet'), pet, 'celebrate', 104);
    $('doneTask').textContent = session.task;
    $('doneFocused').textContent = fmtMinutes(session.goalMin);
    $('doneScore').textContent = `${focusScorePercent(session)}%`;
    $('doneNudges').textContent = String(session.totalNudges);
    return;
  }

  // Active session ring + radar
  const live = liveFocusedMs(session, now);
  const goal = session.goalMin * 60_000;
  const ratio = Math.min(1, live / goal);

  $('sessionHero').dataset.status = session.status;
  $('runTask').textContent = session.task;
  $('runStatusBadge').textContent = t(lang, `status_${session.status}` as Key);
  $('runTime').textContent = fmtClock(live);
  $('runLeft').textContent = `${fmtClock(Math.max(0, goal - live))} ${t(lang, 'remainingLabel')}`;

  const arc = $('ringArc') as unknown as SVGCircleElement;
  arc.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));

  $('ms25').classList.toggle('reached', ratio >= 0.25);
  $('ms50').classList.toggle('reached', ratio >= 0.5);
  $('ms75').classList.toggle('reached', ratio >= 0.75);

  const mood = moodForSession(session);
  const runKey = `${pet?.manifest.id}:${mood}`;
  if (pet && runKey !== lastDrawnRunKey) {
    lastDrawnRunKey = runKey;
    setPetEl($('runPet'), pet, mood, 92);
  }

  $('pauseBtn').textContent = session.status === 'paused' ? t(lang, 'resume') : t(lang, 'pause');

  // Radar strip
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
    const totalWindow = session.lastNudgeAt === null ? state.settings.graceSeconds : state.settings.nudgeRepeatSeconds;
    const pct = Math.min(100, Math.max(0, ((totalWindow - secLeft) / Math.max(1, totalWindow)) * 100));
    graceFill.style.width = `${pct}%`;
  } else {
    cd.hidden = true;
    allowBtn.hidden = true;
    graceBar.hidden = true;
  }

  // Simulator bar only in browser preview
  $('simBar').hidden = isTauriEnv();
}

function renderCompactBar(now: number, pet: StoredPet | undefined): void {
  if (!compactMode) return;
  const lang = state.settings.lang;
  const mood = moodForSession(session);
  if (pet) setPetEl($('compactPet'), pet, mood, 48);

  const dot = $('compactDot');
  if (!session) {
    dot.dataset.status = 'neutral';
    $('compactTime').textContent = `${state.lastGoalMin}:00`;
    $('compactSub').textContent = t(lang, 'tagline');
    $('compactPauseBtn').hidden = true;
  } else {
    dot.dataset.status = session.done ? 'focus' : session.status;
    const live = liveFocusedMs(session, now);
    const goal = session.goalMin * 60_000;
    $('compactTime').textContent = session.done ? '✓' : fmtClock(Math.max(0, goal - live));
    $('compactSub').textContent = session.currentTarget
      ? `${session.task} · ${session.currentTarget}`
      : session.task;
    $('compactPauseBtn').hidden = session.done;
    $('compactPauseBtn').title = session.status === 'paused' ? t(lang, 'resume') : t(lang, 'pause');
  }
}

// ==================== RENDER: PRESETS VIEW ====================

async function refreshRunningApps(): Promise<void> {
  runningApps = await listRunningApps().catch(() => []);
  renderRunningAppsChips();
}

function renderRunningAppsChips(): void {
  const box = $('runningAppsList');
  if (!runningApps.length) {
    const empty = document.createElement('span');
    empty.className = 'view-sub';
    empty.textContent = t(state.settings.lang, 'noRunningApps');
    box.replaceChildren(empty);
    return;
  }

  const targetPreset = state.settings.presets.find((p) => p.id === activePresetEditorId) ?? state.settings.presets[0];
  const existingSet = new Set((targetPreset?.apps ?? []).map((a) => normalizeEntry(a)));

  const chips = runningApps.map((app) => {
    const procLower = app.processName.toLowerCase();
    const isAdded = existingSet.has(procLower);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-chip' + (isAdded ? ' added' : '');
    btn.textContent = isAdded ? `✓ ${app.processName}` : `+ ${app.processName}`;
    btn.title = app.windowTitle || app.processName;
    btn.onclick = () => {
      if (!targetPreset) return;
      const card = document.querySelector<HTMLElement>(`.preset-editor[data-id="${CSS.escape(targetPreset.id)}"]`);
      const ta = card?.querySelector<HTMLTextAreaElement>('textarea[data-field="apps"]');
      if (!ta) return;
      const lines = ta.value.split(/\n+/).map((x) => x.trim()).filter(Boolean);
      if (!lines.some((x) => x.toLowerCase() === procLower)) {
        lines.push(procLower);
        ta.value = lines.join('\n');
        targetPreset.apps = lines;
        renderRunningAppsChips();
      }
    };
    return btn;
  });
  box.replaceChildren(...chips);
}

function buildPresetEditorCard(p: Preset): HTMLElement {
  const lang = state.settings.lang;
  const card = document.createElement('div');
  card.className = 'preset-editor' + (p.id === activePresetEditorId ? ' selected-target' : '');
  card.dataset.id = p.id;
  card.onclick = () => {
    if (activePresetEditorId !== p.id) {
      activePresetEditorId = p.id;
      document.querySelectorAll('.preset-editor').forEach((c) => c.classList.remove('selected-target'));
      card.classList.add('selected-target');
      renderRunningAppsChips();
    }
  };

  const top = document.createElement('div');
  top.className = 'preset-editor-top';

  const emojiIn = document.createElement('input');
  emojiIn.type = 'text';
  emojiIn.className = 'emoji-in';
  emojiIn.maxLength = 4;
  emojiIn.value = p.emoji;
  emojiIn.dataset.field = 'emoji';

  const nameIn = document.createElement('input');
  nameIn.type = 'text';
  nameIn.maxLength = 34;
  nameIn.value = p.name;
  nameIn.placeholder = t(lang, 'presetName');
  nameIn.dataset.field = 'name';

  const rmBtn = document.createElement('button');
  rmBtn.type = 'button';
  rmBtn.className = 'btn-danger-ghost';
  rmBtn.textContent = t(lang, 'remove');
  rmBtn.onclick = (e) => {
    e.stopPropagation();
    card.remove();
  };

  top.append(emojiIn, nameIn, rmBtn);

  const cols = document.createElement('div');
  cols.className = 'preset-cols';

  const appsLabel = document.createElement('label');
  appsLabel.textContent = t(lang, 'presetApps');
  const appsTa = document.createElement('textarea');
  appsTa.rows = 4;
  appsTa.value = p.apps.join('\n');
  appsTa.dataset.field = 'apps';
  appsLabel.append(appsTa);

  const webLabel = document.createElement('label');
  webLabel.textContent = t(lang, 'presetBrowserKeywords');
  const webTa = document.createElement('textarea');
  webTa.rows = 4;
  webTa.value = p.browserKeywords.join('\n');
  webTa.dataset.field = 'browserKeywords';
  webLabel.append(webTa);

  cols.append(appsLabel, webLabel);

  const blockedLabel = document.createElement('label');
  blockedLabel.textContent = t(lang, 'presetBlockedKeywords');
  const blockedTa = document.createElement('textarea');
  blockedTa.rows = 2;
  blockedTa.value = p.blockedKeywords.join('\n');
  blockedTa.dataset.field = 'blockedKeywords';
  blockedLabel.append(blockedTa);

  const checkLabel = document.createElement('label');
  checkLabel.className = 'check-row';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = p.allowUnknownBrowsers;
  chk.dataset.field = 'allowUnknownBrowsers';
  checkLabel.append(chk, t(lang, 'allowUnknownBrowsers'));

  card.append(top, cols, blockedLabel, checkLabel);
  return card;
}

function renderPresetsView(): void {
  if (!state.settings.presets.some((p) => p.id === activePresetEditorId)) {
    activePresetEditorId = state.settings.presets[0]?.id ?? '';
  }
  $('presetsList').replaceChildren(...state.settings.presets.map(buildPresetEditorCard));
  renderRunningAppsChips();
}

function readPresetsFromDom(): Preset[] {
  const splitLines = (raw: string) =>
    raw
      .split(/[\n,]+/)
      .map(normalizeEntry)
      .filter(Boolean);

  return [...document.querySelectorAll<HTMLElement>('.preset-editor')].map((card) => {
    const emoji = card.querySelector<HTMLInputElement>('[data-field="emoji"]')?.value.trim() || '⭐';
    const name = card.querySelector<HTMLInputElement>('[data-field="name"]')?.value.trim() || 'Preset';
    const apps = splitLines(card.querySelector<HTMLTextAreaElement>('[data-field="apps"]')?.value ?? '');
    const browserKeywords = splitLines(card.querySelector<HTMLTextAreaElement>('[data-field="browserKeywords"]')?.value ?? '');
    const blockedKeywords = splitLines(card.querySelector<HTMLTextAreaElement>('[data-field="blockedKeywords"]')?.value ?? '');
    const allowUnknownBrowsers = Boolean(card.querySelector<HTMLInputElement>('[data-field="allowUnknownBrowsers"]')?.checked);
    const id = card.dataset.id || `${slug(name)}-${Date.now().toString(36)}`;
    return { id, name, emoji, apps, browserKeywords, blockedKeywords, allowUnknownBrowsers };
  });
}

// ==================== RENDER: PETS VIEW ====================

function renderPetsView(): void {
  const lang = state.settings.lang;
  const list = allPets();

  const cards = list.map((pet) => {
    const isActive = pet.manifest.id === state.settings.petId;
    const card = document.createElement('div');
    card.className = 'pet-card' + (isActive ? ' active' : '');

    const badge = document.createElement('span');
    badge.className = 'pet-badge';
    badge.textContent = pet.builtin ? t(lang, 'builtinBadge') : t(lang, 'customBadge');

    const sprite = document.createElement('div');
    sprite.className = 'pet-sprite';
    sprite.setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, isActive ? 'happy' : 'idle', 92));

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
        await persist();
        renderPetsView();
        renderFocusView();
      };
      actions.append(del);
    }

    card.append(badge, sprite, name, actions);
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

function renderInsights(): void {
  const lang = state.settings.lang;
  const summary = computeInsights(state.history, Date.now());

  $('kpiToday').textContent = fmtMinutes(summary.todayMin);
  $('kpiWeek').textContent = fmtMinutes(summary.weekMin);
  $('kpiStreak').textContent = `${summary.streakDays}${t(lang, 'daysUnit')}`;
  $('kpiSessions').textContent = String(summary.sessionsDone);

  // 7-day pure bar chart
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

  // Top distractions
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
    nm.textContent = item.name;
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

  // 5 Languages grid
  const langCards = LANGUAGES.map((info) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-card' + (info.code === s.lang ? ' active' : '');
    btn.textContent = info.nativeName;
    btn.onclick = () => void switchLanguage(info.code);
    return btn;
  });
  $('langGrid').replaceChildren(...langCards);

  // Themes grid
  const themeDefs: Array<{ id: Theme; labelKey: Key; swatch: string }> = [
    { id: 'auto', labelKey: 'themeAuto', swatch: 'swatch-auto' },
    { id: 'obsidian', labelKey: 'themeObsidian', swatch: 'swatch-obsidian' },
    { id: 'paper', labelKey: 'themePaper', swatch: 'swatch-paper' },
    { id: 'forest', labelKey: 'themeForest', swatch: 'swatch-forest' },
  ];
  const themeCards = themeDefs.map((td) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-card' + (td.id === s.theme ? ' active' : '');
    const sw = document.createElement('span');
    sw.className = `theme-swatch ${td.swatch}`;
    const lb = document.createElement('span');
    lb.textContent = t(lang, td.labelKey);
    btn.append(sw, lb);
    btn.onclick = async () => {
      state.settings.theme = td.id;
      applyTheme();
      await persist();
      renderSettingsView();
    };
    return btn;
  });
  $('themeGrid').replaceChildren(...themeCards);

  // Timing inputs
  $<HTMLInputElement>('graceInput').value = String(s.graceSeconds);
  $<HTMLInputElement>('repeatInput').value = String(s.nudgeRepeatSeconds);
  $<HTMLInputElement>('idleInput').value = String(s.idleMinutes);

  // Corner picker
  document.querySelectorAll<HTMLButtonElement>('.corner-btn').forEach((btn) => {
    const c = btn.dataset.corner as OverlayCorner;
    btn.classList.toggle('active', c === s.overlayCorner);
    const titleKey: Key =
      c === 'top-left' ? 'cornerTL' : c === 'top-right' ? 'cornerTR' : c === 'bottom-left' ? 'cornerBL' : 'cornerBR';
    btn.title = t(lang, titleKey);
    btn.setAttribute('aria-label', t(lang, titleKey));
  });

  // Switches
  $<HTMLInputElement>('soundToggle').checked = s.soundEnabled;
  $<HTMLInputElement>('trayToggle').checked = s.minimizeToTray;
  $<HTMLInputElement>('autostartToggle').checked = s.launchAtStartup;
}

async function switchLanguage(nextLang: Lang): Promise<void> {
  const prevLang = state.settings.lang;
  if (prevLang === nextLang) return;
  // Translate untouched default preset names nicely when switching language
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
  $('previewOverlayMount').replaceChildren();
  await persist();
  renderAll();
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

function renderAll(): void {
  applyTheme();
  applyTranslations();
  renderPresetPills();
  renderFocusView();
  renderPresetsView();
  renderPetsView();
  renderInsights();
  renderSettingsView();
}

// ==================== EVENT WIRING ====================

function bindEvents(): void {
  // Titlebar controls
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

  // Navigation tabs
  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.tab as typeof activeTab);
  });

  // Duration chips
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

  // Start focus form
  $('startForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const task = $<HTMLInputElement>('taskInput').value.trim();
    if (!task) {
      $('taskInput').focus();
      return;
    }
    const goalMin = Math.max(1, Math.min(600, Number(goalInput.value) || 25));
    void startNewSession(task, selectedPresetId, goalMin);
  });

  // Active session controls
  $('pauseBtn').onclick = handleTogglePause;
  $('break5Btn').onclick = handleBreak5;
  $('stopBtn').onclick = () => void handleEndSession(false);
  $('newSessionBtn').onclick = () => void handleEndSession(true);
  $('testPopSessionBtn').onclick = () => void handleTestPop();
  $('allowOnceBtn').onclick = () => {
    if (session?.currentTarget) handleAllowTarget(session.currentTarget);
  };

  // Browser preview simulator buttons
  document.querySelectorAll<HTMLButtonElement>('.sim-chip').forEach((chip) => {
    chip.onclick = () => {
      previewSimMode = chip.dataset.sim as typeof previewSimMode;
      document.querySelectorAll('.sim-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      void runEvaluationStep(true);
    };
  });

  // Presets actions
  $('refreshAppsBtn').onclick = () => void refreshRunningApps();
  $('addPresetBtn').onclick = () => {
    const fresh: Preset = {
      id: `preset-${Date.now().toString(36)}`,
      name: '',
      emoji: '⭐',
      apps: [],
      browserKeywords: [],
      blockedKeywords: ['youtube', 'discord.exe', 'steam.exe'],
      allowUnknownBrowsers: false,
    };
    activePresetEditorId = fresh.id;
    $('presetsList').append(buildPresetEditorCard(fresh));
  };
  $('savePresetsBtn').onclick = async () => {
    const next = readPresetsFromDom();
    if (next.length) {
      state.settings.presets = next;
      await persist();
      renderPresetPills();
      renderPresetsView();
      const toast = $('presetsSavedToast');
      toast.hidden = false;
      window.setTimeout(() => (toast.hidden = true), 1600);
    }
  };

  // Pets actions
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
      const baseName = sheetFile.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() || 'My Pet';
      const manifest = validateManifest(jsonFile ? JSON.parse(await jsonFile.text()) : manifestFor(baseName));
      manifest.id = safeCustomPetId(manifest.id);
      const sheetUrl = await normalizeSheet(sheetFile, manifest);
      state.customPets = state.customPets.filter((p) => p.manifest.id !== manifest.id);
      state.customPets.push({ manifest, sheetUrl, builtin: false });
      state.settings.petId = manifest.id;
      await persist();
      out.textContent = `✓ ${t(state.settings.lang, 'importOk')}`;
      renderPetsView();
      renderFocusView();
    } catch (err) {
      out.textContent = `⚠ ${err instanceof Error ? err.message : String(err)}`;
    }
  };

  // Insights clear history (2-click safety)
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
  };

  // Settings controls
  $<HTMLInputElement>('graceInput').onchange = async (e) => {
    state.settings.graceSeconds = Math.max(10, Math.min(600, Number((e.target as HTMLInputElement).value) || 30));
    await persist();
  };
  $<HTMLInputElement>('repeatInput').onchange = async (e) => {
    state.settings.nudgeRepeatSeconds = Math.max(30, Math.min(600, Number((e.target as HTMLInputElement).value) || 120));
    await persist();
  };
  $<HTMLInputElement>('idleInput').onchange = async (e) => {
    state.settings.idleMinutes = Math.max(1, Math.min(60, Number((e.target as HTMLInputElement).value) || 5));
    await persist();
  };
  document.querySelectorAll<HTMLButtonElement>('.corner-btn').forEach((btn) => {
    btn.onclick = async () => {
      state.settings.overlayCorner = btn.dataset.corner as OverlayCorner;
      await persist();
      renderSettingsView();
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

  // Global keyboard shortcuts (Raycast-style power UX)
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

  // React to Windows Light/Dark mode change when theme === 'auto'
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (state.settings.theme === 'auto') applyTheme();
  });

  // Browser preview overlay event listener
  window.addEventListener('popout:preview-overlay', (ev) => {
    renderPreviewOverlay((ev as CustomEvent<OverlayPayload>).detail);
  });
}

// ==================== BOOT ====================

async function init(): Promise<void> {
  [state, builtinPets] = await Promise.all([loadPersistedState(), loadBuiltinPets()]);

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
      if (cmd === 'test-pop') void handleTestPop();
    });
    await onOverlayAction((ev) => {
      if (ev.action === 'break5') handleBreak5();
      if (ev.action === 'allow-once' && ev.target) handleAllowTarget(ev.target);
    });
  } else {
    $('previewChip').hidden = false;
  }

  bindEvents();
  renderAll();
  syncTray(Date.now(), true);
}

void init();
