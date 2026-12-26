// The optional account: sign in with a code that arrives by e-mail, see that all is saved, and sign out, take
// everything away or delete it. What goes out, and when, is in shared/account.ts, which the background runs.
import { askFirst, button, h, icon, line, show } from '../../../desktop/src/ui/dom.ts';
import { ACCOUNT_GONE, getAccount, type Account, type AccountReply, type AccountTrouble } from '../shared/account';
import type { Key } from '../shared/i18n';
import { askBrowser } from '../shared/server';
import { getNote, setNote } from '../shared/storage';
import { askAccount, lang, tr } from '../ui/app';
import { policy } from './settings';

const TROUBLES: Record<AccountTrouble, Key> = {
  email: 'accountErrEmail',
  code: 'accountErrCode',
  wait: 'accountErrWait',
  out: 'accountGone',
  refused: 'boardErrRefused',
  offline: 'accountErrOffline',
};

let account: Account | null = null;
let gone = false;
let trouble: AccountTrouble | null = null;
/** Waiting for the server: the buttons wait too. */
let busy = false;
/** Asked for since the person came to this section. */
let asked = false;
/** The account was just deleted: said once. */
let deleted = false;
/** What was typed, kept while the page is drawn again. `sent`: the address the code went to. */
const typed = { email: '', code: '', agreed: false, sent: '' };

export const signedIn = () => account !== null;
export const accountEmail = () => account?.email;

/** What this browser knows, read again whenever something saved changes. */
export async function readAccount(): Promise<void> {
  account = await getAccount();
  gone = (await getNote<boolean>(ACCOUNT_GONE)) === true;
}

/** Another section was opened. An address with its code on the way stays. */
export function leaveAccount(): void {
  asked = false;
  deleted = false;
  trouble = null;
}

/** One question to the server at a time. `draw` draws the page before and after. */
async function ask(draw: () => void, work: () => Promise<AccountReply>): Promise<AccountReply> {
  if (busy) return { trouble: null };
  busy = true;
  trouble = null;
  deleted = false;
  draw();
  const reply = await work().catch((): AccountReply => ({ trouble: 'offline' }));
  busy = false;
  await readAccount();
  // Being out has its own words, above the form.
  trouble = reply.trouble === 'out' ? null : reply.trouble;
  draw();
  return reply;
}

const problem = () => h('p.board-trouble', { role: 'alert' }, trouble && [icon('warn'), h('span', {}, tr(TROUBLES[trouble]))]);
const note = (key: Key) => h('p.board-trouble', { role: 'status' }, icon('info'), h('span', {}, tr(key)));

// ---------- Signing in ----------

function askEmail(draw: () => void): HTMLElement {
  const email = h('input', {
    type: 'email',
    value: typed.email,
    required: true,
    maxLength: 254,
    autocomplete: 'email',
    dir: 'ltr',
    'data-k': 'account-email',
    oninput: () => (typed.email = email.value),
  });
  const agree = h('input', {
    type: 'checkbox',
    required: true,
    checked: typed.agreed,
    'data-k': 'account-agree',
    onchange: () => (typed.agreed = agree.checked),
  });
  return h(
    'form.board-join',
    {
      // Comes with everything filled in: the browser says what is missing, in its own words.
      onsubmit: (e: Event) => {
        e.preventDefault();
        const allowed = askBrowser('account'); // before anything else: see server.ts
        const to = typed.email.trim();
        void ask(draw, async () => {
          if (!(await allowed)) return { trouble: 'refused' };
          const reply = await askAccount({ type: 'account-code', email: to });
          if (!reply.trouble) Object.assign(typed, { sent: to, code: '' });
          return reply;
        }).then(() => document.querySelector<HTMLElement>('[data-k="account-code"]')?.focus());
      },
    },
    h('div.board-field', {}, h('label', {}, h('b', {}, tr('accountEmail')), h('span.field', {}, email)), h('span.small.muted', {}, tr('accountEmailHint'))),
    h(
      'div.box.well.board-what',
      {},
      h('h2', {}, tr('accountKeeps')),
      h('p', {}, tr('accountKeepsWhat')),
      h('p', {}, tr('accountKeepsNever')),
      h('p', {}, h('a', { href: policy(lang()), target: '_blank', rel: 'noopener noreferrer' }, tr('privacyRead'))),
      h('label.board-agree', {}, h('span.switch', {}, agree, h('i')), h('span.grow', {}, tr('accountAgree'))),
    ),
    h('div.row.wrap', {}, button('main', tr('accountSend'), () => undefined, { type: 'submit', disabled: busy, 'data-k': 'account-send' })),
  );
}

function askCode(draw: () => void): HTMLElement {
  const code = h('input', {
    type: 'text',
    inputMode: 'numeric',
    value: typed.code,
    required: true,
    maxLength: 12,
    autocomplete: 'one-time-code',
    dir: 'ltr',
    'data-k': 'account-code',
    oninput: () => (typed.code = code.value),
  });
  const another = () => {
    Object.assign(typed, { sent: '', code: '' });
    trouble = null;
    draw();
  };
  return h(
    'form.board-join',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        void ask(draw, async () => {
          const reply = await askAccount({ type: 'account-enter', email: typed.sent, code: typed.code.replace(/\D/g, '') });
          // In, even if saving has to wait for the internet.
          if (await getAccount()) Object.assign(typed, { email: '', code: '', agreed: false, sent: '' });
          asked = true;
          return reply;
        });
      },
    },
    h('p', { role: 'status' }, tr('accountSent', { email: typed.sent })),
    h('div.board-field', {}, h('label', {}, h('b', {}, tr('accountCode')), h('span.field', {}, code)), h('span.small.muted', {}, tr('accountCodeHint'))),
    h(
      'div.row.wrap',
      {},
      button('main', tr('accountEnter'), () => undefined, { type: 'submit', disabled: busy, 'data-k': 'account-enter' }),
      button('', tr('accountOther'), another, { disabled: busy, 'data-k': 'account-other' }),
    ),
  );
}

// ---------- Signed in ----------

/** A file with all that the server has. It is made here, out of its answer. */
function keepFile(data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: 'pop_OUT.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function mine(me: Account, draw: () => void): HTMLElement[] {
  const save = () => void ask(draw, () => askAccount({ type: 'account-sync' }));
  const take = () => void ask(draw, () => askAccount({ type: 'account-export' })).then(({ data }) => data && keepFile(data));
  const leave = () => void ask(draw, () => askAccount({ type: 'account-leave' }));
  const end = () =>
    askFirst({ title: tr('accountDeleteTitle'), text: tr('accountDeleteText'), yes: tr('accountDelete'), no: tr('keepIt') }, () =>
      void ask(draw, () => askAccount({ type: 'account-delete' })).then((reply) => {
        deleted = !reply.trouble;
        draw();
      }),
    );
  const when = me.saved && new Intl.DateTimeFormat(lang(), { dateStyle: 'medium', timeStyle: 'short' }).format(me.saved);
  return [
    line(me.email, when ? tr('accountSaved', { when }) : tr('accountNotYet'), button('tiny', tr('accountSave'), save, { disabled: busy, 'data-k': 'account-save' }), icon('heart', true)),
    h('p.small.muted.board-when', {}, tr('accountWhen')),
    h('div.box.well.board-what', {}, h('h2', {}, tr('accountKeeps')), h('p', {}, tr('accountKeepsWhat')), h('p', {}, tr('accountKeepsNever'))),
    line(tr('accountTake'), tr('accountTakeHint'), button('tiny', tr('accountTakeGo'), take, { disabled: busy, 'data-k': 'account-take' })),
    line(tr('accountLeave'), tr('accountLeaveHint'), button('tiny', tr('accountLeaveGo'), leave, { disabled: busy, 'data-k': 'account-leave' })),
    line(tr('accountDelete'), tr('accountDeleteHint'), button('tiny', [icon('trash'), tr('accountDeleteGo')], end, { disabled: busy, 'data-k': 'account-delete' })),
  ];
}

export function drawAccount(draw: () => void): void {
  if (account && !asked && !busy) {
    asked = true;
    void ask(draw, () => askAccount({ type: 'account-sync' }));
  }
  if (gone && account) void setNote(ACCOUNT_GONE, undefined);
  show(
    'page',
    h('h1', {}, tr('accountTitle')),
    !account && h('p', {}, tr('accountIntro')),
    deleted && note('accountDeleted'),
    gone && !account && !deleted && note('accountGone'),
    problem(),
    account ? mine(account, draw) : typed.sent ? askCode(draw) : askEmail(draw),
  );
}
