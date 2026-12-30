// The board the bots think on (docs/games/five-in-a-row.md#bot): it plays and takes back stones fast,
// and knows what each cell is worth. The rules are in engine.ts; the tests compare both.
import { other, type Seat } from '../engine';
import { CELLS, GOAL, SIZE, cellAt, columnOf, rowOf, seatOf, type State } from './engine';

/** Every five cells in a row. A player wins by filling one. */
const WINDOWS: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, cell) =>
  [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ].map(([dr, dc]) =>
    Array.from({ length: GOAL }, (_, i) => cellAt(rowOf(cell) + i * dr!, columnOf(cell) + i * dc!)),
  ),
)
  .flat()
  .filter((cells): cells is number[] => !cells.includes(null));

const WINDOWS_OF: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, cell) =>
  WINDOWS.flatMap((cells, i) => (cells.includes(cell) ? [i] : [])),
);

/** How far from a stone a cell is still worth looking at. */
const REACH = 2;
const AROUND: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, cell) =>
  Array.from({ length: CELLS }, (_, to) => to).filter(
    (to) =>
      Math.abs(rowOf(to) - rowOf(cell)) <= REACH &&
      Math.abs(columnOf(to) - columnOf(cell)) <= REACH,
  ),
);

/** The cells where the first stone goes: the middle one and those around it. */
const MIDDLE: readonly number[] = Array.from({ length: CELLS }, (_, cell) => cell).filter(
  (cell) =>
    Math.abs(rowOf(cell) - (SIZE - 1) / 2) <= 1 && Math.abs(columnOf(cell) - (SIZE - 1) / 2) <= 1,
);

/**
 * What a window is worth by the stones one player has in it, with none of the other's. An open row
 * is in several windows, so it adds up to more than a blocked one.
 */
const VALUES = [0, 1, 12, 120, 1500, 100_000] as const;
/** What a cell makes for a player counts a little more than what it takes from the other. */
const OWN_WEIGHT = 1.1;
/** Rows of the player to move count this much more: a stone sooner is worth a lot. */
const TO_MOVE_WEIGHT = 2;
const FREE = -1;

export class Board {
  private readonly cells = new Int8Array(CELLS).fill(FREE);
  /** Stones of each seat in each window. */
  private readonly counts = [
    new Uint8Array(WINDOWS.length),
    new Uint8Array(WINDOWS.length),
  ] as const;
  /** How many stones each cell has within reach. */
  private readonly near = new Uint8Array(CELLS);
  /** The windows each seat can still fill, added up by value. */
  private readonly scores: [number, number] = [0, 0];
  /** Windows one stone from being filled, by seat. */
  private readonly fours: [number, number] = [0, 0];
  stones = 0;

  constructor(state: State) {
    state.stones.forEach((cell, i) => this.put(cell, seatOf(state, i)));
  }

  /** Adds or takes away a stone's part in its windows. Returns whether one is full. */
  private count(cell: number, seat: Seat, by: 1 | -1): boolean {
    const { scores, fours } = this;
    const rival = other(seat);
    const mine = this.counts[seat];
    const theirs = this.counts[rival];
    let full = false;
    for (const i of WINDOWS_OF[cell]!) {
      const before = mine[i]!;
      const after = before + by;
      mine[i] = after;
      const blocked = theirs[i]!;
      if (blocked === 0) {
        scores[seat] += VALUES[after]! - VALUES[before]!;
        if (after === GOAL - 1) fours[seat]++;
        if (before === GOAL - 1) fours[seat]--;
        if (after === GOAL) full = true;
      } else if (before === 0 || after === 0) {
        // The first stone here closes the window to the other player; taking it back opens it.
        scores[rival] -= by * VALUES[blocked]!;
        if (blocked === GOAL - 1) fours[rival] -= by;
      }
    }
    return full;
  }

  /** Plays a stone on a free cell. Returns whether it wins. */
  put(cell: number, seat: Seat): boolean {
    this.cells[cell] = seat;
    this.stones++;
    for (const to of AROUND[cell]!) this.near[to]!++;
    return this.count(cell, seat, 1);
  }

  /** Takes back a stone. */
  remove(cell: number, seat: Seat): void {
    this.cells[cell] = FREE;
    this.stones--;
    for (const to of AROUND[cell]!) this.near[to]!--;
    this.count(cell, seat, -1);
  }

  isFree(cell: number): boolean {
    return this.cells[cell] === FREE;
  }

  /** How `seat`, the one to move, stands: its open windows against the other player's. */
  score(seat: Seat): number {
    return this.scores[seat] * TO_MOVE_WEIGHT - this.scores[other(seat)];
  }

  /** Free cells near the stones, or the middle of an empty board. */
  candidates(): number[] {
    if (this.stones === 0) return [...MIDDLE];
    const cells: number[] = [];
    for (let cell = 0; cell < CELLS; cell++) {
      if (this.cells[cell] === FREE && this.near[cell]! > 0) cells.push(cell);
    }
    return cells;
  }

  /** The free cells that complete a window of `seat` with `stones` in it. */
  private completing(seat: Seat, stones: number): number[] {
    const mine = this.counts[seat];
    const theirs = this.counts[other(seat)];
    const cells: number[] = [];
    for (let i = 0; i < WINDOWS.length; i++) {
      if (mine[i] !== stones || theirs[i] !== 0) continue;
      for (const cell of WINDOWS[i]!) {
        if (this.cells[cell] === FREE && !cells.includes(cell)) cells.push(cell);
      }
    }
    return cells;
  }

  /** The cells where `seat` wins now. */
  wins(seat: Seat): number[] {
    return this.fours[seat] === 0 ? [] : this.completing(seat, GOAL - 1);
  }

  /** The cells where `seat` threatens to win with its next stone. */
  threats(seat: Seat): number[] {
    return this.completing(seat, GOAL - 2);
  }

  /** What a stone of `seat` on `cell` adds to its own rows. */
  makes(cell: number, seat: Seat): number {
    const mine = this.counts[seat];
    const theirs = this.counts[other(seat)];
    let value = 0;
    for (const i of WINDOWS_OF[cell]!) {
      if (theirs[i] === 0) value += VALUES[mine[i]! + 1]! - VALUES[mine[i]!]!;
    }
    return value;
  }

  /** What a cell is worth to `seat`: what it makes, and what the other player can't make there. */
  worth(cell: number, seat: Seat): number {
    return this.makes(cell, seat) * OWN_WEIGHT + this.makes(cell, other(seat));
  }

  /** The `limit` candidates worth most to `seat`, best first. */
  best(seat: Seat, limit: number): number[] {
    return this.candidates()
      .map((cell) => ({ cell, value: this.worth(cell, seat) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, limit)
      .map(({ cell }) => cell);
  }
}
