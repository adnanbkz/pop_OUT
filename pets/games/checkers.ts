// Checkers (damas), with the rules most apps have: men move and take forwards, kings one step any way,
// and taking is compulsory, as many as can be in the same move.
import { columnOf, inside, other, rowOf, square, think, type Rules, type Side } from './board.ts';

/** A capital letter is a king. */
export type Man = 'w' | 'b' | 'W' | 'B';

export interface Checkers {
  board: Array<Man | null>;
  turn: Side;
  /** Moves since something was taken or a man moved. */
  quiet: number;
}

export interface Move {
  from: number;
  to: number;
  /** Every square it stops at, the last one included, and what it takes. */
  path: number[];
  takes: number[];
}

export function newCheckers(): Checkers {
  const board = Array.from({ length: 64 }, (_, at): Man | null => {
    if ((rowOf(at) + columnOf(at)) % 2 === 0) return null;
    return rowOf(at) < 3 ? 'b' : rowOf(at) > 4 ? 'w' : null;
  });
  return { board, turn: 'w', quiet: 0 };
}

export const sideOf = (man: Man): Side => man.toLowerCase() as Side;
export const isKing = (man: Man): boolean => man === 'W' || man === 'B';

const waysOf = (man: Man) => {
  const rows = isKing(man) ? [1, -1] : [man === 'w' ? -1 : 1];
  return rows.flatMap((r) => [[r, 1], [r, -1]]);
};

function jumps(board: Checkers['board'], man: Man, from: number, at: number, path: number[], takes: number[]): Move[] {
  const found = waysOf(man).flatMap(([r, c]): Move[] => {
    const [row, column] = [rowOf(at) + 2 * r, columnOf(at) + 2 * c];
    if (!inside(row, column)) return [];
    const [over, to] = [square(rowOf(at) + r, columnOf(at) + c), square(row, column)];
    const taken = board[over];
    if (!taken || sideOf(taken) === sideOf(man) || takes.includes(over) || (board[to] && to !== from)) return [];
    return jumps(board, man, from, to, [...path, to], [...takes, over]);
  });
  return found.length || !path.length ? found : [{ from, to: at, path, takes }];
}

const captures = ({ board, turn }: Checkers): Move[] =>
  board.flatMap((man, at) => (man && sideOf(man) === turn ? jumps(board, man, at, at, [], []) : []));

export function moves(game: Checkers): Move[] {
  const taking = captures(game);
  if (taking.length) return taking;
  const { board, turn } = game;
  return board.flatMap((man, from) =>
    man && sideOf(man) === turn
      ? waysOf(man).flatMap(([r, c]): Move[] => {
          const [row, column] = [rowOf(from) + r, columnOf(from) + c];
          const to = square(row, column);
          return inside(row, column) && !board[to] ? [{ from, to, path: [to], takes: [] }] : [];
        })
      : [],
  );
}

export function play({ board, turn, quiet }: Checkers, { from, to, takes }: Move): Checkers {
  const next = [...board];
  const man = next[from] as Man;
  next[from] = null;
  for (const at of takes) next[at] = null;
  const arrives = rowOf(to) === (turn === 'w' ? 0 : 7);
  next[to] = arrives ? (man.toUpperCase() as Man) : man;
  return { board: next, turn: other(turn), quiet: takes.length || !isKing(man) ? 0 : quiet + 1 };
}

/** Who cannot move has lost. With only kings going around, it is a draw. */
export const endOf = (game: Checkers): 'lost' | 'draw' | null => (moves(game).length ? (game.quiet >= 40 ? 'draw' : null) : 'lost');

function score({ board, turn }: Checkers): number {
  return board.reduce((sum, man, at) => {
    if (!man) return sum;
    const on = sideOf(man) === 'w' ? 7 - rowOf(at) : rowOf(at);
    const middle = 3.5 - Math.abs(columnOf(at) - 3.5);
    return sum + (sideOf(man) === turn ? 1 : -1) * (isKing(man) ? 260 + middle * 4 : 100 + on * 5 + middle * 2);
  }, 0);
}

export const RULES: Rules<Checkers, Move> = { moves, loudMoves: captures, play, score, loud: (_, move) => move.takes.length > 0, stuck: () => -100_000 };

export const answer = (game: Checkers, level: number, rand?: () => number): Move | null => think(RULES, game, level * 2 - 1, rand);
