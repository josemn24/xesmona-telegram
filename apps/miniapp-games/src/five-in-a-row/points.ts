// Where each cell of the board is, and which one a finger points at. Pure: no DOM.
import { SIZE, cellAt, columnOf, rowOf } from '@xesmona/games/five-in-a-row';

/** Side of a cell in the board's own units. */
export const CELL = 100;
export const BOARD = SIZE * CELL;
export interface Point {
  x: number;
  y: number;
}

/** Where a cell's stone goes: lines cross in the middle of each cell. */
export const pointOf = (cell: number): Point => ({
  x: columnOf(cell) * CELL + CELL / 2,
  y: rowOf(cell) * CELL + CELL / 2,
});

const clamp = (index: number) => Math.min(SIZE - 1, Math.max(0, index));

/**
 * The cell nearest to a point in board units. A point up to one cell outside takes the edge, where
 * fingers fall short; further out it is null.
 */
export function nearestCell({ x, y }: Point): number | null {
  if (x < -CELL || y < -CELL || x >= BOARD + CELL || y >= BOARD + CELL) return null;
  return cellAt(clamp(Math.floor(y / CELL)), clamp(Math.floor(x / CELL)));
}

/** "F6": columns are letters from the left and rows count from the bottom, as in Chess. */
export const cellName = (cell: number) =>
  `${String.fromCharCode(65 + columnOf(cell))}${SIZE - rowOf(cell)}`;
