// Incognito / private windows are invisible to extensions unless the user allows them,
// so browsing there can't be checked. This finds out whether to show a tip about it.
import type { Key } from './i18n';

/** The tip to show, or null when access is allowed (or the browser can't tell us). */
export async function incognitoTipKey(): Promise<Key | null> {
  let allowed: boolean | undefined;
  try {
    allowed = await chrome.extension?.isAllowedIncognitoAccess?.();
  } catch {
    allowed = undefined;
  }
  if (allowed !== false) return null;
  // Firefox calls them private windows and has its own setting for it.
  return chrome.runtime.getURL('').startsWith('moz-extension:') ? 'incognitoFirefox' : 'incognitoChrome';
}
