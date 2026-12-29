// What the two board games share: an 8 × 8 board in one list, from the top left corner.
export type Side = 'w' | 'b';
export const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');
export const square = (row: number, column: number): number => row * 8 + column;
export const rowOf = (at: number): number => at >> 3;
export const columnOf = (at: number): number => at & 7;
export const inside = (row: number, column: number): boolean => row >= 0 && row < 8 && column >= 0 && column < 8;

export interface Rules<Game, Move> {
  moves: (game: Game) => Move[];
  play: (game: Game, move: Move) => Game;
  /** How good it is for the side that has to move. */
  score: (game: Game) => number;
  /** It is not a quiet moment: something is about to be taken, so look a little further. */
  loud: (game: Game, move: Move) => boolean;
  /** Nobody can move and it is not lost: a draw. */
  stuck: (game: Game) => number;
}

/** Moves this close in value are as good as each other: a tenth of a pawn. */
const LUCK = 12;

/**
 * The pet's move: it looks `depth` moves ahead (alpha-beta, taking the captures first). `rand` chooses
 * between moves that are about as good, so two games are not the same. It stops at `limit` positions:
 * the answer has to come in a moment, also on an old computer.
 */
export function think<Game, Move>(rules: Rules<Game, Move>, game: Game, depth: number, rand: () => number = Math.random, limit = 40_000): Move | null {
  let seen = 0;
  const sorted = (from: Game) => {
    const moves = rules.moves(from);
    return moves.map((move) => ({ move, loud: rules.loud(from, move) })).sort((a, b) => Number(b.loud) - Number(a.loud));
  };
  const search = (from: Game, left: number, low: number, high: number): number => {
    seen++;
    const moves = sorted(from);
    if (!moves.length) return rules.stuck(from) - left;
    if (left <= -4 || seen > limit) return rules.score(from);
    if (left <= 0) {
      const now = rules.score(from);
      if (now >= high) return now;
      low = Math.max(low, now);
    }
    let best = left <= 0 ? low : -Infinity;
    for (const { move, loud } of moves) {
      if (left <= 0 && !loud) break;
      best = Math.max(best, -search(rules.play(from, move), left - 1, -high, -low));
      low = Math.max(low, best);
      if (low >= high) break;
    }
    return best;
  };
  let chosen: Move | null = null;
  let best = -Infinity;
  let top = -Infinity;
  for (const { move } of sorted(game)) {
    // With a little luck in it: only a move that is much worse than the best one can be left half measured.
    const value = -search(rules.play(game, move), depth - 1, -Infinity, LUCK - top);
    const lucky = value + rand() * LUCK;
    top = Math.max(top, value);
    if (lucky > best) [chosen, best] = [move, lucky];
  }
  return chosen;
}
