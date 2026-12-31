import { describe, expect, it } from 'vitest';
import { pick, type Seat } from '../engine';
import { Board } from './board';
import { CELLS, initialState, legalMoves, outcome } from './engine';
import { at, play, position, seeded } from './fixtures';

const all = Array.from({ length: CELLS }, (_, cell) => cell);
/** Everything a board can tell. */
const seen = (board: Board) => ({
  stones: board.stones,
  free: all.filter((cell) => board.isFree(cell)),
  candidates: board.candidates(),
  seats: ([0, 1] as const).map((seat) => ({
    score: board.score(seat),
    wins: board.wins(seat),
    threats: board.threats(seat),
    worth: all.map((cell) => board.worth(cell, seat)),
  })),
});

describe('the bots’ board', () => {
  it('agrees with the engine through random games, and takes stones back exactly', () => {
    const rng = seeded(1);
    for (let game = 0; game < 6; game++) {
      let state = initialState((game % 2) as Seat);
      const board = new Board(state);
      const before: { cell: number; seat: Seat; view: ReturnType<typeof seen> }[] = [];
      while (!outcome(state)) {
        const { turn } = state;
        const free = legalMoves(state);
        expect(all.filter((cell) => board.isFree(cell))).toEqual(free);
        // The cells that win now, whoever's turn it is.
        for (const seat of [0, 1] as const) {
          const winning = free.filter((cell) => {
            if (seat === turn) return outcome(play(state, cell)) !== null;
            // As if the other player passed: its stone goes on a board of its own.
            const trial = new Board(state);
            return trial.put(cell, seat);
          });
          if (free.length > 1) expect([...board.wins(seat)].sort((a, b) => a - b)).toEqual(winning);
        }
        const cell = pick(free, rng);
        before.push({ cell, seat: turn, view: seen(board) });
        state = play(state, cell);
        const won = board.put(cell, turn);
        expect(won).toBe(outcome(state) !== null && outcome(state) !== 'draw');
        expect(seen(board)).toEqual(seen(new Board(state)));
      }
      for (const { cell, seat, view } of before.reverse()) {
        board.remove(cell, seat);
        expect(seen(board)).toEqual(view);
      }
    }
  }, 30_000);

  it('starts in the middle, and then stays near the stones', () => {
    expect(new Board(initialState(0)).candidates()).toEqual([48, 49, 50, 59, 60, 61, 70, 71, 72]);
    const corner = new Board(play(initialState(0), at(0, 0)));
    expect(corner.candidates()).toEqual([
      at(0, 1),
      at(0, 2),
      at(1, 0),
      at(1, 1),
      at(1, 2),
      at(2, 0),
      at(2, 1),
      at(2, 2),
    ]);
  });

  it('gives most to a win, then to stopping one, then to an open three', () => {
    const row = (cells: number[], line: number) => cells.map((c) => [line, c] as const);
    const state = position(row([1, 2, 3, 4], 1), row([1, 2, 3, 4], 5));
    const board = new Board(state);
    expect(board.best(0, 1).every((cell) => [at(1, 0), at(1, 5)].includes(cell))).toBe(true);
    const three = new Board(
      position(
        [
          [0, 0],
          [10, 0],
          [0, 10],
        ],
        row([4, 5, 6], 5),
      ),
    );
    expect([at(5, 3), at(5, 7)]).toContain(three.best(0, 1)[0]);
  });
});
