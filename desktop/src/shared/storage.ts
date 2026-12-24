// What the app keeps on this computer: the settings, the diary and the running session. Rust writes the
// files; in a browser (npm run preview) the page's own storage stands in for them.
//
// Apart from bridge.ts because reading old files needs the rules, and the pet's page, which uses the
// bridge too, must stay small.
import { invoke } from '@tauri-apps/api/core';
import { defaultSettings, restoreSession, sessionForDisk } from '../../../crates/popout-wasm/core.ts';
import { isTauriEnv } from './bridge.ts';
import { cleanState } from './clean.ts';
import { detectLang } from './i18n.ts';
import type { PersistedState, Session } from './types.ts';

export function defaultPersistedState(): PersistedState {
  const settings = defaultSettings(detectLang());
  return {
    version: 1,
    settings,
    customPets: [],
    history: [],
    tasks: [],
    lastPresetId: settings.presets[0].id,
    lastGoalMin: 25,
    // Somebody new has nothing to be told about the pets they had before.
    metMofle: true,
  };
}

const LOCAL_STORAGE_KEY = 'pop_out_windows_preview_state_v1';

/** How the saved state was recovered, so the UI can tell the user (null = loaded normally). */
export type StateRecovery = 'restoredBackup' | 'reset' | null;

export interface LoadedPersistedState {
  state: PersistedState;
  recovery: StateRecovery;
  /** The file has tasks or days too old to keep. They are not in `state`, but still on the disk. */
  dropped?: boolean;
}

function readSaved(raw: string, defaults: PersistedState): { state: PersistedState; dropped: boolean } | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const state = cleanState(parsed, defaults, Date.now());
    const { tasks, history } = parsed as Record<string, unknown>;
    const less = (now: unknown[] | undefined, saved: unknown) => Array.isArray(saved) && saved.length > (now?.length ?? 0);
    return { state, dropped: less(state.tasks, tasks) || less(state.history, history) };
  } catch {
    return null;
  }
}

/** Turn saved JSON into a full state, or null if it isn't usable (bad JSON or wrong shape). */
export function parseSavedState(raw: string, defaults: PersistedState): PersistedState | null {
  return readSaved(raw, defaults)?.state ?? null;
}

export async function loadPersistedState(): Promise<LoadedPersistedState> {
  const defaults = defaultPersistedState();
  if (isTauriEnv()) {
    try {
      // Rust already checked the JSON, fell back to state.json.bak and moved a damaged file aside.
      const loaded = await invoke<{ json: string | null; recovery: StateRecovery }>('load_state');
      if (!loaded.json) return { state: defaults, recovery: loaded.recovery ?? null };
      const saved = readSaved(loaded.json, defaults);
      return saved ? { ...saved, recovery: loaded.recovery ?? null } : { state: defaults, recovery: 'reset' };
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
  const saved = readSaved(raw, defaults);
  if (saved) return { ...saved, recovery: null };
  // Keep the damaged copy aside instead of letting the next save overwrite it.
  try {
    localStorage.setItem(`${LOCAL_STORAGE_KEY}_corrupt_${Date.now()}`, raw);
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Storage full or blocked: defaults still work for this run.
  }
  return { state: defaults, recovery: 'reset' };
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

// ---------- The running session ----------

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

/** A session that is over. */
export interface EndedSession {
  session: Session;
  completed: boolean;
}

/** Those the last run could not put in the diary (see saveActiveSession). */
export function endedInFile(saved: unknown, lastBankedStart = 0): EndedSession[] {
  const ended = (saved as { ended?: unknown } | null)?.ended;
  if (!Array.isArray(ended)) return [];
  return ended.flatMap((one: Partial<EndedSession> | null) => {
    // Asked about so much later, the rules check it as they do with any other and never let it go on.
    const { bank } = restoreSession(one?.session ?? null, Number.MAX_SAFE_INTEGER);
    return bank && bank.startedAt > lastBankedStart ? [{ session: bank, completed: one?.completed === true }] : [];
  });
}

/**
 * Save the running session to its own small file, noting whether the network block is on right now.
 * Those that ended while the diary could not be saved wait in there too. With none of them, the file
 * goes. In the browser preview this is synchronous, so it also works from a pagehide handler.
 */
export async function saveActiveSession(session: Session | null, networkBlockOn: boolean, ended: EndedSession[] = []): Promise<void> {
  const file = {
    ...(session && sessionForDisk(session, networkBlockOn)),
    ...(ended.length > 0 && { ended: ended.map((one) => ({ ...one, session: sessionForDisk({ ...one.session, done: false }, false) })) }),
  };
  const json = Object.keys(file).length ? JSON.stringify(file) : null;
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
