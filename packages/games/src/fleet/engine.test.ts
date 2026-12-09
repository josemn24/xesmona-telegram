import { describe, expect, it } from 'vitest';
import {
  applyMove,
  around,
  awaiting,
  cellName,
  fits,
  initialState,
  legalMoves,
  outcome,
  shipCells,
  stats,
  validFleet,
  type Move,
  type Seat,
  type Ship,
  type State,
} from './engine';

/** A1–D1, A3–C3, A5–C5, A7–B7: rows 1, 3, 5 and 7, all horizontal from column A. */
const FLEET_A: Ship[] = [
  { cell: 0, length: 4, vertical: false },
  { cell: 16, length: 3, vertical: false },
  { cell: 32, length: 3, vertical: false },
  { cell: 48, length: 2, vertical: false },
];
/** The same shape on the right side: columns H, F, D and B, vertical from row 1. */
const FLEET_B: Ship[] = [
  { cell: 7, length: 4, vertical: true },
  { cell: 5, length: 3, vertical: true },
  { cell: 3, length: 3, vertical: true },
  { cell: 1, length: 2, vertical: true },
];

function play(state: State, ...moves: [Seat, Move][]): State {
  for (const [seat, move] of moves) {
    const result = applyMove(state, seat, move);
    if (!result.ok) throw new Error(`${seat} ${JSON.stringify(move)}: ${result.reason}`);
    state = result.state;
  }
  return state;
}

const ready = (starting: Seat = 0) =>
  play(initialState(starting), [0, { fleet: FLEET_A }], [1, { fleet: FLEET_B }]);

const refused = (state: State, seat: Seat, move: Move) => {
  const result = applyMove(state, seat, move);
  return result.ok ? 'accepted' : result.reason;
};

describe('fleets', () => {
  it('accepts the example fleets', () => {
    expect(validFleet(FLEET_A)).toBe(true);
    expect(validFleet(FLEET_B)).toBe(true);
  });

  it('refuses wrong ships, ships off the grid, overlapping and touching ships', () => {
    expect(validFleet(FLEET_A.slice(1))).toBe(false);
    expect(validFleet([...FLEET_A.slice(0, 3), { cell: 48, length: 3, vertical: false }])).toBe(
      false,
    );
    // D7–E7 fits; D8 + 2 vertically leaves the grid, and so does G1 + 4 horizontally.
    expect(validFleet([...FLEET_A.slice(0, 3), { cell: 51, length: 2, vertical: false }])).toBe(
      true,
    );
    expect(validFleet([...FLEET_A.slice(0, 3), { cell: 59, length: 2, vertical: true }])).toBe(
      false,
    );
    expect(validFleet([{ cell: 6, length: 4, vertical: false }, ...FLEET_A.slice(1)])).toBe(false);
    // Row 2 touches the 4-ship on row 1.
    expect(validFleet([...FLEET_A.slice(0, 3), { cell: 12, length: 2, vertical: false }])).toBe(
      false,
    );
    // E2 touches D1 only diagonally.
    expect(validFleet([...FLEET_A.slice(0, 3), { cell: 12, length: 2, vertical: true }])).toBe(
      false,
    );
  });

  it('checks one ship against the others with fits', () => {
    expect(fits(FLEET_A, 3, { cell: 51, length: 2, vertical: false })).toBe(true);
    expect(fits(FLEET_A, 3, { cell: 40, length: 2, vertical: false })).toBe(false);
  });

  it('finds the cells around a ship, inside the grid', () => {
    expect(around({ cell: 7, length: 2, vertical: true }).sort((a, b) => a - b)).toEqual([
      6, 14, 22, 23,
    ]);
  });

  it('names cells', () => {
    expect(cellName(0)).toBe('A1');
    expect(cellName(63)).toBe('H8');
    expect(shipCells({ cell: 7, length: 4, vertical: true })).toEqual([7, 15, 23, 31]);
  });
});

describe('setup', () => {
  it('lets either seat place first, then the starting seat shoots', () => {
    const one = play(initialState(1), [0, { fleet: FLEET_A }]);
    expect(one.turn).toBe(1);
    expect(refused(one, 0, { shot: 0 })).toBe('not_ready');
    const both = play(one, [1, { fleet: FLEET_B }]);
    expect(both.turn).toBe(1);
  });

  it('refuses a second fleet and an invalid one', () => {
    const one = play(initialState(0), [0, { fleet: FLEET_A }]);
    expect(refused(one, 0, { fleet: FLEET_B })).toBe('already_placed');
    expect(refused(one, 1, { fleet: FLEET_A.slice(1) })).toBe('invalid_fleet');
  });

  it('has no legal moves until both are ready', () => {
    expect(legalMoves(initialState(0))).toEqual([]);
    expect(legalMoves(ready())).toHaveLength(64);
  });
});

describe('firing', () => {
  it('passes the turn on a miss and keeps it on a hit', () => {
    const missed = play(ready(), [0, { shot: 63 }]);
    expect(missed.turn).toBe(1);
    const hit = play(missed, [1, { shot: 0 }]);
    expect(hit.turn).toBe(1);
  });

  it('refuses shots out of turn, repeated or off the grid', () => {
    const state = play(ready(), [0, { shot: 63 }]);
    expect(refused(state, 0, { shot: 62 })).toBe('not_your_turn');
    expect(refused(state, 1, { shot: 64 })).toBe('invalid_cell');
    const again = play(state, [1, { shot: 0 }]);
    expect(refused(again, 1, { shot: 0 })).toBe('already_shot');
  });

  it('ends when a whole fleet is sunk, with the stats of each side', () => {
    let state = play(ready(), [0, { shot: 63 }]);
    const targets = FLEET_A.flatMap(shipCells);
    state = play(state, ...targets.map((shot): [Seat, Move] => [1, { shot }]));
    expect(outcome(state)).toEqual({ winner: 1 });
    expect(refused(state, 1, { shot: 63 })).toBe('finished');
    expect(stats(state, 1)).toEqual({ hits: 12, shots: 12, afloat: 4 });
    expect(stats(state, 0)).toEqual({ hits: 0, shots: 1, afloat: 0 });
  });
});

describe('awaiting', () => {
  it('waits on both seats until either places its fleet', () => {
    expect(awaiting(initialState(0))).toEqual([0, 1]);
  });

  it('waits on the seat still to place, whichever placed first', () => {
    expect(awaiting(play(initialState(0), [0, { fleet: FLEET_A }]))).toEqual([1]);
    expect(awaiting(play(initialState(0), [1, { fleet: FLEET_B }]))).toEqual([0]);
  });

  it('waits on the seat to shoot once both are ready', () => {
    expect(awaiting(ready())).toEqual([0]);
    expect(awaiting(play(ready(), [0, { shot: 63 }]))).toEqual([1]);
  });

  it('waits on nobody once a fleet is sunk', () => {
    let state = play(ready(), [0, { shot: 63 }]);
    state = play(state, ...FLEET_A.flatMap(shipCells).map((shot): [Seat, Move] => [1, { shot }]));
    expect(awaiting(state)).toEqual([]);
  });
});
