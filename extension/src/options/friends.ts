// The leaderboard with friends: how to join, who is first, and how to leave. What goes out, and when,
// is in shared/board.ts.
import { askFirst, button, h, icon, iconButton, show } from '../../../desktop/src/ui/dom.ts';
import { A_CODE, askBrowser, enter, GONE, leaveBoard, membership, NAME_LETTERS, showCode, syncBoard, takeOut, type Board, type Membership, type Player, type Trouble } from '../shared/board';
import type { Key } from '../shared/i18n';
import { getNote, setNote } from '../shared/storage';
import { lang, minutes, tr } from '../ui/app';
import { faceOf } from './pets';
import { policy } from './settings';

const TROUBLES: Record<Trouble, Key> = {
  name: 'boardErrName',
  code: 'boardErrCode',
  full: 'boardErrFull',
  busy: 'boardErrBusy',
  gone: 'boardGone',
  refused: 'boardErrRefused',
  offline: 'boardErrOffline',
};

let mine: Membership | null = null;
let gone = false;
let board: Board | null = null;
let trouble: Trouble | null = null;
/** Waiting for the server: the buttons wait too. */
let busy = false;
/** Asked for since the person came to this section. */
let asked = false;
/** What was typed, kept while the page is drawn again. */
const typed = { name: '', code: '', agreed: false };
/** The same for a new nickname, until it is saved. */
let renaming: string | null = null;

export const inGroup = () => mine !== null;

/** What this browser knows, read again whenever something saved changes. */
export async function readFriends(): Promise<void> {
  const now = await membership();
  if (now?.secret !== mine?.secret) board = null;
  mine = now;
  gone = (await getNote<boolean>(GONE)) === true;
}

/** Another section was opened: the next time, the news are asked for again. */
export function leaveFriends(): void {
  asked = false;
  trouble = null;
  renaming = null;
}

/** One question to the server at a time. `draw` draws the page before and after. */
async function ask(draw: () => void, work: () => Promise<Trouble | null>): Promise<void> {
  if (busy) return;
  busy = true;
  trouble = null;
  draw();
  const wrong = await work().catch((): Trouble => 'offline');
  busy = false;
  await readFriends();
  // Being out has its own words, above the form.
  trouble = wrong === 'gone' ? null : wrong;
  draw();
}

/** A click that sends something: if the permission was taken back, the browser asks for it again. */
function askAllowed(draw: () => void, work: () => Promise<Trouble | null>): void {
  const allowed = askBrowser(); // before anything else: see board.ts
  void ask(draw, async () => ((await allowed) ? work() : 'refused'));
}

async function refresh(rename?: string): Promise<Trouble | null> {
  const reply = await syncBoard(rename);
  if (!reply) return null;
  if (reply.error !== undefined) return reply.error;
  board = reply;
  return null;
}

const problem = () => h('p.board-trouble', { role: 'alert' }, trouble && [icon('warn'), h('span', {}, tr(TROUBLES[trouble]))]);

// ---------- Not in a group yet ----------

/** `beside`: a button that goes with it. */
function nameField(value: string, changed: (name: string) => void, beside: HTMLElement | null = null): HTMLElement {
  const input = h('input', {
    type: 'text',
    value,
    required: true,
    maxLength: NAME_LETTERS,
    autocomplete: 'off',
    dir: 'auto',
    'data-k': 'board-name',
    oninput: () => changed(input.value),
  });
  return h(
    'div.board-field',
    {},
    h('label', {}, h('b', {}, tr('boardName')), h('span.field', {}, input)),
    beside,
    h('span.small.muted', {}, tr('boardNameHint')),
  );
}

function joining(draw: () => void): HTMLElement[] {
  const go = (code: string | null) => {
    askAllowed(draw, async () => {
      const wrong = await enter(typed.name.trim(), code);
      if (wrong) return wrong;
      Object.assign(typed, { name: '', code: '', agreed: false });
      asked = true;
      return refresh();
    });
  };
  const agree = h('input', {
    type: 'checkbox',
    required: true,
    checked: typed.agreed,
    'data-k': 'board-agree',
    onchange: () => (typed.agreed = agree.checked),
  });
  const code: HTMLInputElement = h('input', {
    type: 'text',
    value: typed.code,
    maxLength: 20,
    autocomplete: 'off',
    spellcheck: false,
    dir: 'ltr',
    placeholder: A_CODE,
    'data-k': 'board-code',
    oninput: () => (typed.code = code.value),
  });
  const start = () => {
    code.required = false; // the code is only to join
    if (form.reportValidity()) go(null);
  };
  const form: HTMLFormElement = h(
    'form.board-join',
    {
      // Comes with everything filled in: the browser says what is missing, in its own words.
      onsubmit: (e: Event) => {
        e.preventDefault();
        go(typed.code);
      },
    },
    nameField(typed.name, (name) => (typed.name = name)),
    h(
      'div.box.well.board-what',
      {},
      h('h2', {}, tr('boardSends')),
      h('p', {}, tr('boardSendsWhat')),
      h('p', {}, tr('boardSendsNever')),
      h('p', {}, h('a', { href: policy(lang()), target: '_blank', rel: 'noopener noreferrer' }, tr('privacyRead'))),
      h('label.board-agree', {}, h('span.switch', {}, agree, h('i')), h('span.grow', {}, tr('boardAgree'))),
    ),
    h(
      'div.board-ways',
      {},
      h('section', {}, h('h2', {}, tr('boardStartTitle')), h('p.small.muted', {}, tr('boardStartHint')), button('main', tr('boardStart'), start, { disabled: busy, 'data-k': 'board-start' })),
      h(
        'section',
        {},
        h('h2', {}, tr('boardJoinTitle')),
        h('label.field', {}, h('span.sr', {}, tr('boardCode')), code),
        button('', tr('boardJoin'), () => (code.required = true), { type: 'submit', disabled: busy, 'data-k': 'board-join' }),
      ),
    ),
  );
  return [h('p', {}, tr('boardIntro')), form];
}

// ---------- In a group ----------

/** Same minutes, same place. Nobody has one before their first minute. */
export const placesOf = (players: Player[]): Array<number | null> => players.map((p) => (p.minutes ? 1 + players.filter((other) => other.minutes > p.minutes).length : null));

function row(p: Player, place: number | null, chief: boolean, draw: () => void): HTMLElement {
  const out = () =>
    askFirst({ title: tr('boardOutTitle', { name: p.name }), text: tr('boardOutText'), yes: tr('boardOut'), no: tr('keepIt') }, () =>
      void ask(draw, async () => (await takeOut(p.id)) ?? refresh()),
    );
  return h(
    p.you ? 'li.me' : 'li',
    {},
    h('span.board-place', {}, place === null ? '–' : String(place)),
    faceOf(p.pet),
    h('span.grow', {}, h('b.cut', { dir: 'auto', title: p.name }, p.name), p.you && h('span.small.muted', {}, tr('boardYou'))),
    h('span.board-time', {}, minutes(p.minutes)),
    chief && !p.you && iconButton('trash', tr('boardOutOf', { name: p.name }), out, 'tiny plain', { disabled: busy, 'data-k': `out:${p.id}` }),
  );
}

/** Who had the most last week. With a tie, all of them. */
function lastWeek(players: Player[]): HTMLElement | false {
  const most = Math.max(...players.map((p) => p.before));
  if (most <= 0) return false;
  const names = new Intl.ListFormat(lang()).format(players.filter((p) => p.before === most).map((p) => p.name));
  return h('p.board-last', {}, icon('star'), h('span', {}, tr('boardLast', { names, time: minutes(most) })));
}

function group(me: Membership, draw: () => void): Array<HTMLElement | false> {
  const code = showCode(board?.code ?? me.code);
  const said = h('span.small.muted', { role: 'status' });
  const copy = () => void navigator.clipboard.writeText(code).then(() => (said.textContent = tr('boardCopied')), () => (said.textContent = tr('copyRefused')));
  const leave = () => askFirst({ title: tr('boardLeaveTitle'), text: tr('boardLeaveText'), yes: tr('boardLeave'), no: tr('keepIt') }, () => void ask(draw, leaveBoard));
  const rename = h(
    'form.board-name',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        askAllowed(draw, async () => {
          const wrong = await refresh((renaming ?? me.name).trim());
          if (!wrong) renaming = null;
          return wrong;
        });
      },
    },
    nameField(renaming ?? me.name, (now) => (renaming = now), button('tiny', tr('save'), () => undefined, { type: 'submit', disabled: busy, 'data-k': 'board-rename' })),
  );
  const places = board && placesOf(board.players);
  return [
    board !== null && h('ol.board', { 'aria-label': tr('boardThisWeek') }, board.players.map((p, at) => row(p, places![at], board!.chief, draw))),
    board !== null && lastWeek(board.players),
    !board && busy && h('p.muted', { role: 'status' }, tr('boardLoading')),
    h('p.small.muted.board-when', {}, tr('boardWhen')),
    h(
      'div.line',
      {},
      icon('heart', true),
      h('span.grow', {}, h('b', {}, tr('boardInvite')), h('span.small.muted', {}, tr('boardInviteHint'))),
      h('div.col', {}, h('div.row.wrap', {}, h('kbd.board-code', { dir: 'ltr' }, code), button('tiny', tr('boardCopy'), copy, { 'data-k': 'board-copy' })), said),
    ),
    rename,
    h(
      'div.line',
      {},
      icon('lock', true),
      h('span.grow', {}, h('b', {}, tr('boardSendsWhat')), h('span.small.muted', {}, tr('boardLeaveHint'))),
      button('tiny', tr('boardLeave'), leave, { disabled: busy, 'data-k': 'board-leave' }),
    ),
  ];
}

export function drawFriends(draw: () => void): void {
  if (mine && !asked && !busy) {
    asked = true;
    void ask(draw, refresh);
  }
  const news = () => askAllowed(draw, refresh);
  if (gone && mine) void setNote(GONE, undefined);
  show(
    'page',
    h(
      'div.row',
      {},
      h('h1.grow', {}, tr(mine ? 'boardThisWeek' : 'boardTitle')),
      mine && button('tiny', tr('boardUpdate'), news, { disabled: busy, 'data-k': 'board-update' }),
    ),
    gone && !mine && h('p.board-trouble', {}, icon('info'), h('span', {}, tr('boardGone'))),
    problem(),
    mine ? group(mine, draw) : joining(draw),
  );
}
