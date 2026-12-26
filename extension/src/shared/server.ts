// The only door to the internet of the whole extension. Two things use it, and each of them only for who asks
// for it: the leaderboard with friends (board.ts) and the account that keeps your progress (account.ts).
import { SERVER } from './board-server';

export type Feature = 'board' | 'account';

export const serverExists = () => SERVER.url !== '';
export const accountsExist = () => serverExists() && SERVER.accounts;

// ---------- The Firefox question ----------
// Firefox 140 and later asks the person itself before an extension may send anything (see build.mjs).

function firefoxAsks(what: Feature): chrome.permissions.Permissions | null {
  const { browser_specific_settings: own } = chrome.runtime.getManifest() as { browser_specific_settings?: { gecko?: { data_collection_permissions?: { optional?: string[] } } } };
  // The code of an account is nothing to do with the leaderboard.
  const wanted = own?.gecko?.data_collection_permissions?.optional?.filter((kind) => what === 'account' || kind !== 'authenticationInfo');
  return wanted?.length ? ({ data_collection: wanted } as chrome.permissions.Permissions) : null;
}

/** Call it first thing in a click: after waiting for anything else, Firefox no longer takes it for one. */
export async function askBrowser(what: Feature): Promise<boolean> {
  const wanted = firefoxAsks(what);
  return !wanted || chrome.permissions.request(wanted).catch(() => false);
}

export async function browserLets(what: Feature): Promise<boolean> {
  const wanted = firefoxAsks(what);
  return !wanted || chrome.permissions.contains(wanted).catch(() => false);
}

// ---------- The wire ----------

const PATIENCE_MS = 10_000;

export interface Answer {
  ok: boolean;
  status: number;
  body: any;
}

/** Null when there was no answer. `token`: who is signed in. */
export async function askServer(path: string, asks: object, token?: string): Promise<Answer | null> {
  const address = `${SERVER.url}${path}`;
  const request: RequestInit = {
    method: 'POST',
    headers: { apikey: SERVER.key, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(asks),
    // Nothing of the browser goes with it: no cookies, no page it came from.
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(PATIENCE_MS),
  };
  try {
    const answer = await fetch(address, request);
    // Signing out answers with nothing at all.
    const body = answer.status === 204 ? null : await answer.json();
    return { ok: answer.ok, status: answer.status, body };
  } catch {
    return null;
  }
}
