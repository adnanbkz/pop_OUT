// Clean bridge to Tauri v2 backend commands & events, with an automatic
// browser preview fallback so the UI can also be verified in Chromium.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { defaultSettings, sessionForDisk } from './engine.ts';
import { t } from './i18n.ts';
import { prefersReducedMotion } from './motion.ts';
import { cleanHotkeyMode, hotkeyCombo, withHotkey } from './hotkeys.ts';
import { cleanRecentTasks, withoutMissingPresets } from './recent.ts';
import type { ToastButton, ToastTag } from './toast.ts';
import type {
  ActiveWindow,
  DesktopPetState,
  HotkeyMode,
  Lang,
  OverlayCorner,
  OverlayPayload,
  PersistedState,
  PetPosition,
  PetSize,
  RunningApp,
  Session,
  ShieldApplyResult,
  ShieldPlan,
  ShieldStatus,
} from './types.ts';

export { defaultSettings };

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ !== 'undefined';
}

export function defaultPersistedState(): PersistedState {
  const settings = defaultSettings();
  // With Windows animations turned off, start with the walk across the screen off too.
  if (prefersReducedMotion()) settings.walkOnDistraction = false;
  return {
    version: 1,
    settings,
    customPets: [],
    history: [],
    lastPresetId: settings.presets[0].id,
    lastGoalMin: 25,
  };
}

const LOCAL_STORAGE_KEY = 'pop_out_windows_preview_state_v1';

/** How the saved state was recovered, so the UI can tell the user (null = loaded normally). */
export type StateRecovery = 'restoredBackup' | 'reset' | null;

export interface LoadedPersistedState {
  state: PersistedState;
  recovery: StateRecovery;
}

/** Turn saved JSON into a full state, or null if it isn't usable (bad JSON or wrong shape). */
export function parseSavedState(raw: string, defaults: PersistedState): PersistedState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return mergeState(defaults, parsed as Partial<PersistedState>);
  } catch {
    return null;
  }
}

export async function loadPersistedState(): Promise<LoadedPersistedState> {
  const defaults = defaultPersistedState();
  if (isTauriEnv()) {
    try {
      // Rust already checked the JSON, fell back to state.json.bak and moved a damaged file aside.
      const loaded = await invoke<{ json: string | null; recovery: StateRecovery }>('load_state');
      if (!loaded.json) return { state: defaults, recovery: loaded.recovery ?? null };
      const state = parseSavedState(loaded.json, defaults);
      return state ? { state, recovery: loaded.recovery ?? null } : { state: defaults, recovery: 'reset' };
    } catch {
      return { state: defaults, recovery: null };
    }
  }
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LOCAL_STORAGE_KEY);
  } catch {
    return { state: defaults, recovery: null };
  }
  if (!raw) return { state: defaults, recovery: null };
  const state = parseSavedState(raw, defaults);
  if (state) return { state, recovery: null };
  // Keep the damaged copy aside instead of letting the next save overwrite it.
  try {
    localStorage.setItem(`${LOCAL_STORAGE_KEY}_corrupt_${Date.now()}`, raw);
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Storage full or blocked: defaults still work for this run.
  }
  return { state: defaults, recovery: 'reset' };
}

function mergeState(base: PersistedState, saved: Partial<PersistedState>): PersistedState {
  // A file saved before Delete preset cleaned up after itself can still name a deleted preset.
  const merged = mergeSaved(base, saved);
  return withoutMissingPresets(merged, merged.settings.presets);
}

function mergeSaved(base: PersistedState, saved: Partial<PersistedState>): PersistedState {
  const savedSettings =
    saved.settings && typeof saved.settings === 'object' && !Array.isArray(saved.settings) ? saved.settings : undefined;
  const rawPresets =
    Array.isArray(savedSettings?.presets) && savedSettings.presets.length ? savedSettings.presets : base.settings.presets;
  const presets = rawPresets.map((p) => ({
    ...p,
    blockedIps: Array.isArray(p.blockedIps) ? p.blockedIps : [],
  }));
  return {
    ...base,
    ...saved,
    version: 1,
    settings: {
      ...base.settings,
      ...(savedSettings ?? {}),
      motivationPhrases: Array.isArray(savedSettings?.motivationPhrases)
        ? savedSettings.motivationPhrases
        : base.settings.motivationPhrases,
      presets,
      hotkeys: cleanHotkeyMode(savedSettings?.hotkeys),
    },
    customPets: Array.isArray(saved.customPets) ? saved.customPets : base.customPets,
    history: Array.isArray(saved.history) ? saved.history : base.history,
    recentTasks: cleanRecentTasks(saved.recentTasks),
  };
}

/**
 * A save after a deletion that has not worked yet. Until one does, every save is that kind: a
 * plain save would turn the older state.json, which still holds the deleted data, into the backup.
 */
let pendingForget: { dropDamagedCopies: boolean } | null = null;

/** True while a save after a deletion has not worked yet (the app tries again when it quits). */
export function forgetSavePending(): boolean {
  return pendingForget !== null;
}

export async function savePersistedState(state: PersistedState): Promise<void> {
  if (pendingForget) return savePersistedStateForgetting(state, pendingForget.dropDamagedCopies);
  const json = JSON.stringify(state);
  if (isTauriEnv()) {
    await invoke('save_state', { json });
    return;
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, json);
  } catch {
    // Ignore quota errors in preview mode
  }
}

/**
 * Save right after the user deleted something (statistics, recent tasks, a pet, a preset).
 * A plain save keeps the previous state.json as state.json.bak, so the deleted data would stay
 * on disk; this one rewrites the backup too. `dropDamagedCopies` (Reset local history only) also
 * deletes damaged copies kept aside (state.corrupt-….json). Removing a pet or a preset leaves them:
 * such a file is the user's only copy of everything from before the damage, and the start-up
 * notice told them it was kept.
 */
export async function savePersistedStateForgetting(state: PersistedState, dropDamagedCopies = false): Promise<void> {
  const drop = dropDamagedCopies || pendingForget?.dropDamagedCopies === true;
  pendingForget = { dropDamagedCopies: drop };
  const json = JSON.stringify(state);
  if (isTauriEnv()) {
    // On failure this throws and pendingForget stays, so the next save tries again.
    await invoke('save_state_forgetting', { json, dropDamagedCopies: drop });
    pendingForget = null;
    return;
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, json);
    if (drop) {
      // The preview's damaged copies, kept aside by loadPersistedState.
      const aside: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(`${LOCAL_STORAGE_KEY}_corrupt_`)) aside.push(key);
      }
      for (const key of aside) localStorage.removeItem(key);
    }
  } catch {
    // Ignore quota errors in preview mode
  }
  pendingForget = null;
}

// ==================== RUNNING SESSION CHECKPOINT ====================

const SESSION_STORAGE_KEY = 'pop_out_windows_preview_session_v1';

/** The session saved by the previous run (unchecked; see restoreSession), or null when there is none. */
export async function loadActiveSession(): Promise<unknown> {
  let raw: string | null = null;
  if (isTauriEnv()) {
    raw = await invoke<string | null>('load_session').catch(() => null);
  } else {
    try {
      raw = localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      raw = null;
    }
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    // Damaged, so nothing to resume: hand it on as junk, and restoreSession says to delete it.
    return raw;
  }
}

/**
 * Save the running session to its own small file (null clears it), noting whether the network
 * block is on right now. In the browser preview this is synchronous, so it also works from a
 * pagehide handler.
 */
export async function saveActiveSession(session: Session | null, networkBlockOn: boolean): Promise<void> {
  const json = session ? JSON.stringify(sessionForDisk(session, networkBlockOn)) : null;
  if (isTauriEnv()) {
    await invoke('save_session', { json }).catch(() => {});
    return;
  }
  try {
    if (json) localStorage.setItem(SESSION_STORAGE_KEY, json);
    else localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore quota errors in preview mode
  }
}

// ==================== SYSTEM NOTIFICATIONS (sleep/wake, user back) ====================

/** The PC is about to sleep; `at` is when Windows said so. */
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

/** Ask Windows for a one-shot "mouse moved" notice; only wanted while the session is idle. */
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

export async function syncDesktopPet(petState: DesktopPetState): Promise<void> {
  if (isTauriEnv()) {
    await invoke('sync_desktop_pet', { state: petState }).catch(() => {});
    return;
  }
  window.dispatchEvent(new CustomEvent<DesktopPetState>('popout:preview-pet-sync', { detail: petState }));
}

/** Shows a bubble and returns its id (pass it to dismissPetBubble to close only that bubble). */
export async function showPetOverlay(payload: OverlayPayload): Promise<number | null> {
  if (isTauriEnv()) {
    return invoke<number>('show_overlay', { payload });
  }
  window.dispatchEvent(new CustomEvent<OverlayPayload>('popout:preview-overlay', { detail: payload }));
  return null;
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
  window.dispatchEvent(new CustomEvent('popout:preview-bubble-dismiss'));
}

export async function resetDesktopPetPosition(corner: OverlayCorner, petSize: PetSize): Promise<PetPosition | null> {
  if (isTauriEnv()) {
    return invoke<PetPosition | null>('reset_pet_position', { corner, petSize }).catch(() => null);
  }
  window.dispatchEvent(new CustomEvent('popout:preview-pet-reset'));
  return null;
}

export async function setOverlayExpanded(expanded: boolean): Promise<{ side: 'left' | 'right'; vertical: 'bottom' | 'top' }> {
  if (isTauriEnv()) {
    return invoke<{ side: 'left' | 'right'; vertical: 'bottom' | 'top' }>('set_overlay_expanded', { expanded }).catch(
      () => ({ side: 'left', vertical: 'bottom' }),
    );
  }
  return { side: 'left', vertical: 'bottom' };
}

/** What the pet window can ask the main window to do. 'ready': its page loaded, send it the pet. */
export type OverlayAction =
  | 'dismiss'
  | 'break5'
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

/** A Windows notification in place of the pet's bubble; false when Windows won't show it. */
export async function showWindowsToast(
  tag: ToastTag,
  title: string,
  text: string,
  buttons: ToastButton[],
  silent: boolean,
): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('show_toast', { tag, title, text, buttons, silent }).catch(() => false);
}

export async function hideWindowsToast(tag: ToastTag): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('hide_toast', { tag }).catch(() => {});
}

/** A button pressed on one of pop_OUT's Windows notifications. */
export async function onToastAction(cb: (action: ToastButton['id']) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<ToastButton['id']>('toast-action', (e) => cb(e.payload));
}

/** True when Windows started pop_OUT at sign-in (the main window stayed hidden in the tray). */
export async function launchedAtLogin(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('launched_at_login').catch(() => false);
}

/** Bring the main window out of the tray (the same path as the pet's "open pop_OUT"). */
export async function showMainWindow(): Promise<void> {
  await sendOverlayAction('open-main').catch(() => {});
}

export async function setWindowsAutostart(enabled: boolean): Promise<boolean> {
  if (!isTauriEnv()) return enabled;
  return invoke<boolean>('set_autostart', { enabled }).catch(() => false);
}

export async function getWindowsAutostart(): Promise<boolean> {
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

export async function setMinimizeToTrayPref(enabled: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('set_minimize_to_tray', { enabled }).catch(() => {});
}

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
  /** Start recent task n again (see recent.ts). */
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
  if (!isTauriEnv()) return () => {};
  return listen<{
    action: OverlayAction;
    target: string | null;
  }>('overlay-action', (e) => cb(e.payload));
}

export async function onPetMoved(cb: (pos: PetPosition) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<PetPosition>('pet-moved', (e) => cb(e.payload));
}
