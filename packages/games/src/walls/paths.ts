// Walls board geometry and path search. Pure: no dependency on grammY, Supabase or React.
// Squares are `row * 9 + column` and wall anchors `row * 8 + column`, always as seen by seat 0
// (docs/games/walls.md). The path search only looks at walls: pawns never block a path.

import type { Seat } from '../engine';

export const SIZE = 9;
export const ANCHORS = 8;
export const SQUARES = SIZE * SIZE;
export const ANCHOR_COUNT = ANCHORS * ANCHORS;
export const WALLS_PER_PLAYER = 10;

/** Anchors with a wall, per orientation, kept sorted. */
export interface Walls {
  h: number[];
  v: number[];
}

export const square = (row: number, column: number) => row * SIZE + column;
export const rowOf = (sq: number) => Math.floor(sq / SIZE);
export const columnOf = (sq: number) => sq % SIZE;
export const anchor = (row: number, column: number) => row * ANCHORS + column;
export const anchorRow = (at: number) => Math.floor(at / ANCHORS);
export const anchorColumn = (at: number) => at % ANCHORS;

/** The row each seat must reach: seat 0 starts at the bottom, seat 1 at the top. */
export const goalRow = (seat: Seat) => (seat === 0 ? 0 : SIZE - 1);

export const UP = 1;
export const DOWN = 2;
export const LEFT = 4;
export const RIGHT = 8;
export const DIRECTIONS = [UP, DOWN, LEFT, RIGHT] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** For each square, a bit per direction that a wall closes. */
export type BlockedMask = Uint8Array;

/** Builds the blocked directions of every square from the walls on the board. */
export function blockedMask(walls: Walls): BlockedMask {
  const mask = new Uint8Array(SQUARES);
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

/** The square one step away, or undefined when the edge or a wall is in the way. */
export function step(mask: BlockedMask, sq: number, direction: Direction): number | undefined {
  if (((mask[sq] ?? 0) & direction) !== 0) return undefined;
  const row = rowOf(sq);
  const column = columnOf(sq);
  switch (direction) {
    case UP:
      return row > 0 ? sq - SIZE : undefined;
    case DOWN:
      return row < SIZE - 1 ? sq + SIZE : undefined;
    case LEFT:
      return column > 0 ? sq - 1 : undefined;
    case RIGHT:
      return column < SIZE - 1 ? sq + 1 : undefined;
  }
}

/** Open orthogonal neighbours of a square. */
export function neighbours(mask: BlockedMask, sq: number): number[] {
  const result: number[] = [];
  for (const direction of DIRECTIONS) {
    const next = step(mask, sq, direction);
    if (next !== undefined) result.push(next);
  }
  return result;
}

/** Breadth-first search to the goal row; parents of visited squares, or undefined if unreachable. */
function search(mask: BlockedMask, from: number, goal: number) {
  const parent = new Int16Array(SQUARES).fill(-1);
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

/** The squares of a shortest path from `from` to the goal row, both ends included. */
export function shortestPath(mask: BlockedMask, from: number, goal: number): number[] | undefined {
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

/** Steps from `from` to the goal row, or undefined when walls cut it off. */
export function distanceToGoal(mask: BlockedMask, from: number, goal: number): number | undefined {
  const path = shortestPath(mask, from, goal);
  return path && path.length - 1;
}

export const hasPath = (mask: BlockedMask, from: number, goal: number) =>
  search(mask, from, goal) !== undefined;
