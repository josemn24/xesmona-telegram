// Walls rules (docs/games/walls.md). Pure: no dependency on grammY, Supabase or React.
// 9×9 board, one pawn and 10 walls per player; first pawn to reach the far row wins.

import { other, type MoveResult as Result, type Outcome, type Seat } from '../engine';
import {
  ANCHORS,
  ANCHOR_COUNT,
  DOWN,
  LEFT,
  RIGHT,
  SIZE,
  UP,
  WALLS_PER_PLAYER,
  anchorColumn,
  anchorRow,
  blockedMask,
  goalRow,
  hasPath,
  rowOf,
  square,
  step,
  type Direction,
  type Walls,
} from './paths';

export type Orientation = 'h' | 'v';

export type Move =
  | { kind: 'pawn'; to: number } // target square, including jumps
  | { kind: 'wall'; orientation: Orientation; at: number }; // anchor

export interface State {
  /** Each seat's square. */
  pawns: [number, number];
  /** Anchors with a wall, kept sorted so equal positions have equal JSON. */
  walls: Walls;
  /** Walls each seat can still place. */
  wallsLeft: [number, number];
  turn: Seat;
  /** The last move, for highlighting it in the Mini App. Null at the start. */
  last: Move | null;
}

export type MoveError =
  | 'not_your_turn'
  | 'finished'
  | 'invalid_square'
  | 'invalid_anchor'
  | 'no_walls_left'
  | 'wall_overlaps'
  | 'wall_blocks_path';

export type MoveResult = Result<State, MoveError>;

/** Seat 0 starts in the middle of the bottom row, seat 1 in the middle of the top row. */
export const START: readonly [number, number] = [square(SIZE - 1, 4), square(0, 4)];

export function initialState(starting: Seat): State {
  return {
    pawns: [START[0], START[1]],
    walls: { h: [], v: [] },
    wallsLeft: [WALLS_PER_PLAYER, WALLS_PER_PLAYER],
    turn: starting,
    last: null,
  };
}

export function outcome(state: State): Outcome {
  if (rowOf(state.pawns[0]) === goalRow(0)) return { winner: 0 };
  if (rowOf(state.pawns[1]) === goalRow(1)) return { winner: 1 };
  return null;
}

const SIDES: Record<Direction, readonly [Direction, Direction]> = {
  [UP]: [LEFT, RIGHT],
  [DOWN]: [LEFT, RIGHT],
  [LEFT]: [UP, DOWN],
  [RIGHT]: [UP, DOWN],
};

/** Squares the seat's pawn can move to: steps, straight jumps and diagonal jumps. Sorted. */
export function pawnTargets(state: State, seat: Seat): number[] {
  const mask = blockedMask(state.walls);
  const own = state.pawns[seat];
  const opponent = state.pawns[other(seat)];
  const targets = new Set<number>();
  for (const direction of [UP, DOWN, LEFT, RIGHT] as const) {
    const next = step(mask, own, direction);
    if (next === undefined) continue;
    if (next !== opponent) {
      targets.add(next);
      continue;
    }
    const jump = step(mask, opponent, direction);
    if (jump !== undefined) {
      targets.add(jump);
      continue;
    }
    // Straight jump blocked by a wall or the edge: the squares beside the other pawn instead.
    for (const side of SIDES[direction]) {
      const diagonal = step(mask, opponent, side);
      if (diagonal !== undefined) targets.add(diagonal);
    }
  }
  return [...targets].sort((a, b) => a - b);
}

const withWall = (walls: Walls, orientation: Orientation, at: number): Walls => {
  const sorted = [...walls[orientation], at].sort((a, b) => a - b);
  return orientation === 'h' ? { h: sorted, v: walls.v } : { h: walls.h, v: sorted };
};

/** Why the seat can't place this wall, or null when it can. Doesn't check whose turn it is. */
export function wallError(
  state: State,
  seat: Seat,
  orientation: Orientation,
  at: number,
): MoveError | null {
  if (!Number.isInteger(at) || at < 0 || at >= ANCHOR_COUNT) return 'invalid_anchor';
  if (state.wallsLeft[seat] <= 0) return 'no_walls_left';
  const { h, v } = state.walls;
  // The same anchor holds a duplicate or a crossing wall; neighbours along the wall overlap it.
  if (h.includes(at) || v.includes(at)) return 'wall_overlaps';
  if (orientation === 'h') {
    const c = anchorColumn(at);
    if ((c > 0 && h.includes(at - 1)) || (c < ANCHORS - 1 && h.includes(at + 1))) {
      return 'wall_overlaps';
    }
  } else {
    const r = anchorRow(at);
    if ((r > 0 && v.includes(at - ANCHORS)) || (r < ANCHORS - 1 && v.includes(at + ANCHORS))) {
      return 'wall_overlaps';
    }
  }
  const mask = blockedMask(withWall(state.walls, orientation, at));
  if (!hasPath(mask, state.pawns[0], goalRow(0)) || !hasPath(mask, state.pawns[1], goalRow(1))) {
    return 'wall_blocks_path';
  }
  return null;
}

export const canPlaceWall = (state: State, seat: Seat, orientation: Orientation, at: number) =>
  wallError(state, seat, orientation, at) === null;

function placeableWalls(state: State, seat: Seat): Move[] {
  const moves: Move[] = [];
  if (state.wallsLeft[seat] <= 0) return moves;
  for (const orientation of ['h', 'v'] as const) {
    for (let at = 0; at < ANCHOR_COUNT; at++) {
      if (canPlaceWall(state, seat, orientation, at)) moves.push({ kind: 'wall', orientation, at });
    }
  }
  return moves;
}

/** Every legal move for the seat to move: pawn targets, then walls (`h` anchors, then `v`). */
export function legalMoves(state: State): Move[] {
  if (outcome(state)) return [];
  const pawnMoves: Move[] = pawnTargets(state, state.turn).map((to) => ({ kind: 'pawn', to }));
  return [...pawnMoves, ...placeableWalls(state, state.turn)];
}

export function applyMove(state: State, seat: Seat, move: Move): MoveResult {
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (seat !== state.turn) return { ok: false, reason: 'not_your_turn' };

  let next: State;
  if (move.kind === 'pawn') {
    if (!pawnTargets(state, seat).includes(move.to)) return { ok: false, reason: 'invalid_square' };
    const pawns: [number, number] = [...state.pawns];
    pawns[seat] = move.to;
    next = { ...state, pawns, last: move };
  } else {
    const error = wallError(state, seat, move.orientation, move.at);
    if (error) return { ok: false, reason: error };
    const wallsLeft: [number, number] = [...state.wallsLeft];
    wallsLeft[seat] -= 1;
    next = {
      ...state,
      walls: withWall(state.walls, move.orientation, move.at),
      wallsLeft,
      last: move,
    };
  }

  // No turn pass is needed: the player to move always has a pawn move (see pawnTargets' tests
  // and the playouts). A pawn with no target would have the other pawn as its only open
  // neighbour, and every other open neighbour of that square is a jump target, so both pawns
  // would sit in a closed pocket of two squares: no path to either goal unless the game is won.
  return { ok: true, state: { ...next, turn: other(seat) } };
}
