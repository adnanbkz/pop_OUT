// Chess, with all its rules but two that need somebody to claim them (three times the same position and
// fifty moves are a draw here by themselves).
import { columnOf, inside, other, rowOf, square, think, type Rules, type Side } from './board.ts';

export type Kind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Piece = `${Side}${Kind}`;

export interface Chess {
  board: Array<Piece | null>;
  turn: Side;
  /** Who can still castle: K and Q for white, k and q for black. */
  castle: string;
  /** The square that a pawn has just jumped over. */
  passed: number | null;
  /** Moves since the last capture or pawn move. */
  quiet: number;
  /** Every position since then, to know when one comes back. */
  before: string[];
}

export interface Move {
  from: number;
  to: number;
  /** A pawn that arrives becomes this. */
  into?: Kind;
}

const FIRST = 'rnbqkbnr';

export function newChess(): Chess {
  const board: Chess['board'] = Array(64).fill(null);
  for (let c = 0; c < 8; c++) {
    board[c] = `b${FIRST[c] as Kind}`;
    board[8 + c] = 'bp';
    board[48 + c] = 'wp';
    board[56 + c] = `w${FIRST[c] as Kind}`;
  }
  return { board, turn: 'w', castle: 'KQkq', passed: null, quiet: 0, before: [] };
}

/** From the notation chess players use (FEN), for the tests. */
export function chessFrom(fen: string): Chess {
  const [rows, turn, castle, passed] = fen.split(' ');
  const board = [...rows.replaceAll('/', '')].flatMap((c): Chess['board'] =>
    /\d/.test(c) ? Array(Number(c)).fill(null) : [`${c === c.toLowerCase() ? 'b' : 'w'}${c.toLowerCase() as Kind}`],
  );
  const at = passed && passed !== '-' ? square(8 - Number(passed[1]), passed.charCodeAt(0) - 97) : null;
  return { board, turn: turn as Side, castle: castle === '-' ? '' : castle, passed: at, quiet: 0, before: [] };
}

const STRAIGHT = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const SLANTED = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...STRAIGHT, ...SLANTED];
const JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const WAYS: Record<Exclude<Kind, 'p'>, number[][]> = { n: JUMPS, b: SLANTED, r: STRAIGHT, q: ALL, k: ALL };
const ahead = (side: Side) => (side === 'w' ? -1 : 1);

/** Whether `side` could take what is there. */
function attacked(board: Chess['board'], at: number, side: Side): boolean {
  const [row, column] = [rowOf(at), columnOf(at)];
  const is = (r: number, c: number, kinds: string) => {
    const piece = inside(r, c) ? board[square(r, c)] : null;
    return piece !== null && piece[0] === side && kinds.includes(piece[1]);
  };
  if (is(row - ahead(side), column - 1, 'p') || is(row - ahead(side), column + 1, 'p')) return true;
  if (JUMPS.some(([r, c]) => is(row + r, column + c, 'n')) || ALL.some(([r, c]) => is(row + r, column + c, 'k'))) return true;
  return ALL.some(([r, c], way) => {
    for (let k = 1; inside(row + r * k, column + c * k); k++) {
      if (board[square(row + r * k, column + c * k)]) return is(row + r * k, column + c * k, way < 4 ? 'rq' : 'bq');
    }
    return false;
  });
}

export function inCheck({ board }: Chess, side: Side): boolean {
  return attacked(board, board.indexOf(`${side}k`), other(side));
}

/** Where every piece could go, without looking at whether the king is left in danger. */
function reach(game: Chess): Move[] {
  const { board, turn, castle, passed } = game;
  const moves: Move[] = [];
  board.forEach((piece, from) => {
    if (!piece || piece[0] !== turn) return;
    const kind = piece[1] as Kind;
    const [row, column] = [rowOf(from), columnOf(from)];
    if (kind === 'p') {
      const next = row + ahead(turn);
      const add = (to: number) => {
        if (next === 0 || next === 7) for (const into of ['q', 'n', 'r', 'b'] as const) moves.push({ from, to, into });
        else moves.push({ from, to });
      };
      if (!board[square(next, column)]) {
        add(square(next, column));
        const two = square(row + 2 * ahead(turn), column);
        if (row === (turn === 'w' ? 6 : 1) && !board[two]) moves.push({ from, to: two });
      }
      for (const c of [column - 1, column + 1]) {
        if (!inside(next, c)) continue;
        const to = square(next, c);
        if (board[to] ? board[to][0] !== turn : to === passed) add(to);
      }
      return;
    }
    for (const [r, c] of WAYS[kind]) {
      for (let k = 1; inside(row + r * k, column + c * k); k++) {
        const to = square(row + r * k, column + c * k);
        if (board[to]?.[0] !== turn) moves.push({ from, to });
        if (board[to] || kind === 'n' || kind === 'k') break;
      }
    }
    if (kind !== 'k') return;
    const free = (...at: number[]) => at.every((to) => !board[to]);
    const safe = (...at: number[]) => at.every((to) => !attacked(board, to, other(turn)));
    if (castle.includes(turn === 'w' ? 'K' : 'k') && free(from + 1, from + 2) && safe(from, from + 1, from + 2)) moves.push({ from, to: from + 2 });
    if (castle.includes(turn === 'w' ? 'Q' : 'q') && free(from - 1, from - 2, from - 3) && safe(from, from - 1, from - 2)) moves.push({ from, to: from - 2 });
  });
  return moves;
}

/** Losing a rook or moving the king or a rook ends that castling. */
const CASTLES: Record<number, string> = { 0: 'q', 4: 'kq', 7: 'k', 56: 'Q', 60: 'KQ', 63: 'K' };

function put(game: Chess, { from, to, into }: Move): Chess {
  const board = [...game.board];
  const piece = board[from] as Piece;
  const pawn = piece[1] === 'p';
  const takes = board[to] !== null || (pawn && to === game.passed);
  if (pawn && to === game.passed) board[to - 8 * ahead(game.turn)] = null;
  board[to] = into ? `${game.turn}${into}` : piece;
  board[from] = null;
  if (piece[1] === 'k' && Math.abs(to - from) === 2) {
    const [corner, beside] = to > from ? [from + 3, from + 1] : [from - 4, from - 1];
    board[beside] = board[corner];
    board[corner] = null;
  }
  const lost = (CASTLES[from] ?? '') + (CASTLES[to] ?? '');
  return {
    board,
    turn: other(game.turn),
    castle: lost ? [...game.castle].filter((c) => !lost.includes(c)).join('') : game.castle,
    passed: pawn && Math.abs(to - from) === 16 ? (from + to) / 2 : null,
    quiet: pawn || takes ? 0 : game.quiet + 1,
    before: game.before,
  };
}

export const moves = (game: Chess): Move[] => reach(game).filter((move) => !inCheck(put(game, move), game.turn));

/** Whether the side to move can legally take en passant right now. */
function canPass(game: Chess): boolean {
  const { board, turn, passed } = game;
  if (passed === null || board[passed] !== null) return false;
  const row = rowOf(passed) - ahead(turn);
  const column = columnOf(passed);
  return [column - 1, column + 1].some((c) => {
    if (!inside(row, c)) return false;
    const from = square(row, c);
    return board[from] === `${turn}p` && !inCheck(put(game, { from, to: passed }), turn);
  });
}

const nameOf = (game: Chess) =>
  game.board.map((p) => p ?? '-').join('') + game.turn + game.castle + (canPass(game) ? game.passed : '');

export function play(game: Chess, move: Move): Chess {
  const next = put(game, move);
  return { ...next, before: next.quiet ? [...game.before, nameOf(game)] : [] };
}

export type End = 'mate' | 'draw' | null;

/** Whether it is over, for the side that has to move: mate is that it has lost. */
export function endOf(game: Chess): End {
  if (!moves(game).length) return inCheck(game, game.turn) ? 'mate' : 'draw';
  const left = game.board.filter((p) => p && p[1] !== 'k').map((p) => (p as Piece)[1]);
  // A king with a bishop or a knight can't win.
  if (!left.length || (left.length === 1 && 'nb'.includes(left[0]))) return 'draw';
  const now = nameOf(game);
  return game.quiet >= 100 || game.before.filter((b) => b === now).length >= 2 ? 'draw' : null;
}

const WORTH: Record<Kind, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

/** What the pieces are worth, a little more in the middle and, for pawns, further on. */
function score({ board, turn }: Chess): number {
  let sum = 0;
  for (let at = 0; at < 64; at++) {
    const piece = board[at];
    if (!piece) continue;
    const kind = piece[1] as Kind;
    const [row, column] = [rowOf(at), columnOf(at)];
    const middle = 7 - Math.abs(row - 3.5) - Math.abs(column - 3.5);
    const place = kind === 'p' ? (piece[0] === 'w' ? 6 - row : row - 1) * 6 + middle * 3 : kind === 'k' || kind === 'r' || kind === 'q' ? 0 : middle * 6;
    // The king is safer in a corner while there are queens.
    const king = kind === 'k' ? -middle * 5 : 0;
    sum += (piece[0] === turn ? 1 : -1) * (WORTH[kind] + place + king);
  }
  return sum;
}

const loud = (game: Chess, { to, into }: Move) => game.board[to] !== null || into === 'q';
const loudMoves = (game: Chess): Move[] => reach(game).filter((move) => loud(game, move) && !inCheck(put(game, move), game.turn));

export const RULES: Rules<Chess, Move> = {
  moves,
  loudMoves,
  urgent: (game) => inCheck(game, game.turn),
  play: put,
  score,
  loud,
  stuck: (game) => (inCheck(game, game.turn) ? -100_000 : 0),
};

/** `level` 1 to 3: how many moves ahead the pet looks. */
export const answer = (game: Chess, level: number, rand?: () => number): Move | null => think(RULES, game, level, rand);
