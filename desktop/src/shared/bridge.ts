// Clean bridge to Tauri v2 backend commands & events, with an automatic
// browser preview fallback so the UI can also be verified in Chromium.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { t } from './i18n.ts';
import { hotkeyCombo, withHotkey } from './hotkeys.ts';
import type { PlatformInfo } from './platform.ts';
import type { ToastButton, ToastTag } from './toast.ts';
import type {
  ActiveWindow,
  DesktopPetState,
  HotkeyMode,
  Lang,
  OverlayCorner,
  OverlayPayload,
  PetPosition,
  PetSize,
  RunningApp,
  ShieldApplyResult,
  ShieldPlan,
  ShieldStatus,
} from './types.ts';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ !== 'undefined';
}

// ==================== THE SYSTEM ====================

/** What can be done on this system. Null in a browser, which plays at being Windows. */
export async function getPlatform(): Promise<PlatformInfo | null> {
  return isTauriEnv() ? invoke<PlatformInfo | null>('platform_info') : null;
}

/** It changed while pop_OUT was open: the panel with the icons went away, say. */
export async function onPlatformChanged(cb: (info: PlatformInfo) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<PlatformInfo>('platform-changed', (e) => cb(e.payload));
}

// ==================== SYSTEM NOTIFICATIONS (sleep/wake, user back) ====================

/** The PC is about to sleep; `at` is when the system said so. */
export async function onPowerSuspend(cb: (at: number) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<number>('power-suspend', (e) => cb(e.payload));
}

export async function onPowerResume(cb: (at: number) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<number>('power-resume', (e) => cb(e.payload));
}

/** The user moved the mouse after being idle, or unlocked the PC. */
export async function onUserReturned(cb: () => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen('user-returned', () => cb());
}

/** Ask the system for a one-shot "mouse moved" notice; only wanted while the session is idle. */
export async function watchUserReturn(enabled: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('watch_user_return', { enabled }).catch(() => {});
}

/** Rust is about to quit (tray Quit, window closed): save, then call exitReady(). */
export async function onAppExiting(cb: () => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen('app-exiting', () => cb());
}

export async function exitReady(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('exit_ready').catch(() => {});
}

export async function getActiveWindow(): Promise<ActiveWindow> {
  if (isTauriEnv()) {
    return invoke<ActiveWindow>('get_active_window');
  }
  return {
    processName: 'Code.exe',
    windowTitle: 'app.ts - pop_OUT - Visual Studio Code',
    exePath: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
    isSelf: false,
    idleSeconds: 0,
    timestamp: Date.now(),
  };
}

/** True while a full-screen app, game or presentation is on (or the PC is locked). */
export async function isUserBusy(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('is_user_busy').catch(() => false);
}

export async function listRunningApps(): Promise<RunningApp[]> {
  if (isTauriEnv()) {
    return invoke<RunningApp[]>('list_running_apps');
  }
  // Realistic Windows preview list for browser verification
  return [
    { processName: 'Code.exe', windowTitle: 'pop_OUT - Visual Studio Code', exePath: '' },
    { processName: 'msedge.exe', windowTitle: 'GitHub - adnanbkz/pop_OUT - Microsoft Edge', exePath: '' },
    { processName: 'WindowsTerminal.exe', windowTitle: 'PowerShell', exePath: '' },
    { processName: 'Obsidian.exe', windowTitle: 'Notes - Obsidian', exePath: '' },
    { processName: 'Figma.exe', windowTitle: 'pop_OUT UI - Figma', exePath: '' },
    { processName: 'Discord.exe', windowTitle: '#general - Discord', exePath: '' },
    { processName: 'Spotify.exe', windowTitle: 'Lofi Focus Beats - Spotify', exePath: '' },
  ];
}

// In a browser (npm run preview, the tests) the pet's page is a frame inside the main one, and the
// two talk through `preview` instead of through Rust. See ui/preview.ts.
type PreviewListener = (detail: unknown) => void;
const previewListeners = new Map<string, Set<PreviewListener>>();

/** Called by the page on the other side of the frame. */
export function previewReceive(event: string, detail: unknown): void {
  previewListeners.get(event)?.forEach((cb) => cb(detail));
}

let previewOther: ((event: string, detail: unknown) => void) | null = null;
export function connectPreview(other: (event: string, detail: unknown) => void): void {
  previewOther = other;
}

function previewSend(event: string, detail: unknown = null): void {
  previewOther?.(event, detail);
}

/** An event from Rust, or from the other page in a browser. */
async function on<T>(event: string, cb: (detail: T) => void): Promise<UnlistenFn> {
  if (isTauriEnv()) return listen<T>(event, (e) => cb(e.payload));
  const all = previewListeners.get(event) ?? new Set();
  previewListeners.set(event, all.add(cb as PreviewListener));
  return () => all.delete(cb as PreviewListener);
}

export async function syncDesktopPet(petState: DesktopPetState): Promise<void> {
  if (isTauriEnv()) await invoke('sync_desktop_pet', { state: petState }).catch(() => {});
  else previewSend('pet-sync', petState);
}

/** Something to show on the pet's window. */
export type BubbleShown = OverlayPayload & { bubbleSide?: 'left' | 'right'; vertical?: 'bottom' | 'top' };
export type PetSynced = DesktopPetState & { bubbleSide?: 'left' | 'right'; vertical?: 'bottom' | 'top' };
export const onPetSync = (cb: (state: PetSynced) => void) => on('pet-sync', cb);
export const onBubble = (cb: (bubble: BubbleShown) => void) => on('pop-show', cb);
export const onBubbleClosed = (cb: (e: { showId: number }) => void) => on('bubble-closed', cb);
export const onPetWalk = (cb: (e: { walking: boolean; facing: 'left' | 'right' | 'center' }) => void) =>
  on('pet-walk-state', cb);
let previewShowId = 0;

/**
 * Shows a bubble and returns its id (pass it to dismissPetBubble to close only that bubble), or null
 * if it could not be shown: whoever speaks has more to do afterwards. While the pet's window is still
 * opening, Rust keeps the bubble for it.
 */
export async function showPetOverlay(payload: OverlayPayload): Promise<number | null> {
  if (isTauriEnv()) {
    return invoke<number>('show_overlay', { payload }).catch(() => null);
  }
  previewShowId += 1;
  previewSend('pop-show', { ...payload, showId: previewShowId });
  return previewShowId;
}

/**
 * Closes the bubble with this id; an older id is ignored, so a late auto-hide can't cancel a
 * newer bubble. Without an id it closes whatever bubble is open.
 */
export async function dismissPetBubble(showId?: number | null): Promise<void> {
  if (isTauriEnv()) {
    await invoke('dismiss_overlay_bubble', { showId: showId ?? null }).catch(() => {});
    return;
  }
  previewSend('bubble-closed', { showId: showId ?? previewShowId });
}

export async function resetDesktopPetPosition(corner: OverlayCorner, petSize: PetSize): Promise<PetPosition | null> {
  if (isTauriEnv()) {
    return invoke<PetPosition | null>('reset_pet_position', { corner, petSize }).catch(() => null);
  }
  return null;
}

/** Where the pet's window ended up: which way it grew, so the page knows where the pet stands in it. */
export interface PetLayout {
  /** The bubble grew to this side of the pet. */
  side: 'left' | 'right';
  /** 'top': the pet is at the top of the screen, so the bubble hangs below it. */
  vertical: 'bottom' | 'top';
}
const PREVIEW_LAYOUT: PetLayout = { side: 'left', vertical: 'bottom' };

/** Make room for the pet's menu (`height` px of it), or go back to the size of the pet. */
export async function setOverlayExpanded(expanded: boolean, height = 0): Promise<PetLayout> {
  if (isTauriEnv()) {
    return invoke<PetLayout>('set_overlay_expanded', { expanded, height }).catch(() => PREVIEW_LAYOUT);
  }
  previewSend('overlay-size', expanded ? height : 0);
  return PREVIEW_LAYOUT;
}

/** The page measured the bubble it was sent: make room for it. Null when a newer one took its place. */
export async function fitOverlayBubble(showId: number, height: number): Promise<PetLayout | null> {
  if (isTauriEnv()) {
    return invoke<PetLayout | null>('fit_overlay_bubble', { showId, height }).catch(() => null);
  }
  previewSend('overlay-size', height);
  return PREVIEW_LAYOUT;
}

/** What the pet window can ask the main window to do. 'ready': its page loaded, send it the pet. */
export type OverlayAction =
  | 'dismiss'
  /** "Take me back": bring the work window to the front. */
  | 'take-back'
  | 'break5'
  | 'resume'
  | 'stop'
  | 'allow-once'
  | 'always-allow'
  | 'open-main'
  | 'toggle-pause'
  | 'reset-pos'
  | 'hide-pet'
  | 'motivate-now'
  | 'ready';

export async function sendOverlayAction(
  action: OverlayAction,
  target?: string | null,
): Promise<void> {
  if (isTauriEnv()) {
    await invoke('overlay_action', { action, target: target ?? null });
  } else {
    previewSend('overlay-action', { action, target: target ?? null });
  }
}

export async function updateTrayState(
  tooltip: string,
  lang: Lang,
  isPaused: boolean,
  hasSession: boolean,
  hasNudge = false,
  recent: string[] = [],
  hotkeys: HotkeyMode = 'off',
): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('update_tray', {
    tooltip,
    labels: trayLabels(lang, isPaused, recent, hotkeys),
    hasSession,
    isPaused,
    hasNudge,
  }).catch(() => {});
}

/** Turn the global shortcuts on or off; returns the commands whose keys another app already has. */
export async function setGlobalHotkeys(mode: HotkeyMode): Promise<string[]> {
  if (!isTauriEnv()) return [];
  return invoke<string[]>('set_hotkeys', { mode }).catch(() => []);
}

/** The tray menu's words, with the shortcut next to the items that have one. */
export function trayLabels(lang: Lang, isPaused: boolean, recent: string[], hotkeys: HotkeyMode) {
  return {
    open: t(lang, 'trayOpen'),
    pause: withHotkey(isPaused ? t(lang, 'trayResume') : t(lang, 'trayPause'), hotkeyCombo(hotkeys, 'pause')),
    togglePet: t(lang, 'trayTogglePet'),
    testPop: t(lang, 'trayTestPop'),
    restoreShield: t(lang, 'trayRestoreShield'),
    dismissNudge: withHotkey(t(lang, 'trayDismissNudge'), hotkeyCombo(hotkeys, 'bubble')),
    break5: t(lang, 'trayBreak5'),
    quit: t(lang, 'trayQuit'),
    recent: recent.map((label, i) => (i === 0 ? withHotkey(label, hotkeyCombo(hotkeys, 'start')) : label)),
  };
}

/** A notification of the system in place of the pet's bubble; false when it won't show it. */
export async function showToast(
  tag: ToastTag,
  title: string,
  text: string,
  buttons: ToastButton[],
  silent: boolean,
): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('show_toast', { tag, title, text, buttons, silent }).catch(() => false);
}

export async function hideToast(tag: ToastTag): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('hide_toast', { tag }).catch(() => {});
}

/** A button pressed on one of pop_OUT's notifications. */
export async function onToastAction(cb: (action: ToastButton['id']) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<ToastButton['id']>('toast-action', (e) => cb(e.payload));
}

/** True when pop_OUT was started at sign-in (the main window stayed hidden in the tray). Only the first time it is asked. */
export async function launchedAtLogin(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('launched_at_login').catch(() => false);
}

/** True when the main window stayed hidden in the tray: at sign-in, or after a crash if it was there. */
export async function stayedHidden(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('stayed_hidden').catch(() => false);
}

/** Bring the main window out of the tray (the same path as the pet's "open pop_OUT"). */
export async function showMainWindow(): Promise<void> {
  await sendOverlayAction('open-main').catch(() => {});
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (!isTauriEnv()) return enabled;
  return invoke<boolean>('set_autostart', { enabled }).catch(() => false);
}

export async function getAutostart(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('get_autostart').catch(() => false);
}

// ==================== FOCUS SHIELD (WINDOW + HOSTS + FIREWALL) ====================

let previewShieldStatus: ShieldStatus = {
  osActive: false,
  domainsCount: 0,
  ipsCount: 0,
  domains: [],
  ips: [],
  expiresAtMs: null,
  staleRecovery: false,
  isElevated: false,
};

export async function recordAllowedWindow(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('record_allowed_window').catch(() => {});
}

/**
 * Bring the last work window to the front. 'same': it is the window already there (the work is in
 * another tab of the same browser). 'gone': it was closed, or there was none yet. 'refused': the
 * system did not let it come forward (on Windows its button flashes in the taskbar instead).
 */
export type WentBack = 'done' | 'same' | 'gone' | 'refused';

export async function returnToWork(): Promise<WentBack> {
  if (!isTauriEnv()) return 'done';
  return invoke<WentBack>('return_to_work').catch(() => 'gone' as const);
}

/** The press on the pet is over: the window they were using gets the keyboard back (only Windows takes it). */
export async function giveBackKeyboard(): Promise<void> {
  if (isTauriEnv()) await invoke('give_back_keyboard').catch(() => {});
}

/** Open the folder with everything pop_OUT has saved, so anyone can look at it. */
export async function openDataFolder(): Promise<void> {
  if (isTauriEnv()) await invoke('open_data_folder').catch(() => {});
}

/** Open the whole privacy policy in the person's own browser. pop_OUT itself stays offline. */
export async function openPolicy(spanish: boolean): Promise<void> {
  if (isTauriEnv()) await invoke('open_policy', { spanish }).catch(() => {});
}

export async function enforceWindowShield(expectedProcess: string, closeApp: boolean): Promise<boolean> {
  if (!isTauriEnv()) return true;
  return invoke<boolean>('enforce_window_shield', { expectedProcess, closeApp }).catch(() => false);
}

export async function getShieldStatus(): Promise<ShieldStatus> {
  if (!isTauriEnv()) return { ...previewShieldStatus };
  return invoke<ShieldStatus>('get_shield_status').catch(() => ({ ...previewShieldStatus }));
}

export async function applyOsShield(plan: ShieldPlan): Promise<ShieldApplyResult> {
  if (!isTauriEnv()) {
    previewShieldStatus = {
      osActive: plan.domains.length > 0 || plan.ips.length > 0,
      domainsCount: plan.domains.length,
      ipsCount: plan.ips.length,
      domains: [...plan.domains],
      ips: [...plan.ips],
      expiresAtMs: plan.expiresAtMs,
      staleRecovery: false,
      isElevated: true,
    };
    return {
      ok: true,
      cancelled: false,
      message: 'Preview shield active',
      status: { ...previewShieldStatus },
    };
  }
  return invoke<ShieldApplyResult>('apply_os_shield', { plan }).catch(failedShieldCall);
}

export async function clearOsShield(): Promise<ShieldApplyResult> {
  if (!isTauriEnv()) {
    previewShieldStatus = {
      osActive: false,
      domainsCount: 0,
      ipsCount: 0,
      domains: [],
      ips: [],
      expiresAtMs: null,
      staleRecovery: false,
      isElevated: false,
    };
    return {
      ok: true,
      cancelled: false,
      message: 'Preview shield cleared',
      status: { ...previewShieldStatus },
    };
  }
  return invoke<ShieldApplyResult>('clear_os_shield').catch(failedShieldCall);
}

/**
 * The call itself failed, so it says nothing about what is blocked now: ask Windows again rather
 * than assume "nothing is blocked" (which would hide the Restore button while a block is on).
 */
async function failedShieldCall(err: unknown): Promise<ShieldApplyResult> {
  return { ok: false, cancelled: false, message: String(err), status: await getShieldStatus() };
}

export async function setCompactWindowMode(compact: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('set_compact_mode', { compact }).catch(() => {});
}

/** Whether the window is the small one already: a page that is loaded again does not know. */
export async function isCompactWindow(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('is_compact').catch(() => false);
}

export async function setMinimizeToTrayPref(enabled: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('set_minimize_to_tray', { enabled }).catch(() => {});
}

/** Next to the clock, or minimized where there is no tray. */
export async function hideToTray(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('hide_main_window').catch(() => {});
}

export async function closeOrHideWindow(): Promise<void> {
  if (!isTauriEnv()) return;
  await getCurrentWindow().close().catch(() => {});
}

export async function onActiveWindowChanged(cb: (win: ActiveWindow) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<ActiveWindow>('win-active-changed', (e) => cb(e.payload));
}

export type TrayCommand =
  | 'toggle-pause'
  | 'test-pop'
  | 'toggle-pet'
  | 'restore-shield'
  | 'dismiss-nudge'
  | 'break5'
  /** Close whatever the pet is saying (a global shortcut). */
  | 'dismiss-bubble'
  /** Start recent task n again. */
  | `start:${number}`;

export async function onTrayCommand(cb: (cmd: TrayCommand) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<TrayCommand>('tray-command', (e) => cb(e.payload));
}

export async function onOverlayAction(
  cb: (ev: {
    action: OverlayAction;
    target: string | null;
  }) => void,
): Promise<UnlistenFn> {
  return on('overlay-action', cb);
}

export async function onPetMoved(cb: (pos: PetPosition) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<PetPosition>('pet-moved', (e) => cb(e.payload));
}
