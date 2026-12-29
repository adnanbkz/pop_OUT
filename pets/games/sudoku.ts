// Sudokus made here, each with one solution only.
export type Grid = number[];

export interface Sudoku {
  /** 81 numbers from the top left corner; 0 is empty. */
  start: Grid;
  solution: Grid;
}

/** How many numbers are given at each level. */
export const GIVEN = { easy: 42, medium: 34, hard: 28 } as const;
export type Level = keyof typeof GIVEN;

/** The numbers that fit in a square, as bits. */
function fits(grid: Grid, at: number): number {
  const [row, column] = [Math.floor(at / 9), at % 9];
  let used = 0;
  for (let i = 0; i < 9; i++) {
    used |= 1 << grid[row * 9 + i];
    used |= 1 << grid[i * 9 + column];
    used |= 1 << grid[(row - (row % 3) + Math.floor(i / 3)) * 9 + column - (column % 3) + (i % 3)];
  }
  return ~used & 0x3fe;
}

const bits = (set: number) => {
  let n = 0;
  for (let s = set; s; s &= s - 1) n++;
  return n;
};

function shuffled<T>(list: T[], rand: () => number): T[] {
  const all = [...list];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

/** Fills `grid` and says how many ways there are, up to `most`. The last one found stays in `found`. */
function solve(grid: Grid, most: number, rand: (() => number) | null, found: { grid?: Grid }): number {
  let [at, few, set] = [-1, 10, 0];
  for (let i = 0; i < 81 && few > 1; i++) {
    if (grid[i]) continue;
    const can = fits(grid, i);
    const n = bits(can);
    if (n < few) [at, few, set] = [i, n, can];
  }
  if (at < 0) {
    found.grid = [...grid];
    return 1;
  }
  let ways = 0;
  const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => set & (1 << n));
  for (const n of rand ? shuffled(numbers, rand) : numbers) {
    grid[at] = n;
    ways += solve(grid, most - ways, rand, found);
    if (ways >= most) break;
  }
  grid[at] = 0;
  return ways;
}

export const solutions = (grid: Grid, most = 2): number => solve([...grid], most, null, {});

export function newSudoku(level: Level, rand: () => number = Math.random): Sudoku {
  const found: { grid?: Grid } = {};
  solve(Array(81).fill(0), 1, rand, found);
  const solution = found.grid as Grid;
  const start = [...solution];
  let left = 81;
  for (const at of shuffled([...start.keys()], rand)) {
    if (left <= GIVEN[level]) break;
    const had = start[at];
    start[at] = 0;
    if (solutions(start) === 1) left--;
    else start[at] = had;
  }
  return { start, solution };
}

/** The squares whose number is already in their row, column or box. */
export function clashes(grid: Grid): Set<number> {
  const wrong = new Set<number>();
  for (let a = 0; a < 81; a++) {
    for (let b = a + 1; b < 81; b++) {
      if (!grid[a] || grid[a] !== grid[b]) continue;
      const [ra, ca, rb, cb] = [Math.floor(a / 9), a % 9, Math.floor(b / 9), b % 9];
      const box = Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3);
      if (ra === rb || ca === cb || box) wrong.add(a).add(b);
    }
  }
  return wrong;
}

export const isSolved = (grid: Grid): boolean => grid.every((n) => n > 0) && clashes(grid).size === 0;
