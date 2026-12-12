// Clean bridge to Tauri v2 backend commands & events, with an automatic
// browser preview fallback so the UI can also be verified in Chromium.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { defaultSettings } from './engine.ts';
import { t } from './i18n.ts';
import type {
  ActiveWindow,
  DesktopPetState,
  Lang,
  OverlayCorner,
  OverlayPayload,
  PersistedState,
  PetPosition,
  PetSize,
  RunningApp,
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

export async function loadPersistedState(): Promise<PersistedState> {
  const defaults = defaultPersistedState();
  if (isTauriEnv()) {
    try {
      const raw = await invoke<string | null>('load_state');
      if (raw) return mergeState(defaults, JSON.parse(raw) as Partial<PersistedState>);
    } catch {
      // Fall through to defaults
    }
    return defaults;
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) return mergeState(defaults, JSON.parse(raw) as Partial<PersistedState>);
  } catch {
    // Ignore storage errors
  }
  return defaults;
}

function mergeState(base: PersistedState, saved: Partial<PersistedState>): PersistedState {
  const rawPresets = saved.settings?.presets?.length ? saved.settings.presets : base.settings.presets;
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
      ...(saved.settings ?? {}),
      motivationPhrases: Array.isArray(saved.settings?.motivationPhrases)
        ? saved.settings.motivationPhrases
        : base.settings.motivationPhrases,
      presets,
    },
    customPets: Array.isArray(saved.customPets) ? saved.customPets : base.customPets,
    history: Array.isArray(saved.history) ? saved.history : base.history,
  };
}

export async function savePersistedState(state: PersistedState): Promise<void> {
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

export async function hidePetOverlay(): Promise<void> {
  if (isTauriEnv()) {
    await invoke('hide_overlay');
  }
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

export async function sendOverlayAction(
  action: 'dismiss' | 'break5' | 'allow-once' | 'open-main' | 'toggle-pause' | 'reset-pos' | 'hide-pet' | 'motivate-now',
  target?: string | null,
): Promise<void> {
  if (isTauriEnv()) {
    await invoke('overlay_action', { action, target: target ?? null });
  }
}

export async function updateTrayState(tooltip: string, lang: Lang, isPaused: boolean, hasSession: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('update_tray', {
    tooltip,
    labels: {
      open: t(lang, 'trayOpen'),
      pause: isPaused ? t(lang, 'trayResume') : t(lang, 'trayPause'),
      togglePet: t(lang, 'trayTogglePet'),
      testPop: t(lang, 'trayTestPop'),
      restoreShield: t(lang, 'trayRestoreShield'),
      quit: t(lang, 'trayQuit'),
    },
    hasSession,
  }).catch(() => {});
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
  return invoke<ShieldApplyResult>('apply_os_shield', { plan }).catch((err) => ({
    ok: false,
    cancelled: false,
    message: String(err),
    status: { ...previewShieldStatus },
  }));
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
  return invoke<ShieldApplyResult>('clear_os_shield').catch((err) => ({
    ok: false,
    cancelled: false,
    message: String(err),
    status: { ...previewShieldStatus },
  }));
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

export async function onTrayCommand(
  cb: (cmd: 'toggle-pause' | 'test-pop' | 'toggle-pet' | 'restore-shield') => void,
): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<'toggle-pause' | 'test-pop' | 'toggle-pet' | 'restore-shield'>('tray-command', (e) => cb(e.payload));
}

export async function onOverlayAction(
  cb: (ev: {
    action: 'dismiss' | 'break5' | 'allow-once' | 'open-main' | 'toggle-pause' | 'reset-pos' | 'hide-pet' | 'motivate-now';
    target: string | null;
  }) => void,
): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<{
    action: 'dismiss' | 'break5' | 'allow-once' | 'open-main' | 'toggle-pause' | 'reset-pos' | 'hide-pet' | 'motivate-now';
    target: string | null;
  }>('overlay-action', (e) => cb(e.payload));
}

export async function onPetMoved(cb: (pos: PetPosition) => void): Promise<UnlistenFn> {
  if (!isTauriEnv()) return () => {};
  return listen<PetPosition>('pet-moved', (e) => cb(e.payload));
}
