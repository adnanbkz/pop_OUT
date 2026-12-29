// The quiet games: sudoku, checkers, chess and "What nobody says". The rules are in pets/games; here is
// how they look. A game lives while the page is open. There is no clock in any of them, and no coins.
import * as checkers from '../../../pets/games/checkers.ts';
import * as chess from '../../../pets/games/chess.ts';
import { columnOf, rowOf } from '../../../pets/games/board.ts';
import { answersOf, find, newRound, POINTS, QUESTIONS, type Answer, type Theme } from '../../../pets/games/rare.ts';
import { clashes, isSolved, newSudoku, type Level, type Sudoku } from '../../../pets/games/sudoku.ts';
import { button, chips, h, icon } from './dom.ts';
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
  if (host.busy()) return h('p.play-wait', { role: 'status' }, icon('clock'), tr('playWait'));
  if (!open) return menu(host);
  const views = { sudoku: sudokuView, checkers: checkersView, chess: chessView, rare: rareView };
  const back = () => {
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

/** The arrows go from square to square. `side` is how many there are in a row. */
function arrows(side: number, key: (at: number) => string) {
  return (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -side, ArrowDown: side }[e.key];
    const at = Number((e.target as HTMLElement).dataset.at);
    if (!step || Number.isNaN(at)) return;
    e.preventDefault();
    const to = at + step;
    if (to < 0 || to >= side * side || (Math.abs(step) === 1 && Math.floor(to / side) !== Math.floor(at / side))) return;
    document.querySelector<HTMLElement>(`[data-k="${key(to)}"]`)?.focus();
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
  const move = arrows(9, (at) => `cell:${at}`);
  const typed = (e: KeyboardEvent) => {
    const n = Number(e.key.normalize('NFKC').replace(/[\u0660-\u0669]/, (c) => String(c.charCodeAt(0) & 15)));
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') write(0);
    else if (n >= 1 && n <= 9) write(n);
    else move(e);
  };
  const same = game.at === null ? 0 : game.grid[game.at];
  return h(
    'div.col',
    {},
    choices(host, startSudoku),
    h(
      'div.sudoku',
      { dir: 'ltr', role: 'group', 'aria-label': tr('game_sudoku'), onkeydown: typed },
      game.grid.map((n, at) =>
        h(
          'button.cell',
          {
            className: ['cell', game.start[at] && 'given', wrong.has(at) && 'wrong', at === game.at && 'here', n > 0 && n === same && 'same'].filter(Boolean).join(' '),
            'data-k': `cell:${at}`,
            'data-at': at,
            'aria-label': `${Math.floor(at / 9) + 1}, ${(at % 9) + 1}: ${n || tr('playEmpty')}`,
            onclick: () => ((game.at = at), host.draw()),
            onfocus: () => (game.at = at),
          },
          n ? String(n) : '',
        ),
      ),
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

/** What a board needs from a game: both are played the same way, choosing a piece and then where it goes. */
interface Table<Game, Move> {
  game: Game;
  chosen: number | null;
  /** The last move, to see what the pet did. */
  last: number[];
  thinking: boolean;
  /** Counts the games: an answer that comes late, for a game that is over, is not for this one. */
  round: number;
  moves: (game: Game) => Move[];
  play: (game: Game, move: Move) => Game;
  answer: (game: Game, level: number) => Move | null;
}

type Step = { from: number; to: number };

const LETTERS = 'abcdefgh';

function board<Game extends { turn: string }, Move extends Step>(host: PlayHost, table: Table<Game, Move>, over: boolean, look: (at: number) => Shown, best: (moves: Move[]) => Move): HTMLElement {
  const moves = over || table.thinking ? [] : table.moves(table.game);
  const from = new Set(moves.map((m) => m.from));
  const to = new Set(moves.filter((m) => m.from === table.chosen).map((m) => m.to));
  const go = (move: Move) => {
    table.game = table.play(table.game, move);
    table.last = [move.from, move.to];
    table.chosen = null;
  };
  const reply = () => {
    const round = table.round;
    if (!table.moves(table.game).length) return;
    table.thinking = true;
    // A moment, so that the person sees their own move first.
    setTimeout(() => {
      if (round !== table.round) return;
      const move = table.answer(table.game, LEVELS.indexOf(level) + 1);
      table.thinking = false;
      if (move) go(move);
      host.draw();
    }, 450);
  };
  const press = (at: number) => {
    if (to.has(at)) {
      go(best(moves.filter((m) => m.from === table.chosen && m.to === at)));
      reply();
    } else table.chosen = from.has(at) && at !== table.chosen ? at : null;
    host.draw();
  };
  return h(
    'div.board',
    { dir: 'ltr', role: 'group', onkeydown: arrows(8, (at) => `sq:${at}`) },
    Array.from({ length: 64 }, (_, at) => {
      const { label, art } = look(at);
      return h(
        'button',
        {
          className: ['sq', (rowOf(at) + columnOf(at)) % 2 && 'dark', at === table.chosen && 'here', to.has(at) && 'to', table.last.includes(at) && 'last', from.has(at) && 'can'].filter(Boolean).join(' '),
          'data-k': `sq:${at}`,
          'data-at': at,
          'aria-label': `${LETTERS[columnOf(at)]}${8 - rowOf(at)}: ${label}`,
          'aria-pressed': at === table.chosen ? true : null,
          onclick: () => press(at),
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

let chessTable: (Table<chess.Chess, chess.Move> & { said?: number }) | null = null;

function startChess(): void {
  chessTable = { game: chess.newChess(), chosen: null, last: [], thinking: false, round: (chessTable?.round ?? 0) + 1, moves: chess.moves, play: chess.play, answer: chess.answer };
}

function chessView(host: PlayHost): HTMLElement {
  const { tr } = host;
  if (!chessTable) startChess();
  const table = chessTable as NonNullable<typeof chessTable>;
  const { game } = table;
  const { name } = host.pet();
  const end = chess.endOf(game);
  cheerOnce(host, table, end !== null);
  const said = end === 'draw' ? tr('playDraw')
    : end === 'mate' ? tr(game.turn === 'b' ? 'playWon' : 'playLost', { name })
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
  // A pawn that arrives becomes a queen: nearly always what people want, and one question less.
  const best = (moves: chess.Move[]) => moves.find((m) => m.into === 'q') ?? moves[0];
  return h('div.col', {}, choices(host, startChess), h('p', { role: 'status' }, said), board(host, table, end !== null, look, best));
}

/** The pieces are drawn light; the pet's change these inks. */
const DARK = { w: 'V', s: 'k' };

let checkersTable: (Table<checkers.Checkers, checkers.Move> & { said?: number }) | null = null;

function startCheckers(): void {
  checkersTable = { game: checkers.newCheckers(), chosen: null, last: [], thinking: false, round: (checkersTable?.round ?? 0) + 1, moves: checkers.moves, play: checkers.play, answer: checkers.answer };
}

function checkersView(host: PlayHost): HTMLElement {
  const { tr } = host;
  if (!checkersTable) startCheckers();
  const table = checkersTable as NonNullable<typeof checkersTable>;
  const { game } = table;
  const { name } = host.pet();
  const end = checkers.endOf(game);
  cheerOnce(host, table, end !== null);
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
  const best = (moves: checkers.Move[]) => moves.reduce((a, b) => (b.takes.length > a.takes.length ? b : a));
  return h('div.col', {}, choices(host, startCheckers), h('p', { role: 'status' }, said), board(host, table, end !== null, look, best));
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
