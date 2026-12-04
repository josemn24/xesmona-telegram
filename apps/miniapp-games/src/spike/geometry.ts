// Drag spike (Phase 4 step A): board geometry. Throwaway code, never merged.
// Coordinates follow docs/games/walls.md: 9×9 squares, walls at 8×8 anchors.

export const SIZE = 9;
export const ANCHORS = SIZE - 1;
/** One square, in viewBox units. */
export const CELL = 100;
export const BOARD = SIZE * CELL;

export type Orientation = 'h' | 'v';
export interface Wall {
  orientation: Orientation;
  /** Anchor index, `row * 8 + column`. */
  at: number;
}
export interface Point {
  x: number;
  y: number;
}

export const anchorIndex = (row: number, column: number) => row * ANCHORS + column;
export const anchorRowCol = (at: number) => ({
  row: Math.floor(at / ANCHORS),
  column: at % ANCHORS,
});
/** Centre of an anchor (where four squares meet), in board units. */
export const anchorPoint = (at: number): Point => {
  const { row, column } = anchorRowCol(at);
  return { x: (column + 1) * CELL, y: (row + 1) * CELL };
};

/** Client (CSS px) point to board units, through the element's current transform. */
export function clientToBoard(element: SVGGraphicsElement, x: number, y: number): Point | null {
  const ctm = element.getScreenCTM();
  if (!ctm) return null;
  const point = new DOMPoint(x, y).matrixTransform(ctm.inverse());
  return { x: point.x, y: point.y };
}

/** CSS px per board unit (the board is scaled uniformly). */
export function pxPerUnit(element: SVGGraphicsElement): number {
  const ctm = element.getScreenCTM();
  return ctm ? Math.hypot(ctm.a, ctm.b) : 1;
}

/**
 * Nearest anchor to a board point, clamped to 0–7 on both axes. `null` when the point is more
 * than half a square outside the board (dropping there cancels).
 */
export function snap(point: Point): number | null {
  const margin = CELL / 2;
  if (point.x < -margin || point.y < -margin) return null;
  if (point.x > BOARD + margin || point.y > BOARD + margin) return null;
  const clamp = (value: number) => Math.min(ANCHORS - 1, Math.max(0, value));
  const column = clamp(Math.round(point.x / CELL) - 1);
  const row = clamp(Math.round(point.y / CELL) - 1);
  return anchorIndex(row, column);
}

/** Overlap rules from walls.md, in anchor terms. The path rule is left out of the spike. */
export function overlaps(walls: Wall[], wall: Wall): boolean {
  const { row, column } = anchorRowCol(wall.at);
  const has = (orientation: Orientation, r: number, c: number) =>
    r >= 0 &&
    c >= 0 &&
    r < ANCHORS &&
    c < ANCHORS &&
    walls.some((w) => w.orientation === orientation && w.at === anchorIndex(r, c));
  if (walls.some((w) => w.at === wall.at)) return true;
  return wall.orientation === 'h'
    ? has('h', row, column - 1) || has('h', row, column + 1)
    : has('v', row - 1, column) || has('v', row + 1, column);
}

/** Endpoints of a wall's bar, in board units. */
export function wallLine(wall: Wall) {
  const { x, y } = anchorPoint(wall.at);
  return wall.orientation === 'h'
    ? { x1: x - CELL, y1: y, x2: x + CELL, y2: y }
    : { x1: x, y1: y - CELL, x2: x, y2: y + CELL };
}
