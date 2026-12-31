// Five in a row rules (docs/games/five-in-a-row.md). Pure: no dependency on grammY, Supabase or React.
// An 11×11 board; five or more stones in a row win, across, down or diagonal.

import { other, type MoveResult as Result, type Outcome, type Seat } from '../engine';

export const SIZE = 11;
export const CELLS = SIZE * SIZE;
/** Stones in a row that win. More win too. */
export const GOAL = 5;

export interface State {
  /**
   * The cells with a stone, in the order they were played (index = row * SIZE + column, from the
   * top). Players alternate, so the order also says whose each one is.
   */
  stones: number[];
  /** Seat that moves next. */
  turn: Seat;
}

export type MoveError = 'not_your_turn' | 'cell_taken' | 'finished' | 'invalid_cell';

export type MoveResult = Result<State, MoveError>;

export const rowOf = (cell: number) => Math.floor(cell / SIZE);
export const columnOf = (cell: number) => cell % SIZE;

/** The cell at a row and column, or null outside the board. */
export const cellAt = (row: number, column: number): number | null =>
  row >= 0 && row < SIZE && column >= 0 && column < SIZE ? row * SIZE + column : null;

/** The seat with the black stones: the one that started the round. */
export const blackSeat = ({ stones, turn }: State): Seat =>
  stones.length % 2 === 0 ? turn : other(turn);

/** The seat that played the stone at `index` of `stones`. */
export function seatOf(state: State, index: number): Seat {
  const black = blackSeat(state);
  return index % 2 === 0 ? black : other(black);
}

export function initialState(starting: Seat): State {
  return { stones: [], turn: starting };
}

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
] as const;

/**
 * The row of five or more through the last stone, from end to end, or null. Only the last stone can
 * have completed one: the game ends there.
 */
function winningLine(stones: readonly number[]): number[] | null {
  const last = stones.at(-1);
  if (last === undefined) return null;
  // Every second stone back from the last one is the same player's.
  const own = new Set(stones.filter((_, i) => (stones.length - 1 - i) % 2 === 0));
  const run = (dr: number, dc: number) => {
    const cells: number[] = [];
    for (let step = 1; ; step++) {
      const cell = cellAt(rowOf(last) + step * dr, columnOf(last) + step * dc);
      if (cell === null || !own.has(cell)) return cells;
      cells.push(cell);
    }
  };
  for (const [dr, dc] of DIRECTIONS) {
    const line = [...run(-dr, -dc).reverse(), last, ...run(dr, dc)];
    if (line.length >= GOAL) return line;
  }
  return null;
}

export function outcome(state: State): Outcome {
  const line = winningLine(state.stones);
  if (line) return { winner: other(state.turn), line };
  return state.stones.length === CELLS ? 'draw' : null;
}

export function legalMoves(state: State): number[] {
  if (outcome(state)) return [];
  const taken = new Set(state.stones);
  return Array.from({ length: CELLS }, (_, cell) => cell).filter((cell) => !taken.has(cell));
}

export function applyMove(state: State, seat: Seat, cell: number): MoveResult {
  if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) {
    return { ok: false, reason: 'invalid_cell' };
  }
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (seat !== state.turn) return { ok: false, reason: 'not_your_turn' };
  if (state.stones.includes(cell)) return { ok: false, reason: 'cell_taken' };
  return { ok: true, state: { stones: [...state.stones, cell], turn: other(seat) } };
}
