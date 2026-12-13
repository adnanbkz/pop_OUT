// Global keyboard shortcuts (opt-in, off by default): what they are and how they're shown.
// Windows does the listening (RegisterHotKey, see src-tauri/src/hotkeys.rs); this only names them.
import type { HotkeyMode } from './types.ts';

export const HOTKEY_MODES: readonly HotkeyMode[] = ['off', 'ctrl-alt-shift', 'ctrl-alt'];

/** The letter for each command (matches HOTKEYS in hotkeys.rs). */
export const HOTKEY_KEYS = { pause: 'P', bubble: 'B', start: 'F' } as const;
export type HotkeyCommand = keyof typeof HOTKEY_KEYS;

/** Command names as Rust reports them when Windows refuses a combination. */
const RUST_ACTIONS: Record<string, HotkeyCommand> = {
  'toggle-pause': 'pause',
  'dismiss-bubble': 'bubble',
  'start:0': 'start',
};

/** A saved value, or 'off' for anything unknown. */
export function cleanHotkeyMode(mode: unknown): HotkeyMode {
  return HOTKEY_MODES.includes(mode as HotkeyMode) ? (mode as HotkeyMode) : 'off';
}

/** The modifier part, e.g. "Ctrl+Alt+Shift" (key names are the same on Windows in every language). */
export function hotkeyModifiers(mode: HotkeyMode): string | null {
  if (mode === 'ctrl-alt-shift') return 'Ctrl+Alt+Shift';
  if (mode === 'ctrl-alt') return 'Ctrl+Alt';
  return null;
}

/** The full combination for a command, e.g. "Ctrl+Alt+Shift+P", or null when shortcuts are off. */
export function hotkeyCombo(mode: HotkeyMode, command: HotkeyCommand): string | null {
  const mods = hotkeyModifiers(mode);
  return mods ? `${mods}+${HOTKEY_KEYS[command]}` : null;
}

/** A tray menu label with its shortcut on the right ("\t" is the Windows menu convention). */
export function withHotkey(label: string, combo: string | null): string {
  return combo ? `${label}\t${combo}` : label;
}

/** The combinations Windows refused, as the user would type them. */
export function refusedCombos(mode: HotkeyMode, failedActions: string[]): string[] {
  return failedActions
    .map((action) => RUST_ACTIONS[action])
    .filter((cmd): cmd is HotkeyCommand => Boolean(cmd))
    .map((cmd) => hotkeyCombo(mode, cmd))
    .filter((combo): combo is string => Boolean(combo));
}
