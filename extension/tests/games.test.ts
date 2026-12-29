// The rules of the games (pets/games, the same files in the extension and the desktop app).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as checkers from '../../pets/games/checkers.ts';
import * as chess from '../../pets/games/chess.ts';
import { answersOf, find, newRound, QUESTIONS, THEMES, type Theme } from '../../pets/games/rare.ts';
import { clashes, GIVEN, isSolved, newSudoku, solutions } from '../../pets/games/sudoku.ts';

/** How many ways a game can go in so many moves. Known numbers: with one rule wrong they don't come out. */
function count<G, M>(rules: { moves: (g: G) => M[]; play: (g: G, m: M) => G }, game: G, deep: number): number {
  return deep === 0 ? 1 : rules.moves(game).reduce((n, move) => n + count(rules, rules.play(game, move), deep - 1), 0);
}

test('chess: castling, en passant, promotion and pins, against the known counts', () => {
  assert.equal(count(chess, chess.newChess(), 3), 8902);
  assert.equal(count(chess, chess.chessFrom('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), 2), 2039);
  assert.equal(count(chess, chess.chessFrom('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), 3), 2812);
  assert.equal(count(chess, chess.chessFrom('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -'), 3), 9467);
});

test('chess: it sees mate in one, and a king with no moves is a draw', () => {
  const ladder = chess.chessFrom('6k1/5ppp/8/8/8/8/8/K6R b - -');
  assert.equal(chess.endOf(ladder), null);
  const back = chess.chessFrom('r5k1/8/8/8/8/8/5PPP/6K1 b - -');
  for (const level of [2, 3]) assert.equal(chess.endOf(chess.play(back, chess.answer(back, level)!)), 'mate', `level ${level}`);
  assert.equal(chess.endOf(chess.chessFrom('7k/5Q2/6K1/8/8/8/8/8 b - -')), 'draw');
  assert.equal(chess.endOf(chess.chessFrom('7k/8/6K1/8/8/8/8/8 b - -')), 'draw', 'only the kings');
});

test('checkers: the known counts, and who can take has to', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((deep) => count(checkers, checkers.newCheckers(), deep)), [7, 49, 302, 1469, 7361]);
});

test('the pet always answers with a move of the rules', () => {
  for (const rules of [chess, checkers] as Array<any>) {
    let game = rules.newChess?.() ?? rules.newCheckers();
    for (let i = 0; i < 30 && !rules.endOf(game); i++) {
      const move = rules.answer(game, 1);
      assert.ok(rules.moves(game).some((m: object) => JSON.stringify(m) === JSON.stringify(move)));
      game = rules.play(game, move);
    }
  }
});

test('sudoku: every one has one solution, and says what is repeated', () => {
  for (const level of ['easy', 'medium', 'hard'] as const) {
    const game = newSudoku(level);
    assert.equal(solutions(game.start), 1, level);
    assert.ok(game.start.filter(Boolean).length >= GIVEN[level], level);
    assert.equal(isSolved(game.start), false);
    assert.equal(isSolved(game.solution), true);
  }
  const grid = Array.from({ length: 81 }, () => 0);
  grid[0] = grid[8] = 5;
  assert.deepEqual([...clashes(grid)].sort(), [0, 8]);
});

const LANGS = ['en', 'es', 'fr', 'zh', 'ar'] as const;

test('what nobody says: every answer is found by its name, in the five languages', () => {
  for (const theme of THEMES) {
    for (const lang of LANGS) {
      const answers = answersOf(theme, lang);
      assert.ok(answers.length >= 12, `${theme} ${lang}`);
      for (const answer of answers) {
        assert.ok(answer.accepts.every(Boolean), `${lang}: ${answer.name}`);
        assert.equal(find(answers, answer.name)?.name, answer.name, `${theme} ${lang}`);
      }
    }
  }
});

test('people can write as they like: capitals, accents, the article, one or many, a slip', () => {
  const said: Array<[Theme, (typeof LANGS)[number], string, string | undefined]> = [
    ['fruit', 'es', '  La Sandía ', 'sandía'],
    ['fruit', 'es', 'melocoton', 'melocotón'],
    ['fruit', 'es', 'plátanos', 'plátano'],
    ['fruit', 'en', 'strawberries', 'strawberry'],
    ['fruit', 'en', 'bananna', 'banana'],
    ['fruit', 'fr', "l'ananas", 'ananas'],
    ['america', 'en', 'USA', 'United States'],
    ['europe', 'en', 'UK', 'United Kingdom'],
    ['europe', 'es', 'inglaterra', 'Reino Unido'],
    ['africa', 'es', 'guinea', 'Guinea'],
    ['fruit', 'es', 'mesa', undefined],
    ['fruit', 'es', 'la', undefined],
    ['fruit', 'es', '¿?', undefined],
  ];
  for (const [theme, lang, text, name] of said) assert.equal(find(answersOf(theme, lang), text)?.name.toLowerCase(), name?.toLowerCase(), text);
});

test('a round has five different questions', () => {
  const round = newRound();
  assert.equal(new Set(round).size, QUESTIONS);
});
