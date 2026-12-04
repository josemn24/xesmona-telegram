// Walls board geometry in SVG viewBox units, always as seen by seat 0 (docs/games/walls.md), for
// any board layout (ADR 0013). Seat 1's Walls view turns the board group 180°, and pointers are
// mapped through that group's transform, so nothing here knows about seats. Pure: tested
// without a DOM.
import { WALLS_BOARD, type Board, type Orientation } from '@xesmona/games/walls';

/** One square, in viewBox units. */
export const CELL = 100;
/** The gap between squares where walls lie. */
export const GROOVE = 12;

export interface Point {
  x: number;
  y: number;
}

export interface WallPosition {
  orientation: Orientation;
  /** Anchor index, `row * (columns - 1) + column`. */
  at: number;
}

export interface Geometry {
  /** The squares' width and height, in viewBox units. */
  width: number;
  height: number;
  /** Centre of a square. */
  squareCentre(sq: number): Point;
  /** Where four squares meet. */
  anchorPoint(at: number): Point;
  /** A wall's bar, two squares long, centred on its anchor. */
  wallLine(wall: WallPosition): { x1: number; y1: number; x2: number; y2: number };
  /**
   * The anchor nearest a board point, clamped to the board's anchors, so a drag along an edge
   * still lands on the outer anchors. Null more than half a square outside the board: dropping
   * there cancels.
   */
  snap(point: Point): number | null;
}

export function createGeometry(board: Board): Geometry {
  const width = board.columns * CELL;
  const height = board.rows * CELL;

  const anchorPoint = (at: number): Point => ({
    x: (board.anchorColumn(at) + 1) * CELL,
    y: (board.anchorRow(at) + 1) * CELL,
  });

  return {
    width,
    height,
    squareCentre: (sq) => ({
      x: board.columnOf(sq) * CELL + CELL / 2,
      y: board.rowOf(sq) * CELL + CELL / 2,
    }),
    anchorPoint,
    wallLine: ({ orientation, at }) => {
      const { x, y } = anchorPoint(at);
      return orientation === 'h'
        ? { x1: x - CELL, y1: y, x2: x + CELL, y2: y }
        : { x1: x, y1: y - CELL, x2: x, y2: y + CELL };
    },
    snap: ({ x, y }) => {
      const margin = CELL / 2;
      if (x < -margin || y < -margin || x > width + margin || y > height + margin) return null;
      const clamp = (value: number, count: number) => Math.min(count - 1, Math.max(0, value));
      const column = clamp(Math.round(x / CELL) - 1, board.anchorColumns);
      const row = clamp(Math.round(y / CELL) - 1, board.anchorRows);
      return board.anchor(row, column);
    },
  };
}

export const WALLS_GEOMETRY = createGeometry(WALLS_BOARD);

// Walls' board, for the code written before layouts.
export const BOARD = WALLS_GEOMETRY.width;
export const { squareCentre, anchorPoint, wallLine, snap } = WALLS_GEOMETRY;
