// Dots and boxes rules on 4×5 dots (3 boxes wide, 4 tall). Pure: no dependency on grammY,
// Supabase or React. Completing a box gives it to the player, who then moves again.

import { other, type MoveResult as Result, type Outcome, type Seat } from '../engine';

export { other, startingSeat, type Mode, type Outcome, type Seat } from '../engine';

/** Boxes across and down. 4×5 dots is the smallest board that's a tie with perfect play. */
export const COLS = 3;
export const ROWS = 4;
export const BOX_COUNT = COLS * ROWS;
/** Horizontal lines come first, row by row (ROWS + 1 rows of COLS lines). */
export const HORIZONTAL_COUNT = (ROWS + 1) * COLS;
/** Then vertical lines, row by row (ROWS rows of COLS + 1 lines). */
export const LINE_COUNT = HORIZONTAL_COUNT + ROWS * (COLS + 1);

/** The horizontal line above row `row` (0..ROWS) of boxes, in column `col`. */
export const horizontalLine = (row: number, col: number): number => row * COLS + col;
/** The vertical line left of column `col` (0..COLS) of boxes, in row `row`. */
export const verticalLine = (row: number, col: number): number =>
  HORIZONTAL_COUNT + row * (COLS + 1) + col;

/** The four lines of each box (boxes row by row): top, bottom, left, right. */
export const LINES_OF_BOX: readonly (readonly number[])[] = Array.from(
  { length: BOX_COUNT },
  (_, box) => {
    const row = Math.floor(box / COLS);
    const col = box % COLS;
    return [
      horizontalLine(row, col),
      horizontalLine(row + 1, col),
      verticalLine(row, col),
      verticalLine(row, col + 1),
    ];
  },
);

/** The one or two boxes each line borders. */
export const BOXES_OF_LINE: readonly (readonly number[])[] = Array.from(
  { length: LINE_COUNT },
  (_, line) => LINES_OF_BOX.flatMap((lines, box) => (lines.includes(line) ? [box] : [])),
);

export interface State {
  /** LINE_COUNT lines; true once drawn. */
  lines: boolean[];
  /** BOX_COUNT boxes, row by row; each holds the seat that completed it. */
  boxes: (Seat | null)[];
  /** Seat that moves next. */
  turn: Seat;
}

export type MoveError = 'not_your_turn' | 'taken' | 'finished' | 'invalid_line';

export type MoveResult = Result<State, MoveError>;

export function initialState(starting: Seat): State {
  return {
    lines: Array<boolean>(LINE_COUNT).fill(false),
    boxes: Array<Seat | null>(BOX_COUNT).fill(null),
    turn: starting,
  };
}

/** Boxes each seat has completed. */
export function score(state: State): [number, number] {
  const mine = (seat: Seat) => state.boxes.filter((owner) => owner === seat).length;
  return [mine(0), mine(1)];
}

export function outcome(state: State): Outcome {
  if (state.boxes.some((owner) => owner === null)) return null;
  const [zero, one] = score(state);
  if (zero === one) return 'draw';
  return { winner: zero > one ? 0 : 1 };
}

export function legalMoves(state: State): number[] {
  return state.lines.flatMap((drawn, line) => (drawn ? [] : [line]));
}

/** Sides of `box` already drawn. */
export function sidesDrawn(lines: readonly boolean[], box: number): number {
  return (LINES_OF_BOX[box] ?? []).filter((line) => lines[line]).length;
}

export function applyMove(state: State, seat: Seat, line: number): MoveResult {
  if (!Number.isInteger(line) || line < 0 || line >= LINE_COUNT) {
    return { ok: false, reason: 'invalid_line' };
  }
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (seat !== state.turn) return { ok: false, reason: 'not_your_turn' };
  if (state.lines[line]) return { ok: false, reason: 'taken' };
  const lines = [...state.lines];
  lines[line] = true;
  const boxes = [...state.boxes];
  let completed = 0;
  for (const box of BOXES_OF_LINE[line] ?? []) {
    if (sidesDrawn(lines, box) === 4) {
      boxes[box] = seat;
      completed++;
    }
  }
  // Completing a box earns another move.
  return { ok: true, state: { lines, boxes, turn: completed > 0 ? seat : other(seat) } };
}
