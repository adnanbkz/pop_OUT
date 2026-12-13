// A keyboard shortcut as the browser reports it, written the way people read it on their computer.

/** Firefox's words for the modifier keys on a Mac, and the symbols the Mac (and Chrome) use. */
const MAC_SYMBOLS: Record<string, string> = {
  MacCtrl: '⌃', // the Control key
  Alt: '⌥', // Option
  Shift: '⇧',
  Command: '⌘',
  Ctrl: '⌘', // in a manifest, "Ctrl" means Command on a Mac
};
/** The Mac's own order for modifier keys: Control, Option, Shift, Command. */
const MAC_ORDER = '⌃⌥⇧⌘';

/**
 * Chrome and Edge report a shortcut ready to show: "⌃⇧O" on a Mac, "Alt+Shift+O" elsewhere.
 * Firefox reports the words of the manifest or of its shortcut page, so on a Mac it says
 * "MacCtrl+Shift+O", which is no key anyone can find. On a Mac those words become the symbols on
 * the keys, in the Mac's order, the same as Chrome shows. Anything else is left as it is.
 */
export function shortcutText(shortcut: string, mac: boolean): string {
  if (!mac) return shortcut;
  const parts = shortcut.split('+');
  const key = parts.pop() ?? '';
  if (!parts.length || !parts.every((p) => p in MAC_SYMBOLS)) return shortcut; // Chrome's, already symbols
  const symbols = [...new Set(parts.map((p) => MAC_SYMBOLS[p]))];
  return symbols.sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b)).join('') + key;
}
