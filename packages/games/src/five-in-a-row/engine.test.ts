import { describe, expect, it } from 'vitest';
import type { Seat } from '../engine';
import { fiveInARow } from '.';
import {
  CELLS,
  SIZE,
  applyMove,
  blackSeat,
  cellAt,
  initialState,
  legalMoves,
  outcome,
  seatOf,
  type State,
} from './engine';

const at = (row: number, column: number) => cellAt(row, column)!;

/** Plays cells in turn from an initial state, failing on any illegal one. */
const playAll = (cells: readonly number[], starting: Seat = 0): State =>
  cells.reduce((state, cell) => {
    const result = applyMove(state, state.turn, cell);
    if (!result.ok) throw new Error(`${cell}: ${result.reason}`);
    return result.state;
  }, initialState(starting));

/** Black's stones on `black` in order, each answered by a white one that never makes a row. */
function blackPlays(black: readonly number[], starting: Seat = 0): State {
  const spare = Array.from({ length: CELLS }, (_, cell) => cell).filter(
    (cell) => !black.includes(cell) && Math.floor(cell / SIZE) % 2 === 1 && (cell % SIZE) % 2 === 1,
  );
  return playAll(
    black.flatMap((cell, i) => (i === black.length - 1 ? [cell] : [cell, spare[i]!])),
    starting,
  );
}

describe('five in a row engine', () => {
  it('starts empty, with every cell free for the given seat', () => {
    const state = initialState(1);
    expect(state).toEqual({ stones: [], turn: 1 });
    expect(legalMoves(state)).toHaveLength(121);
    expect(outcome(state)).toBeNull();
  });

  it('adds stones in order and never mutates the input', () => {
    const start = initialState(0);
    const first = applyMove(start, 0, 60);
    expect(first).toEqual({ ok: true, state: { stones: [60], turn: 1 } });
    expect(start.stones).toEqual([]);
    if (!first.ok) return;
    expect(legalMoves(first.state)).not.toContain(60);
    expect(legalMoves(first.state)).toHaveLength(120);
  });

  it('says whose each stone is, whoever started', () => {
    for (const starting of [0, 1] as const) {
      for (const cells of [[60], [60, 61], [60, 61, 62]]) {
        const state = playAll(cells, starting);
        expect(blackSeat(state)).toBe(starting);
        expect(cells.map((_, i) => seatOf(state, i))).toEqual(
          cells.map((_, i) => (i % 2 === 0 ? starting : 1 - starting)),
        );
      }
    }
    expect(blackSeat(initialState(1))).toBe(1);
  });

  it('refuses the wrong turn, taken cells and cells off the board', () => {
    const state = playAll([60]);
    expect(applyMove(state, 0, 61)).toEqual({ ok: false, reason: 'not_your_turn' });
    expect(applyMove(state, 1, 60)).toEqual({ ok: false, reason: 'cell_taken' });
    for (const cell of [-1, 121, 1.5, NaN]) {
      expect(applyMove(state, 1, cell)).toEqual({ ok: false, reason: 'invalid_cell' });
    }
  });

  it.each([
    ['across, at the right edge', [0, 1, 2, 3, 4].map((i) => at(4, 6 + i))],
    ['down, at the bottom', [0, 1, 2, 3, 4].map((i) => at(6 + i, 0))],
    ['one diagonal, from a corner', [0, 1, 2, 3, 4].map((i) => at(i, i))],
    ['the other diagonal, from a corner', [0, 1, 2, 3, 4].map((i) => at(i, 10 - i))],
  ])('wins %s, whichever stone comes last', (_, line) => {
    for (const last of line) {
      for (const starting of [0, 1] as const) {
        const state = blackPlays([...line.filter((cell) => cell !== last), last], starting);
        expect(outcome(state)).toEqual({ winner: starting, line });
      }
    }
  });

  it('wins for White too, and the game ends there', () => {
    const white = [0, 1, 2, 3, 4].map((i) => at(2, i));
    const black = [at(9, 0), at(9, 2), at(9, 4), at(9, 6), at(9, 8)];
    const state = playAll(black.flatMap((cell, i) => [cell, white[i]!]));
    expect(outcome(state)).toEqual({ winner: 1, line: white });
    expect(legalMoves(state)).toEqual([]);
    expect(applyMove(state, 0, 60)).toEqual({ ok: false, reason: 'finished' });
  });

  it('wins with a longer row, and shows all of it', () => {
    const cells = [0, 1, 2, 4, 5, 6, 3].map((column) => at(0, column));
    expect(outcome(blackPlays(cells))).toEqual({
      winner: 0,
      line: [0, 1, 2, 3, 4, 5, 6].map((column) => at(0, column)),
    });
  });

  it('needs five, together and on the same row', () => {
    expect(outcome(blackPlays([0, 1, 2, 3].map((column) => at(0, column))))).toBeNull();
    expect(outcome(blackPlays([0, 1, 2, 3, 5].map((column) => at(0, column))))).toBeNull();
    // The end of a row and the start of the next one.
    expect(outcome(blackPlays([at(2, 8), at(2, 9), at(2, 10), at(3, 0), at(3, 1)]))).toBeNull();
    // Blocked by a white stone in the middle.
    const blocked = playAll([at(0, 0), at(0, 2), at(0, 1), at(8, 8), at(0, 3), at(8, 6), at(0, 4)]);
    expect(outcome(blocked)).toBeNull();
  });

  it('is a draw on a full board, but not if the last stone wins', () => {
    // Pairs shifted by two on each row: no more than two in a row anywhere.
    const isBlack = (cell: number) => ((cell % SIZE) + 2 * Math.floor(cell / SIZE)) % 4 < 2;
    const all = Array.from({ length: CELLS }, (_, cell) => cell);
    const black = all.filter(isBlack);
    const white = all.filter((cell) => !isBlack(cell));
    expect([black.length, white.length]).toEqual([61, 60]);
    const full = playAll(black.flatMap((cell, i) => (i < 60 ? [cell, white[i]!] : [cell])));
    expect(outcome(full)).toBe('draw');
    expect(legalMoves(full)).toEqual([]);

    // The same, with black joining its two pairs on the top row: its last stone fills the board.
    const line = [0, 1, 2, 3, 4, 5];
    const swapped = [8, at(8, 4)];
    const blacks = [
      ...black.filter((cell) => !line.includes(cell) && !swapped.includes(cell)),
      ...[0, 1, 2, 4, 5, 3],
    ];
    const whites = [...white.filter((cell) => !line.includes(cell)), ...swapped];
    expect([blacks.length, whites.length]).toEqual([61, 60]);
    const won = playAll(blacks.flatMap((cell, i) => (i < 60 ? [cell, whites[i]!] : [cell])));
    expect(outcome(won)).toEqual({ winner: 0, line });
  });

  it('random games stay legal until they end, also read back from JSON', () => {
    let seed = 7;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let game = 0; game < 30; game++) {
      let state = initialState((game % 2) as Seat);
      for (let moves = legalMoves(state); moves.length > 0; moves = legalMoves(state)) {
        const cell = moves[Math.floor(rng() * moves.length)]!;
        const next = applyMove(JSON.parse(JSON.stringify(state)) as State, state.turn, cell);
        if (!next.ok) throw new Error(next.reason);
        state = next.state;
      }
      expect(outcome(state)).not.toBeNull();
    }
  });
});

describe('five in a row moves', () => {
  it('reads and writes `{ cell }`', () => {
    expect(fiveInARow.parseMove(fiveInARow.encodeMove(120))).toBe(120);
    expect(fiveInARow.parseMove({ cell: 0 })).toBe(0);
  });

  it.each([{ cell: 121 }, { cell: -1 }, { cell: 1.5 }, { cell: '3' }, {}, null, 60])(
    'refuses %j',
    (input) => {
      expect(fiveInARow.parseMove(input)).toBeUndefined();
    },
  );
});
