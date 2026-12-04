// Walls board geometry in SVG viewBox units, always as seen by seat 0 (docs/games/walls.md).
// Seat 1's view turns the board group 180°, and pointers are mapped through that group's
// transform, so nothing here knows about seats. Pure: tested without a DOM.
import { ANCHORS, SIZE, anchorColumn, anchorRow, columnOf, rowOf } from '@xesmona/games/walls';
import type { Orientation } from '@xesmona/games/walls';

/** One square, in viewBox units. */
export const CELL = 100;
/** The gap between squares where walls lie. */
export const GROOVE = 12;
export const BOARD = SIZE * CELL;

export interface Point {
  x: number;
  y: number;
}

export interface WallPosition {
  orientation: Orientation;
  /** Anchor index, `row * 8 + column`. */
  at: number;
}

/** Centre of a square. */
export const squareCentre = (sq: number): Point => ({
  x: columnOf(sq) * CELL + CELL / 2,
  y: rowOf(sq) * CELL + CELL / 2,
});

/** Where four squares meet. */
export const anchorPoint = (at: number): Point => ({
  x: (anchorColumn(at) + 1) * CELL,
  y: (anchorRow(at) + 1) * CELL,
});

/** A wall's bar, two squares long, centred on its anchor. */
export function wallLine({ orientation, at }: WallPosition) {
  const { x, y } = anchorPoint(at);
  return orientation === 'h'
    ? { x1: x - CELL, y1: y, x2: x + CELL, y2: y }
    : { x1: x, y1: y - CELL, x2: x, y2: y + CELL };
}

/**
 * The anchor nearest a board point, clamped to the 8×8 anchors, so a drag along an edge still
 * lands on the outer anchors. Null more than half a square outside the board: dropping there
 * cancels.
 */
export function snap({ x, y }: Point): number | null {
  const margin = CELL / 2;
  if (x < -margin || y < -margin || x > BOARD + margin || y > BOARD + margin) return null;
  const clamp = (value: number) => Math.min(ANCHORS - 1, Math.max(0, value));
  const column = clamp(Math.round(x / CELL) - 1);
  const row = clamp(Math.round(y / CELL) - 1);
  return row * ANCHORS + column;
}
