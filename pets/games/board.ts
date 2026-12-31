// What the two board games share: an 8 × 8 board in one list, from the top left corner.
export type Side = 'w' | 'b';
export const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');
export const square = (row: number, column: number): number => row * 8 + column;
export const rowOf = (at: number): number => at >> 3;
export const columnOf = (at: number): number => at & 7;
export const inside = (row: number, column: number): boolean => row >= 0 && row < 8 && column >= 0 && column < 8;

export interface Rules<Game, Move> {
  moves: (game: Game) => Move[];
  /** Captures and promotions only, used when looking past the main depth. */
  loudMoves?: (game: Game) => Move[];
  /** True when the side to move is in check and cannot stand pat. */
  urgent?: (game: Game) => boolean;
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

/** Maximum positions visited per move, so a hard move stays responsive on any computer. */
export const THINK_LIMIT = 8_000;

/**
 * The pet's move: it looks `depth` moves ahead (alpha-beta, taking the captures first). `rand` chooses
 * between moves that are about as good, so two games are not the same. It stops at `limit` positions:
 * the answer has to come in a moment, also on an old computer.
 */
export function think<Game, Move>(rules: Rules<Game, Move>, game: Game, depth: number, rand: () => number = Math.random, limit = THINK_LIMIT): Move | null {
  let seen = 0;
  const sorted = (from: Game) => {
    const moves = rules.moves(from);
    return moves.map((move) => ({ move, loud: rules.loud(from, move) })).sort((a, b) => Number(b.loud) - Number(a.loud));
  };
  const search = (from: Game, left: number, low: number, high: number): number => {
    if (seen >= limit) return rules.score(from);
    seen++;
    if (left <= -4 || seen >= limit) return rules.score(from);
    if (left <= 0 && !rules.urgent?.(from)) {
      const now = rules.score(from);
      if (now >= high) return now;
      low = Math.max(low, now);
      let best = low;
      const louds = rules.loudMoves ? rules.loudMoves(from) : rules.moves(from).filter((move) => rules.loud(from, move));
      for (const move of louds) {
        if (seen >= limit) break;
        best = Math.max(best, -search(rules.play(from, move), left - 1, -high, -low));
        low = Math.max(low, best);
        if (low >= high) break;
      }
      return best;
    }
    const moves = sorted(from);
    if (!moves.length) return rules.stuck(from) - left;
    let best = -Infinity;
    for (const { move } of moves) {
      if (seen >= limit) break;
      best = Math.max(best, -search(rules.play(from, move), left - 1, -high, -low));
      low = Math.max(low, best);
      if (low >= high) break;
    }
    return best;
  };
  let order = sorted(game).map(({ move }) => move);
  if (!order.length) return null;
  let chosen: Move = order[0];
  for (let deep = 1; deep <= depth; deep++) {
    let best = -Infinity;
    let top = -Infinity;
    let pick: Move | null = null;
    const scored: Array<{ move: Move; value: number }> = [];
    let stopped = false;
    for (const move of order) {
      if (seen >= limit) {
        stopped = true;
        break;
      }
      // With a little luck in it: only a move that is much worse than the best one can be left half measured.
      const value = -search(rules.play(game, move), deep - 1, -Infinity, LUCK - top);
      if (seen >= limit && deep > 1) {
        stopped = true;
        break;
      }
      scored.push({ move, value });
      const lucky = value + rand() * LUCK;
      top = Math.max(top, value);
      if (lucky > best) [pick, best] = [move, lucky];
    }
    if (!stopped && pick) {
      chosen = pick;
      order = scored.sort((a, b) => b.value - a.value).map((s) => s.move);
      if (top > 50_000) break;
    } else if (deep === 1 && pick) {
      chosen = pick;
    }
    if (stopped) break;
  }
  return chosen;
}
