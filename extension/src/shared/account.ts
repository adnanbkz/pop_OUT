// The optional account: it keeps a copy of your progress, so that it is not lost with this browser. Only the
// background uses this file (the page asks it with a message), so two things never happen at once.
//
// What goes out: your e-mail, to sign in; and then the diary's numbers, how far your pets have got and your
// achievements. Never a task, a profile or a website. When: as a session ends, when the browser starts, when
// the diary is deleted, and when the account is opened. There is no clock asking for news.
//
// Signing in is with a code that arrives by e-mail. There is no password to choose, forget or have stolen.
import { cleanGrowth } from '../../../pets/growth.ts';
import { cleanTotals } from './clean';
import { cleanFeats, join, nothing, packed, recent, takeAway, unpacked, withoutNumbers, type Progress } from './progress';
import { accountsExist, askServer, browserLets, type Answer } from './server';

/** Who is signed in here. */
export interface Account {
  user: string;
  email: string;
  /** Opens the account for an hour. */
  token: string;
  until: number;
  /** Gets another one. It changes each time. */
  refresh: string;
  /** The last time all was saved (ms). */
  saved?: number;
  /** The diary was deleted here and the server doesn't know yet. */
  wipe?: boolean;
}

/** This browser's drawer in an account. It stays after signing out, or coming back would count everything twice. */
interface Drawer {
  id: string;
  /** The server has it. */
  known: boolean;
  /** What of all that is shown here came from the others. */
  others: Progress;
  /** What of this browser's own the server has. */
  sent: Progress;
}

/** email: not an address. code: wrong or too old. wait: too many e-mails. out: signed out. offline: no answer. */
export type AccountTrouble = 'email' | 'code' | 'wait' | 'out' | 'refused' | 'offline';
export type AccountReply = { trouble: AccountTrouble | null; data?: unknown };

const ACCOUNT = 'account';
/** One for each account that has been open here (nearly always one). */
const DRAWERS = 'drawers';
/** Set when the account was closed somewhere else, to say so once. */
export const ACCOUNT_GONE = 'accountGone';

export async function getAccount(): Promise<Account | null> {
  const a = (await chrome.storage.local.get(ACCOUNT))[ACCOUNT] as Partial<Account> | undefined;
  return [a?.user, a?.email, a?.token, a?.refresh].every((text) => typeof text === 'string' && text) ? (a as Account) : null;
}

const newDrawer = (): Drawer => ({ id: crypto.randomUUID(), known: false, others: nothing(), sent: nothing() });

type Drawers = Record<string, Drawer>;
const getDrawers = async (): Promise<Drawers> => ((await chrome.storage.local.get(DRAWERS))[DRAWERS] as Drawers | undefined) ?? {};
const withDrawer = async (user: string, drawer: Drawer): Promise<Record<string, Drawers>> => ({ [DRAWERS]: { ...(await getDrawers()), [user]: drawer } });

const none = (trouble: AccountTrouble): AccountReply => ({ trouble });
const fine: AccountReply = { trouble: null };

/** Runs something that reads and writes what the session also writes (the background's queue). */
type Queue = <T>(work: () => Promise<T>) => Promise<T>;

let tail: Promise<unknown> = Promise.resolve();
/** One thing at a time with the account. The internet can be slow, so this is not the session's queue. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work, work);
  tail = result.catch(() => undefined);
  return result;
}

// ---------- Signing in and out ----------

/** Asks for the e-mail with the code. The account is made when the code is right. */
export async function sendCode(email: string): Promise<AccountReply> {
  if (!accountsExist()) return none('offline');
  if (!(await browserLets('account'))) return none('refused');
  const answer = await askServer('/auth/v1/otp', { email, create_user: true });
  if (answer?.ok) return fine;
  if (answer?.status === 429) return none('wait');
  return none(answer?.status === 400 || answer?.status === 422 ? 'email' : 'offline');
}

/** What the sign-in gives, as it is kept here. */
function opened(answer: Answer): Pick<Account, 'token' | 'refresh' | 'until'> {
  const { access_token: token, refresh_token: refresh, expires_in: seconds } = answer.body;
  return { token, refresh, until: Date.now() + (seconds || 3600) * 1000 };
}

export const signIn = (email: string, code: string, queue: Queue): Promise<AccountReply> =>
  inTurn(async () => {
    if (!accountsExist()) return none('offline');
    if (!(await browserLets('account'))) return none('refused');
    const answer = await askServer('/auth/v1/verify', { type: 'email', email, token: code });
    if (!answer || answer.status >= 500) return none('offline');
    if (!answer.ok || !answer.body?.access_token) return none(answer.status === 429 ? 'wait' : 'code');
    const { id: user, email: written } = answer.body.user;
    await chrome.storage.local.set({ [ACCOUNT]: { user, email: written || email, ...opened(answer) } satisfies Account });
    await chrome.storage.local.remove(ACCOUNT_GONE);
    return syncNow(queue);
  });

/** This browser forgets the account. All that is on screen stays, and so does the copy in the account. */
export const signOut = (queue: Queue): Promise<AccountReply> =>
  inTurn(async () => {
    const account = await getAccount();
    if (!account) return fine;
    await syncNow(queue); // the last minutes, if there is internet
    // The diary was deleted here: signing out now would leave it in the account for good.
    if ((await getAccount())?.wipe) return none('offline');
    const token = (await freshToken()).token;
    if (token) await askServer('/auth/v1/logout?scope=local', {}, token);
    await chrome.storage.local.remove([ACCOUNT, ACCOUNT_GONE]);
    return fine;
  });

/** The account was closed: nothing of it is left here either, but the progress is still this browser's. */
async function forget(): Promise<void> {
  const user = (await getAccount())?.user;
  const left = Object.entries(await getDrawers()).filter(([id]) => id !== user);
  await chrome.storage.local.remove(left.length ? [ACCOUNT] : [ACCOUNT, DRAWERS]);
  if (left.length) await chrome.storage.local.set({ [DRAWERS]: Object.fromEntries(left) });
}

/** Everything is deleted from the server. Only then does this browser forget the account. */
export const deleteAccount = (): Promise<AccountReply> =>
  inTurn(async () => {
    const answer = await door('account_delete', {});
    if ('trouble' in answer) return answer;
    await forget();
    return fine;
  });

/** All that the server has about this person. */
export const exportAccount = (): Promise<AccountReply> =>
  inTurn(async () => {
    const answer = await door('account_export', {});
    return 'trouble' in answer ? answer : { trouble: null, data: answer.body };
  });

// ---------- Talking as somebody ----------

/** The token, or another one if its hour is over. */
async function freshToken(renew = false): Promise<{ token: string; trouble?: undefined } | { token?: undefined; trouble: AccountTrouble }> {
  const account = await getAccount();
  if (!account) return { trouble: 'out' };
  if (!renew && account.until - Date.now() > 60_000) return { token: account.token };
  const answer = await askServer('/auth/v1/token?grant_type=refresh_token', { refresh_token: account.refresh });
  if (answer?.ok) {
    const next = opened(answer);
    // Read again: the diary may have been deleted while the answer came.
    await chrome.storage.local.set({ [ACCOUNT]: { ...((await getAccount()) ?? account), ...next } });
    return { token: next.token };
  }
  if (!answer || answer.status >= 500 || answer.status === 429) return { trouble: 'offline' };
  // The account was deleted, or this session was closed. The drawer stays, in case they sign in again.
  await chrome.storage.local.remove(ACCOUNT);
  await chrome.storage.local.set({ [ACCOUNT_GONE]: true });
  return { trouble: 'out' };
}

type Door = 'account_sync' | 'account_export' | 'account_delete';

async function door(name: Door, asks: object): Promise<{ body: any } | AccountReply> {
  if (!accountsExist()) return none('offline');
  if (!(await browserLets('account'))) return none('refused');
  for (const renew of [false, true]) {
    const { token, trouble } = await freshToken(renew);
    if (trouble) return none(trouble);
    const answer = await askServer(`/rest/v1/rpc/${name}`, asks, token);
    // A clock that is wrong here makes a token look good when it is not: ask for another, once.
    if (answer?.status === 401 && !renew) continue;
    return answer?.ok ? { body: answer.body } : none('offline');
  }
  return none('offline');
}

// ---------- The progress ----------

const KEYS = ['totals', 'growth', 'feats'];

async function readHere(now: number): Promise<Progress> {
  const saved = await chrome.storage.local.get(KEYS);
  return recent({ days: cleanTotals(saved.totals), pets: cleanGrowth(saved.growth), feats: cleanFeats(saved.feats) }, now);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Save this browser's own, and bring what the others have. Without an account it does nothing. */
export const syncAccount = (queue: Queue): Promise<AccountReply> => inTurn(() => syncNow(queue));

async function syncNow(queue: Queue): Promise<AccountReply> {
  if (!accountsExist() || !(await getAccount())) return fine;
  for (let tries = 0; tries < 3; tries++) {
    const asked = await queue(async () => {
      const account = await getAccount();
      if (!account) return null;
      const drawer = (await getDrawers())[account.user] ?? newDrawer();
      const own = takeAway(await readHere(Date.now()), drawer.others);
      // Before asking, so that a lost answer doesn't leave a drawer there that nobody remembers.
      if (!drawer.known) await chrome.storage.local.set(await withDrawer(account.user, drawer));
      return { user: account.user, drawer, own, wipe: account.wipe === true };
    });
    if (!asked) return none('out');
    const { user, drawer, own, wipe } = asked;
    const answer = await door('account_sync', { p_device: drawer.id, p_known: drawer.known, p_wipe: wipe, ...packed(own) });
    if ('trouble' in answer) return answer;

    if (answer.body.error === 'gone') {
      await forget();
      await chrome.storage.local.set({ [ACCOUNT_GONE]: true });
      return none('out');
    }
    const again = await queue(async () => {
      const account = await getAccount();
      const now = (await getDrawers())[user];
      // The diary was deleted here while the answer came: what it says is old.
      if (!account || now?.id !== drawer.id) return !!account;
      const here = await readHere(Date.now());
      if (answer.body.error === 'lost') {
        // The diary was deleted in another browser: what this one had already sent goes from here too.
        const left = takeAway(takeAway(here, now.others), now.sent);
        await write(here, left, await withDrawer(user, newDrawer()));
        return true;
      }
      const others = recent(unpacked(answer.body), Date.now());
      const mine = takeAway(here, now.others);
      const { wipe: _done, ...rest } = account;
      await write(here, join(mine, others), {
        ...(await withDrawer(user, { ...now, known: true, others, sent: own })),
        [ACCOUNT]: { ...rest, saved: Date.now() } satisfies Account,
      });
      return false;
    });
    if (!again) return fine;
  }
  return none('offline');
}

/** All in one write, so what is shown and what came from the others can never disagree. */
async function write(before: Progress, after: Progress, values: Record<string, unknown>): Promise<void> {
  if (!same(before.days, after.days)) values.totals = after.days;
  if (!same(before.pets, after.pets)) values.growth = after.pets;
  if (after.feats && !same(before.feats, after.feats)) values.feats = after.feats;
  await chrome.storage.local.set(values);
}

/**
 * "Delete my diary" was pressed here, and the numbers are gone from this browser. Call it inside the queue.
 * Signed in, they go from the account too, as soon as there is internet.
 */
export async function forgetSynced(): Promise<void> {
  const drawers = await getDrawers();
  const account = await getAccount();
  const now: Drawers = {};
  for (const [user, drawer] of Object.entries(drawers)) {
    const left = { others: withoutNumbers(drawer.others), sent: withoutNumbers(drawer.sent) };
    // The drawer of the account that is open is deleted there with the rest: this is another one.
    now[user] = user === account?.user ? { ...newDrawer(), others: left.others } : { ...drawer, ...left };
  }
  if (Object.keys(now).length) await chrome.storage.local.set({ [DRAWERS]: now });
  if (account) await chrome.storage.local.set({ [ACCOUNT]: { ...account, wipe: true } satisfies Account });
}
