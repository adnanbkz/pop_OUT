// The system pop_OUT runs on and what can be done on it: the answer of `platform_info`
// (src-tauri/src/platform/mod.rs). What cannot be done is not offered, or it is explained: no switch
// that does nothing, and no words that say pop_OUT is watching when it can't.
import type { Key } from './i18n.ts';
import type { BlockMode, Sees } from './types.ts';

export interface PlatformInfo {
  system: 'windows' | 'linux' | 'macos';
  /** How much is known of the window in front. */
  sees: Sees;
  /** Tell how long nobody has touched the computer. */
  idle: boolean;
  /** The pet can stand in front of other windows. */
  floatingPet: boolean;
  /** Stop websites and addresses from loading (Windows only). */
  networkBlock: boolean;
  /** An icon next to the clock, to come back from when the window is hidden. */
  tray: boolean;
  autostart: boolean;
  /** Minimize the window of a blocked app. */
  putAway: boolean;
  closeApps: boolean;
  /** Bring the last work window to the front. */
  goBack: boolean;
  hotkeys: boolean;
  notices: boolean;
  noticeButtons: boolean;
  /** Its window died too many times, so it stays in the main one (see src-tauri/src/revive.rs). */
  petFailed: boolean;
}

/** Everything is possible there. Also what the page in a browser (npm run preview) pretends to be. */
export const WINDOWS: Readonly<PlatformInfo> = {
  system: 'windows',
  sees: 'titles',
  idle: true,
  floatingPet: true,
  networkBlock: true,
  tray: true,
  autostart: true,
  putAway: true,
  closeApps: true,
  goBack: true,
  hotkeys: true,
  notices: true,
  noticeButtons: true,
  petFailed: false,
};

let here: Readonly<PlatformInfo> = WINDOWS;

export function setPlatform(info: PlatformInfo | null): void {
  here = info ?? WINDOWS;
}

/** Asked each time and not kept: on Linux it can change while pop_OUT is open. */
export const can = () => here;
export const onWindows = () => here.system === 'windows';
export const onMac = () => here.system === 'macos';
/** The apps in use are not known, so the session is a timer the person runs. */
export const isManual = () => here.sees === 'nothing';

/** The texts that name Windows, or something only it has, and the ones for the other systems. */
const ELSEWHERE: Partial<Record<Key, Key>> = {
  autostart: 'autostartAny',
  backRefused: 'backRefusedAny',
  bringNotCopied: 'bringNotCopiedAny',
  deskPetOffHint: 'deskPetOffHintAny',
  placeAutoHint: 'placeAutoHintAny',
  setWindows: 'setWindowsAny',
  trayHint: 'trayHintAny',
};

/** A Mac hides the whole app: nothing goes down to the Dock, where one would look for it. */
const ON_MAC: Partial<Record<Key, Key>> = {
  blockClose: 'blockCloseMac',
  blockShieldHint: 'blockShieldHintMac',
};

export const wordsHere = (key: Key): Key => (onWindows() ? key : ((onMac() ? ON_MAC[key] : undefined) ?? ELSEWHERE[key] ?? key));

/** The closest to what the person chose that can be done here. The choice itself stays as saved. */
export function blockModeHere(mode: BlockMode): BlockMode {
  if (mode === 'strict' && here.networkBlock) return mode;
  return mode !== 'nudge' && here.putAway ? 'shield' : 'nudge';
}
