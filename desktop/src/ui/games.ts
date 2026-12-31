// The quiet games: sudoku, checkers, chess and "What nobody says". The rules are in pets/games; here is
// how they look. A game lives while the page is open. There is no clock in any of them, and no coins.
import * as checkers from '../../../pets/games/checkers.ts';
import * as chess from '../../../pets/games/chess.ts';
import { columnOf, rowOf } from '../../../pets/games/board.ts';
import { answersOf, find, newRound, POINTS, QUESTIONS, type Answer, type Theme } from '../../../pets/games/rare.ts';
import { clashes, isSolved, newSudoku, type Level, type Sudoku } from '../../../pets/games/sudoku.ts';
import { button, chips, h, icon, typedNumber } from './dom.ts';
import { drawing } from './drawing.ts';
import { MAN, PIECES, THUMBS } from './pieces.ts';
import type { PlayHost } from './play.ts';

type GameId = 'sudoku' | 'checkers' | 'chess' | 'rare';
const GAMES: GameId[] = ['sudoku', 'checkers', 'chess', 'rare'];
const LEVELS: Level[] = ['easy', 'medium', 'hard'];

let open: GameId | null = null;
let level: Level = 'easy';

export function drawGames(host: PlayHost): HTMLElement {
  const { tr } = host;
  // A game that was open is still there when the session ends.
  if (host.busy()) {
    stopGames();
    return h('p.play-wait', { role: 'status' }, icon('clock'), tr('playWait'));
  }
  if (!open) return menu(host);
  const views = { sudoku: sudokuView, checkers: checkersView, chess: chessView, rare: rareView };
  const back = () => {
    stopGames();
    open = null;
    host.draw();
  };
  return h(
    'section.game',
    { 'aria-label': tr(`game_${open}`) },
    h(
      'div.row.wrap',
      {},
      button('tiny', [icon('back'), tr('playAll')], back, { 'data-k': 'games' }),
      h('h2.grow', {}, tr(`game_${open}`)),
    ),
    views[open](host),
  );
}

function menu(host: PlayHost): HTMLElement {
  const { tr } = host;
  return h(
    'div.col',
    {},
    h('p.muted', {}, tr('playRest')),
    h(
      'ul.games',
      {},
      GAMES.map((id) =>
        h(
          'li',
          {},
          h(
            'button.face.thing',
            { 'data-k': `game:${id}`, onclick: () => ((open = id), host.draw()) },
            drawing(THUMBS[id]),
            h('b', {}, tr(`game_${id}`)),
            h('span.small.muted', {}, tr(`gameHint_${id}`)),
          ),
        ),
      ),
    ),
  );
}

/** The level and "New game". Choosing a level starts one. */
function choices(host: PlayHost, start: () => void): HTMLElement {
  const { tr } = host;
  const again = () => {
    start();
    host.draw();
  };
  return h(
    'div.row.wrap',
    {},
    chips(tr('playLevel'), LEVELS.map((value) => ({ value, label: tr(`level_${value}`) })), level, (next) => ((level = next), again())),
    button('tiny', tr('playNew'), again, { 'data-k': 'new-game' }),
  );
}

/** The arrows go from square to square, moving the single tab stop with the focus. */
function arrows(side: number, key: (at: number) => string, moved?: (to: number) => void) {
  return (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -side, ArrowDown: side }[e.key];
    const from = e.target as HTMLElement;
    const at = Number(from.dataset.at);
    if (!step || Number.isNaN(at)) return;
    e.preventDefault();
    const to = at + step;
    if (to < 0 || to >= side * side || (Math.abs(step) === 1 && Math.floor(to / side) !== Math.floor(at / side))) return;
    const next = document.querySelector<HTMLElement>(`[data-k="${key(to)}"]`);
    if (!next) return;
    from.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
    moved?.(to);
  };
}

// ---------- Sudoku ----------

let sudoku: (Sudoku & { grid: number[]; at: number | null }) | null = null;

function startSudoku(): void {
  const made = newSudoku(level);
  sudoku = { ...made, grid: [...made.start], at: null };
}

function sudokuView(host: PlayHost): HTMLElement {
  const { tr } = host;
  if (!sudoku) startSudoku();
  const game = sudoku as NonNullable<typeof sudoku>;
  const wrong = clashes(game.grid);
  const solved = isSolved(game.grid);
  const write = (n: number) => {
    if (game.at === null || game.start[game.at] || solved) return;
    game.grid[game.at] = game.grid[game.at] === n ? 0 : n;
    if (isSolved(game.grid)) host.once('celebrate');
    host.draw();
  };
  const focusCell = (at: number) => {
    if (game.at === at) return;
    game.at = at;
    host.draw();
  };
  const move = arrows(9, (at) => `cell:${at}`, focusCell);
  const typed = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Backspace' || e.key === 'Delete') return write(0);
    const n = e.key.length === 1 && e.key.trim() ? typedNumber(e.key) : NaN;
    if (n === 0) write(0);
    else if (n >= 1 && n <= 9) write(n);
    else move(e);
  };
  const same = game.at === null ? 0 : game.grid[game.at];
  const tabAt = game.at ?? 0;
  return h(
    'div.col',
    {},
    choices(host, startSudoku),
    h(
      'div.sudoku',
      { dir: 'ltr', role: 'group', 'aria-label': tr('game_sudoku'), onkeydown: typed },
      game.grid.map((n, at) => {
        const base = `${Math.floor(at / 9) + 1}, ${(at % 9) + 1}: ${n || tr('playEmpty')}`;
        return h(
          'button.cell',
          {
            className: ['cell', game.start[at] && 'given', wrong.has(at) && 'wrong', at === game.at && 'here', n > 0 && n === same && 'same'].filter(Boolean).join(' '),
            'data-k': `cell:${at}`,
            'data-at': at,
            tabIndex: at === tabAt ? 0 : -1,
            'aria-label': game.start[at] ? `${base}, ${tr('playGiven')}` : base,
            'aria-invalid': wrong.has(at) ? 'true' : null,
            onclick: () => ((game.at = at), host.draw()),
            onfocus: () => focusCell(at),
          },
          n ? String(n) : '',
        );
      }),
    ),
    solved
      ? h('p', { role: 'status' }, h('b', {}, tr('playSolved')))
      : h(
          'div.numbers',
          { dir: 'ltr' },
          [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
            button('tiny', String(n), () => write(n), { 'data-k': `n:${n}`, disabled: game.grid.filter((g) => g === n).length >= 9 }),
          ),
          button('tiny icon', icon('close'), () => write(0), { 'data-k': 'n:0', 'aria-label': tr('playErase'), title: tr('playErase') }),
        ),
    !solved && h('p.small.muted', {}, tr('playPick')),
  );
}

// ---------- The two board games: the person has the light pieces and starts ----------

interface Shown {
  label: string;
  art: HTMLElement | null;
}

type Step = { from: number; to: number; path?: number[] };

/** What a board needs from a game: both are played the same way, choosing a piece and then where it goes. */
interface Table<Game, Move extends Step> {
  game: Game;
  chosen: number | null;
  /** Landing squares already chosen in a checkers multi-jump. */
  hops: number[];
  /** Promotion choices waiting for the player in chess. */
  promote: Move[] | null;
  /** Square that holds the single tab stop in the board. */
  focus: number | null;
  /** The last move, to see what the pet did. */
  last: number[];
  /** The pet's last move, to announce it in the status line. */
  petMove: [number, number] | null;
  thinking: boolean;
  timer?: ReturnType<typeof setTimeout>;
  /** Counts the games: cheers once per finished game. */
  round: number;
  said?: number;
  moves: (game: Game) => Move[];
  play: (game: Game, move: Move) => Game;
  answer: (game: Game, level: number) => Move | null;
  endOf: (game: Game) => string | null;
}

const LETTERS = 'abcdefgh';
const sqName = (at: number): string => `${LETTERS[columnOf(at)]}${8 - rowOf(at)}`;
const pathOf = (move: Step): number[] => move.path ?? [move.to];

function cancelReply(table: { timer?: ReturnType<typeof setTimeout>; thinking: boolean } | null): void {
  if (!table) return;
  if (table.timer !== undefined) {
    clearTimeout(table.timer);
    table.timer = undefined;
  }
  table.thinking = false;
}

/** Stops any pending pet move when leaving the games or starting a session. */
export function stopGames(): void {
  cancelReply(chessTable);
  cancelReply(checkersTable);
}

function applyMove<Game, Move extends Step>(table: Table<Game, Move>, move: Move, byPet: boolean): void {
  table.game = table.play(table.game, move);
  table.last = [move.from, move.to];
  table.petMove = byPet ? [move.from, move.to] : null;
  table.chosen = null;
  table.hops = [];
  table.promote = null;
}

function scheduleReply<Game, Move extends Step>(host: PlayHost, table: Table<Game, Move>, current: () => boolean): void {
  if (table.thinking || host.busy() || host.shown?.() === false || table.endOf(table.game) !== null) return;
  table.thinking = true;
  // A moment, so that the person sees their own move first.
  table.timer = setTimeout(() => {
    table.timer = undefined;
    table.thinking = false;
    if (!current() || host.busy() || host.shown?.() === false || table.endOf(table.game) !== null) return;
    const move = table.answer(table.game, LEVELS.indexOf(level) + 1);
    if (move) applyMove(table, move, true);
    host.draw();
  }, 450);
}

function board<Game extends { turn: string }, Move extends Step>(
  host: PlayHost,
  title: string,
  table: Table<Game, Move>,
  over: boolean,
  current: () => boolean,
  look: (at: number) => Shown,
): HTMLElement {
  const { tr } = host;
  const moves = over || table.thinking || table.game.turn !== 'w' ? [] : table.moves(table.game);
  const from = new Set(moves.map((m) => m.from));
  const matching = table.chosen === null
    ? []
    : moves.filter((m) => m.from === table.chosen && table.hops.every((sq, i) => pathOf(m)[i] === sq));
  const to = new Set(matching.map((m) => pathOf(m)[table.hops.length]));
  const here = table.hops.length ? table.hops[table.hops.length - 1] : table.chosen;
  const tabAt = table.focus ?? moves[0]?.from ?? 0;
  const press = (at: number) => {
    table.focus = at;
    if (table.promote) {
      table.promote = null;
      table.chosen = from.has(at) ? at : null;
      table.hops = [];
      host.draw();
      return;
    }
    if (to.has(at)) {
      const step = table.hops.length;
      const nextHops = [...table.hops, at];
      const left = matching.filter((m) => pathOf(m)[step] === at);
      if (left.length === 1 && pathOf(left[0]).length === nextHops.length) {
        applyMove(table, left[0], false);
        scheduleReply(host, table, current);
      } else if (left.length > 1 && pathOf(left[0]).length === nextHops.length) {
        table.promote = left;
        host.draw();
        document.querySelector<HTMLElement>('[data-k="promote:q"]')?.focus();
        return;
      } else if (left.length > 0) {
        table.hops = nextHops;
      }
    } else {
      table.hops = [];
      table.chosen = from.has(at) && at !== table.chosen ? at : null;
    }
    host.draw();
  };
  return h(
    'div.board',
    {
      dir: 'ltr',
      role: 'group',
      'aria-label': title,
      onkeydown: arrows(8, (at) => `sq:${at}`, (at) => (table.focus = at)),
    },
    Array.from({ length: 64 }, (_, at) => {
      const { label, art } = look(at);
      const notes = [label];
      if (to.has(at)) notes.push(tr('playCanMove'));
      if (table.last.includes(at)) notes.push(tr('playLastMove'));
      return h(
        'button',
        {
          className: ['sq', (rowOf(at) + columnOf(at)) % 2 && 'dark', at === here && 'here', to.has(at) && 'to', table.last.includes(at) && 'last', from.has(at) && 'can'].filter(Boolean).join(' '),
          'data-k': `sq:${at}`,
          'data-at': at,
          tabIndex: at === tabAt ? 0 : -1,
          'aria-label': `${sqName(at)}: ${notes.join(', ')}`,
          'aria-pressed': at === table.chosen ? true : null,
          onclick: () => press(at),
          onfocus: () => (table.focus = at),
        },
        art,
      );
    }),
  );
}

/** What the pet does at the end: it has had a good time whoever wins. */
function cheerOnce(host: PlayHost, table: { said?: number; round: number }, over: boolean): void {
  if (!over || table.said === table.round) return;
  table.said = table.round;
  host.once('celebrate');
}

const PROMOTE: chess.Kind[] = ['q', 'r', 'b', 'n'];

let chessTable: Table<chess.Chess, chess.Move> | null = null;

export function startChess(game: chess.Chess = chess.newChess()): void {
  cancelReply(chessTable);
  chessTable = {
    game,
    chosen: null,
    hops: [],
    promote: null,
    focus: null,
    last: [],
    petMove: null,
    thinking: false,
    round: (chessTable?.round ?? 0) + 1,
    moves: chess.moves,
    play: chess.play,
    answer: chess.answer,
    endOf: chess.endOf,
  };
}

function chessView(host: PlayHost): HTMLElement {
  const { tr } = host;
  if (!chessTable) startChess();
  const table = chessTable as NonNullable<typeof chessTable>;
  const { game } = table;
  const { name } = host.pet();
  const end = chess.endOf(game);
  const isCurrent = () => table === chessTable;
  if (end === null && game.turn === 'b') scheduleReply(host, table, isCurrent);
  cheerOnce(host, table, end !== null);
  const moved = table.petMove && !table.thinking && !table.promote
    ? `${tr('playMoved', { name, from: sqName(table.petMove[0]), to: sqName(table.petMove[1]) })} `
    : '';
  const said = end === 'draw' ? tr('playDraw')
    : end === 'mate' ? tr(game.turn === 'b' ? 'playWon' : 'playLost', { name })
    : table.promote ? tr('playPromote')
    : table.thinking ? tr('playThinking', { name })
    : tr(chess.inCheck(game, 'w') ? 'playCheck' : 'playYourTurn');
  const look = (at: number): Shown => {
    const piece = game.board[at];
    if (!piece) return { label: tr('playEmpty'), art: null };
    const kind = piece[1] as chess.Kind;
    return {
      label: tr(piece[0] === 'w' ? 'playYours' : 'playTheirs', { piece: tr(`piece_${kind}`) }),
      art: drawing(PIECES[kind], piece[0] === 'w' ? {} : DARK),
    };
  };
  const picker = table.promote && h(
    'div.row.wrap',
    {
      role: 'group',
      'aria-label': tr('playPromote'),
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        table.promote = null;
        host.draw();
        document.querySelector<HTMLElement>(`[data-k="sq:${table.focus ?? 0}"]`)?.focus();
      },
    },
    PROMOTE.map((kind) => {
      const move = table.promote?.find((m) => m.into === kind);
      return move && button('tiny', tr(`piece_${kind}`), () => {
        table.focus = move.to;
        applyMove(table, move, false);
        scheduleReply(host, table, isCurrent);
        host.draw();
        document.querySelector<HTMLElement>(`[data-k="sq:${move.to}"]`)?.focus();
      }, { 'data-k': `promote:${kind}` });
    }),
  );
  return h('div.col', {}, choices(host, () => startChess()), h('p', { role: 'status' }, `${moved}${said}`), picker, board(host, tr('game_chess'), table, end !== null, isCurrent, look));
}

/** The pieces are drawn light; the pet's change these inks. */
const DARK = { w: 'V', s: 'k' };

let checkersTable: Table<checkers.Checkers, checkers.Move> | null = null;

export function startCheckers(game: checkers.Checkers = checkers.newCheckers()): void {
  cancelReply(checkersTable);
  checkersTable = {
    game,
    chosen: null,
    hops: [],
    promote: null,
    focus: null,
    last: [],
    petMove: null,
    thinking: false,
    round: (checkersTable?.round ?? 0) + 1,
    moves: checkers.moves,
    play: checkers.play,
    answer: checkers.answer,
    endOf: checkers.endOf,
  };
}

function checkersView(host: PlayHost): HTMLElement {
  const { tr } = host;
  if (!checkersTable) startCheckers();
  const table = checkersTable as NonNullable<typeof checkersTable>;
  const { game } = table;
  const { name } = host.pet();
  const end = checkers.endOf(game);
  const isCurrent = () => table === checkersTable;
  if (end === null && game.turn === 'b') scheduleReply(host, table, isCurrent);
  cheerOnce(host, table, end !== null);
  const moved = table.petMove && !table.thinking
    ? `${tr('playMoved', { name, from: sqName(table.petMove[0]), to: sqName(table.petMove[1]) })} `
    : '';
  const said = end === 'draw' ? tr('playDraw')
    : end === 'lost' ? tr(game.turn === 'b' ? 'playWon' : 'playLost', { name })
    : table.thinking ? tr('playThinking', { name })
    : tr(checkers.moves(game)[0].takes.length ? 'playMustTake' : 'playYourTurn');
  const look = (at: number): Shown => {
    const man = game.board[at];
    if (!man) return { label: tr('playEmpty'), art: null };
    const mine = checkers.sideOf(man) === 'w';
    const king = checkers.isKing(man);
    return {
      label: tr(mine ? 'playYours' : 'playTheirs', { piece: tr(king ? 'piece_crown' : 'piece_man') }),
      art: drawing(king ? MAN.king : MAN.man, mine ? {} : DARK),
    };
  };
  return h('div.col', {}, choices(host, () => startCheckers()), h('p', { role: 'status' }, `${moved}${said}`), board(host, tr('game_checkers'), table, end !== null, isCurrent, look));
}

// ---------- What nobody says ----------

interface Rare {
  themes: Theme[];
  at: number;
  text: string;
  unknown: string;
  /** The answers given, or null for a question that was skipped. */
  given: Array<Answer | null>;
}
let rare: Rare | null = null;

const startRare = (): void => void (rare = { themes: newRound(), at: 0, text: '', unknown: '', given: [] });

/** Two answers that hardly anybody says, to take something home. */
function examples(theme: Theme, lang: ReturnType<PlayHost['lang']>, but: Answer | null): string {
  const all = answersOf(theme, lang).filter((a) => a.rank === 'unique' && a.name !== but?.name);
  const from = (theme.length * 7 + (rare?.at ?? 0)) % (all.length - 1);
  return new Intl.ListFormat(lang).format([all[from].name, all[from + 1].name]);
}

function rareView(host: PlayHost): HTMLElement {
  const { tr } = host;
  if (!rare) startRare();
  const game = rare as Rare;
  const total = game.given.reduce((sum, a) => sum + (a ? POINTS[a.rank] : 0), 0);
  const again = () => {
    startRare();
    host.draw();
    document.querySelector<HTMLElement>('[data-k="rare"]')?.focus();
  };
  if (game.at >= QUESTIONS) {
    return h(
      'div.col',
      {},
      h('h3', { role: 'status' }, tr('rareTotal', { n: total, max: QUESTIONS * POINTS.unique })),
      h('ul.log', {}, game.given.map((a, i) => h('li', {}, icon(a ? 'check' : 'next'), h('span.grow', {}, h('b', {}, a?.name ?? tr('rareSkipped')), h('span.small.muted', {}, ` ${tr(`rareAsk_${game.themes[i]}`)}`)), a && h('span', {}, tr('rarePoints', { n: POINTS[a.rank] }))))),
      h('div.row', {}, button('main', tr('playNew'), again, { 'data-k': 'new-game' })),
    );
  }
  const theme = game.themes[game.at];
  const answered = game.given.length > game.at;
  const head = [h('p.small.muted', {}, tr('rareCount', { n: game.at + 1, max: QUESTIONS })), h('h3.ask', {}, tr(`rareAsk_${theme}`))];
  if (answered) {
    const a = game.given[game.at];
    const next = () => {
      Object.assign(game, { at: game.at + 1, text: '', unknown: '' });
      if (game.at === QUESTIONS && game.given.some(Boolean)) host.once('celebrate');
      host.draw();
      document.querySelector<HTMLElement>(game.at < QUESTIONS ? '[data-k="rare"]' : '[data-k="new-game"]')?.focus();
    };
    return h(
      'div.col',
      {},
      head,
      h(
        `div.rank.${a?.rank ?? 'none'}`,
        { role: 'status' },
        h('b', { dir: 'auto' }, a?.name ?? tr('rareSkipped')),
        a && h('span', {}, `${tr(`rareRank_${a.rank}`)} · ${tr('rarePoints', { n: POINTS[a.rank] })}`),
      ),
      h('p.muted', {}, tr('rareAlso', { names: examples(theme, host.lang(), a) })),
      h('div.row', {}, button('main', tr('rareNext'), next, { 'data-k': 'rare-next' })),
    );
  }
  const done = (a: Answer | null) => {
    game.given.push(a);
    if (a) host.once(a.rank === 'unique' ? 'celebrate' : 'cheer');
    host.draw();
    document.querySelector<HTMLElement>('[data-k="rare-next"]')?.focus();
  };
  const input = h('input', {
    value: game.text,
    maxLength: 60,
    autocomplete: 'off',
    spellcheck: false,
    placeholder: tr('rareYours'),
    'aria-label': tr('rareYours'),
    'data-k': 'rare',
    oninput: () => (game.text = input.value),
  });
  const say = (e: Event) => {
    e.preventDefault();
    const text = game.text.trim();
    if (!text) return;
    const found = find(answersOf(theme, host.lang()), text);
    if (found) return done(found);
    game.unknown = text;
    host.once('curious');
    host.draw();
  };
  return h(
    'div.col',
    {},
    head,
    h(
      'form.row.wrap',
      { onsubmit: say },
      h('label.field.grow', {}, input),
      h('button.btn.main', { type: 'submit', 'data-k': 'rare-say' }, tr('rareSay')),
      button('plain', tr('rareSkip'), () => done(null), { 'data-k': 'rare-skip' }),
    ),
    h('p', { role: 'status' }, game.unknown && tr('rareUnknown', { text: game.unknown })),
    h('p.small.muted', {}, tr('gameHint_rare')),
  );
}
