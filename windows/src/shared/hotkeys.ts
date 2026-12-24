// Global keyboard shortcuts (opt-in, off by default): what they are and how they're shown.
// The system does the listening (see src-tauri/src/hotkeys.rs); this only names them.
import { onMac, onWindows } from './platform.ts';
import type { HotkeyMode } from './types.ts';

export const HOTKEY_MODES: readonly HotkeyMode[] = ['off', 'ctrl-alt-shift', 'ctrl-alt'];

/** The letter for each command (matches HOTKEYS in hotkeys.rs). */
export const HOTKEY_KEYS = { pause: 'P', bubble: 'B', start: 'F' } as const;
export type HotkeyCommand = keyof typeof HOTKEY_KEYS;

/** Command names as Rust reports them when the system refuses a combination. */
const RUST_ACTIONS: Record<string, HotkeyCommand> = {
  'toggle-pause': 'pause',
  'dismiss-bubble': 'bubble',
  'start:0': 'start',
};

/** A saved value, or 'off' for anything unknown. */
export function cleanHotkeyMode(mode: unknown): HotkeyMode {
  return HOTKEY_MODES.includes(mode as HotkeyMode) ? (mode as HotkeyMode) : 'off';
}

/**
 * The modifier part, e.g. "Ctrl+Alt+Shift" (key names are the same in every language). They are the
 * same keys on a Mac, by the names written on them there.
 */
export function hotkeyModifiers(mode: HotkeyMode): string | null {
  const keys = onMac() ? 'Control+Option' : 'Ctrl+Alt';
  if (mode === 'ctrl-alt-shift') return `${keys}+Shift`;
  return mode === 'ctrl-alt' ? keys : null;
}

/** The full combination for a command, e.g. "Ctrl+Alt+Shift+P", or null when shortcuts are off. */
export function hotkeyCombo(mode: HotkeyMode, command: HotkeyCommand): string | null {
  const mods = hotkeyModifiers(mode);
  return mods ? `${mods}+${HOTKEY_KEYS[command]}` : null;
}

/** A tray menu label with its shortcut: on the right on Windows ("\t" is its menu convention). */
export function withHotkey(label: string, combo: string | null): string {
  if (!combo) return label;
  return onWindows() ? `${label}\t${combo}` : `${label} (${combo})`;
}

/** The combinations the system refused, as the user would type them. */
export function refusedCombos(mode: HotkeyMode, failedActions: string[]): string[] {
  return failedActions
    .map((action) => RUST_ACTIONS[action])
    .filter((cmd): cmd is HotkeyCommand => Boolean(cmd))
    .map((cmd) => hotkeyCombo(mode, cmd))
    .filter((combo): combo is string => Boolean(combo));
}
