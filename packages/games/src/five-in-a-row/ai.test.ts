import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, type BotLevel, type Seat } from '../engine';
import { HARD_BUDGET_MS, chooseMove } from './ai';
import { Board } from './board';
import { CELLS, cellAt, initialState, legalMoves, outcome, type State } from './engine';
import { at, play, position, seeded } from './fixtures';
import { searchMove } from './search';

/**
 * Hard with a clock that counts its looks at it, so results don't depend on the machine's speed. Its
 * 100 ms are about 1,000 looks on a Mac.
 */
function choose(state: State, level: BotLevel, rng: () => number, looks = 50) {
  if (level !== 'hard') return chooseMove(state, state.turn, level, rng);
  let time = 0;
  return searchMove(state, { maxDepth: CELLS, deadline: looks, now: () => time++, rng });
}

/** Every cell `level` may choose in a position, over many random sources. */
const choices = (state: State, level: BotLevel, tries = 20) => [
  ...new Set(Array.from({ length: tries }, (_, i) => choose(state, level, seeded(i)))),
];

function playGame(levels: readonly [BotLevel, BotLevel], starting: Seat, rng: () => number) {
  let state = initialState(starting);
  while (!outcome(state)) {
    const before = JSON.stringify(state);
    const cell = choose(state, levels[state.turn], rng, 400);
    expect(JSON.stringify(state)).toBe(before);
    // Fails on an illegal cell.
    state = play(state, cell);
  }
  return outcome(state);
}

/** How many of `games` seat 0's level wins and loses, taking turns to start. */
function match(levels: readonly [BotLevel, BotLevel], games: number) {
  const rng = seeded(20261230);
  const results = Array.from({ length: games }, (_, i) =>
    playGame(levels, i % 2 === 0 ? 0 : 1, rng),
  );
  const wonBy = (seat: Seat) =>
    results.filter((end) => end !== null && end !== 'draw' && end.winner === seat).length;
  return { won: wonBy(0), lost: wonBy(1) };
}

// Rows of five cells, each in the four directions and along an edge or from a corner.
const ROWS = [
  ['across, on the top edge', 0, 3, 0, 1],
  ['down, on the left edge', 3, 0, 1, 0],
  ['diagonal, to a corner', 6, 6, 1, 1],
  ['the other diagonal', 3, 7, 1, -1],
  ['across, in the middle', 5, 3, 0, 1],
] as const;
/** Far from every row above, and from each other. */
const FAR = [
  [10, 1],
  [8, 3],
  [10, 5],
  [7, 1],
] as const;

describe('five in a row bot', () => {
  it.each(BOT_LEVELS)('%s starts near the centre', (level) => {
    for (const seat of [0, 1] as const) {
      for (const cell of choices(initialState(seat), level)) {
        expect([48, 49, 50, 59, 60, 61, 70, 71, 72]).toContain(cell);
      }
    }
  });

  it.each(BOT_LEVELS)('%s plays the last cell, and refuses a finished game', (level) => {
    // Pairs shifted by two on each row: no more than two in a row anywhere.
    const all = Array.from({ length: CELLS }, (_, cell) => cell);
    const isBlack = (cell: number) => ((cell % 11) + 2 * Math.floor(cell / 11)) % 4 < 2;
    const black = all.filter(isBlack);
    const white = all.filter((cell) => !isBlack(cell));
    const stones = black.flatMap((cell, i) => (i < 60 ? [cell, white[i]!] : []));
    const state: State = { stones, turn: 0 };
    const cell = chooseMove(state, 0, level, seeded(1));
    expect(legalMoves(state)).toEqual([cell]);
    const full = play(state, cell);
    expect(outcome(full)).toBe('draw');
    expect(() => chooseMove(full, 1, level)).toThrow('No legal moves');
  });

  describe.each(ROWS)('a row %s', (_, row, column, dr, dc) => {
    const cells = [0, 1, 2, 3, 4].map((i) => [row + i * dr, column + i * dc] as const);

    it.each(['normal', 'hard'] as const)('%s completes its five', (level) => {
      const state = position(cells.slice(0, 4), FAR);
      for (const cell of choices(state, level)) {
        expect(outcome(play(state, cell))).toMatchObject({ winner: 0 });
      }
    });

    it.each(['normal', 'hard'] as const)('%s stops a five with one way to go', (level) => {
      // The other end is closed by a stone of its own, or by the edge.
      const before = cellAt(row - dr, column - dc);
      const closing = before === null ? FAR[0] : ([row - dr, column - dc] as const);
      const state = position([closing, ...FAR.slice(1)], cells.slice(0, 4));
      const [r, c] = cells[4]!;
      expect(choices(state, level)).toEqual([at(r, c)]);
    });
  });

  it.each([
    ['across', 0, 1],
    ['down', 1, 0],
    ['diagonal', 1, 1],
    ['the other diagonal', 1, -1],
  ] as const)('Normal and Hard stop an open three %s, and Easy may not', (_, dr, dc) => {
    const three = [-1, 0, 1].map((i) => [5 + i * dr, 5 + i * dc] as const);
    const state = position(
      [
        [0, 0],
        [10, 0],
      ],
      three,
    );
    /** Whether the other player can then make a four with two ways to win. */
    const lost = (cell: number) => {
      const after = play(state, cell);
      return legalMoves(after).some((four) => new Board(play(after, four)).wins(1).length > 1);
    };
    for (const level of ['normal', 'hard'] as const) {
      expect(choices(state, level).filter(lost), level).toEqual([]);
    }
    expect(choices(state, 'easy').some(lost)).toBe(true);
  });

  it('Easy completes and stops a five, but not always', () => {
    const four = [2, 3, 4, 5].map((column) => [5, column] as const);
    const looks = () => 0.99;
    const stops = position([[5, 1], ...FAR.slice(1)], four);
    expect(chooseMove(stops, 0, 'easy', looks)).toBe(at(5, 6));
    const wins = position(four, FAR);
    expect(outcome(play(wins, chooseMove(wins, 0, 'easy', looks)))).toMatchObject({ winner: 0 });
    expect(choices(stops, 'easy', 40).length).toBeGreaterThan(1);
  });

  it('Normal beats Easy, taking turns to start', () => {
    expect(match(['normal', 'easy'], 20).won).toBeGreaterThanOrEqual(18);
  });

  it('Hard beats Normal, taking turns to start', () => {
    const { won, lost } = match(['hard', 'normal'], 10);
    expect(won).toBeGreaterThanOrEqual(7);
    expect(lost).toBeLessThanOrEqual(1);
  }, 60_000);

  it('Hard keeps to its time on a crowded board', () => {
    const rng = seeded(3);
    let state = initialState(0);
    while (!outcome(state) && state.stones.length < 40) {
      state = play(state, chooseMove(state, state.turn, 'normal', rng));
    }
    expect(outcome(state)).toBeNull();
    const started = Date.now();
    const cell = chooseMove(state, state.turn, 'hard', rng);
    const elapsed = Date.now() - started;
    expect(legalMoves(state)).toContain(cell);
    // Loose, so slow CI runners don't fail; the measured figure is in the message.
    expect(elapsed, `${elapsed} ms`).toBeLessThan(HARD_BUDGET_MS + 1000);
  });
});
