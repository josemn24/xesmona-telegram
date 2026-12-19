// Walls board geometry and path search. Pure: no dependency on grammY, Supabase or React.
// A board comes from a layout (ADR 0013): Walls is 9×9, Wall Race 9×11. Squares are
// `row * columns + column` and wall anchors `row * (columns - 1) + column`, always as seen by
// seat 0 (docs/games/walls.md). The path search only looks at walls: pawns never block a path.

import type { Seat } from '../engine';

/** What sets one board apart from another; the rules are the same on every board. */
export interface Layout {
  columns: number;
  rows: number;
  /** Each seat's start square. */
  starts: readonly [number, number];
  /** The row each seat must reach. */
  goalRows: readonly [number, number];
  /** Walls each player starts with. */
  wallsPerPlayer: number;
}

/** Anchors with a wall, per orientation, kept sorted. */
export interface Walls {
  h: number[];
  v: number[];
}

export const UP = 1;
export const DOWN = 2;
export const LEFT = 4;
export const RIGHT = 8;
export const DIRECTIONS = [UP, DOWN, LEFT, RIGHT] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** For each square, a bit per direction that a wall closes. */
export type BlockedMask = Uint8Array;

/** A layout with its sizes worked out and the helpers that depend on them. */
export interface Board extends Layout {
  squares: number;
  /** Anchors per row: the points where four squares meet, `columns - 1` of them. */
  anchorColumns: number;
  /** Rows of anchors, `rows - 1` of them. */
  anchorRows: number;
  anchorCount: number;
  square(row: number, column: number): number;
  rowOf(sq: number): number;
  columnOf(sq: number): number;
  anchor(row: number, column: number): number;
  anchorRow(at: number): number;
  anchorColumn(at: number): number;
  /** The row the seat must reach. */
  goalRow(seat: Seat): number;
  /** Builds the blocked directions of every square from the walls on the board. */
  blockedMask(walls: Walls): BlockedMask;
  /** The square one step away, or undefined when the edge or a wall is in the way. */
  step(mask: BlockedMask, sq: number, direction: Direction): number | undefined;
  /** Open orthogonal neighbours of a square. */
  neighbours(mask: BlockedMask, sq: number): number[];
  /** The squares of a shortest path from `from` to the goal row, both ends included. */
  shortestPath(mask: BlockedMask, from: number, goal: number): number[] | undefined;
  /** Steps from `from` to the goal row, or undefined when walls cut it off. */
  distanceToGoal(mask: BlockedMask, from: number, goal: number): number | undefined;
  hasPath(mask: BlockedMask, from: number, goal: number): boolean;
}

export function createBoard(layout: Layout): Board {
  const { columns, rows } = layout;
  const squares = columns * rows;
  const anchorColumns = columns - 1;
  const anchorRows = rows - 1;

  const square = (row: number, column: number) => row * columns + column;
  const rowOf = (sq: number) => Math.floor(sq / columns);
  const columnOf = (sq: number) => sq % columns;
  const anchorRow = (at: number) => Math.floor(at / anchorColumns);
  const anchorColumn = (at: number) => at % anchorColumns;

  function blockedMask(walls: Walls): BlockedMask {
    const mask = new Uint8Array(squares);
    const close = (sq: number, direction: Direction) => {
      mask[sq] = (mask[sq] ?? 0) | direction;
    };
    for (const at of walls.h) {
      const r = anchorRow(at);
      const c = anchorColumn(at);
      for (const column of [c, c + 1]) {
        close(square(r, column), DOWN);
        close(square(r + 1, column), UP);
      }
    }
    for (const at of walls.v) {
      const r = anchorRow(at);
      const c = anchorColumn(at);
      for (const row of [r, r + 1]) {
        close(square(row, c), RIGHT);
        close(square(row, c + 1), LEFT);
      }
    }
    return mask;
  }

  function step(mask: BlockedMask, sq: number, direction: Direction): number | undefined {
    if (((mask[sq] ?? 0) & direction) !== 0) return undefined;
    const row = rowOf(sq);
    const column = columnOf(sq);
    switch (direction) {
      case UP:
        return row > 0 ? sq - columns : undefined;
      case DOWN:
        return row < rows - 1 ? sq + columns : undefined;
      case LEFT:
        return column > 0 ? sq - 1 : undefined;
      case RIGHT:
        return column < columns - 1 ? sq + 1 : undefined;
    }
  }

  function neighbours(mask: BlockedMask, sq: number): number[] {
    const result: number[] = [];
    for (const direction of DIRECTIONS) {
      const next = step(mask, sq, direction);
      if (next !== undefined) result.push(next);
    }
    return result;
  }

  /** Breadth-first search to the goal row; parents of visited squares, or undefined if unreachable. */
  function search(mask: BlockedMask, from: number, goal: number) {
    const parent = new Int16Array(squares).fill(-1);
    parent[from] = from;
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const sq = queue[i] as number;
      if (rowOf(sq) === goal) return { parent, end: sq };
      for (const next of neighbours(mask, sq)) {
        if (parent[next] !== -1) continue;
        parent[next] = sq;
        queue.push(next);
      }
    }
    return undefined;
  }

  function shortestPath(mask: BlockedMask, from: number, goal: number): number[] | undefined {
    const found = search(mask, from, goal);
    if (!found) return undefined;
    const path = [found.end];
    let sq = found.end;
    while (sq !== from) {
      sq = found.parent[sq] as number;
      path.push(sq);
    }
    return path.reverse();
  }

  return {
    ...layout,
    squares,
    anchorColumns,
    anchorRows,
    anchorCount: anchorColumns * anchorRows,
    square,
    rowOf,
    columnOf,
    anchor: (row, column) => row * anchorColumns + column,
    anchorRow,
    anchorColumn,
    goalRow: (seat) => layout.goalRows[seat],
    blockedMask,
    step,
    neighbours,
    shortestPath,
    distanceToGoal: (mask, from, goal) => {
      const path = shortestPath(mask, from, goal);
      return path && path.length - 1;
    },
    hasPath: (mask, from, goal) => search(mask, from, goal) !== undefined,
  };
}

/**
 * Walls: 9×9, seat 0 starts in the middle of the bottom row, seat 1 in the middle of the top.
 * 10 walls each.
 */
export const WALLS: Layout = {
  columns: 9,
  rows: 9,
  starts: [76, 4],
  goalRows: [0, 8],
  wallsPerPlayer: 10,
};
export const WALLS_BOARD = createBoard(WALLS);

/**
 * Wall Race: 9×11, both pawns start on the bottom row (c1 and g1) and race to the top. 12 walls
 * each, two more than Walls for the two extra rows (docs/games/wall-race.md).
 */
export const WALL_RACE: Layout = {
  columns: 9,
  rows: 11,
  starts: [92, 96],
  goalRows: [0, 0],
  wallsPerPlayer: 12,
};
export const WALL_RACE_BOARD = createBoard(WALL_RACE);

// Walls' board as plain values, for the code written before layouts.
export const SIZE = WALLS.columns;
export const ANCHORS = WALLS_BOARD.anchorColumns;
export const SQUARES = WALLS_BOARD.squares;
export const ANCHOR_COUNT = WALLS_BOARD.anchorCount;
export const {
  square,
  rowOf,
  columnOf,
  anchor,
  anchorRow,
  anchorColumn,
  goalRow,
  blockedMask,
  step,
  neighbours,
  shortestPath,
  distanceToGoal,
  hasPath,
} = WALLS_BOARD;
