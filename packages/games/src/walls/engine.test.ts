import { describe, expect, it } from 'vitest';
import type { Seat } from '../engine';
import {
  applyMove,
  canPlaceWall,
  initialState,
  legalMoves,
  outcome,
  pawnTargets,
  wallError,
  type Move,
  type State,
} from './engine';
import { anchor, square } from './paths';

/** A position from the initial one with some fields replaced. */
const position = (fields: Partial<State> = {}): State => ({ ...initialState(0), ...fields });

function play(state: State, seat: Seat, move: Move): State {
  const result = applyMove(state, seat, move);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const pawn = (to: number): Move => ({ kind: 'pawn', to });
const h = (at: number): Move => ({ kind: 'wall', orientation: 'h', at });
const v = (at: number): Move => ({ kind: 'wall', orientation: 'v', at });

describe('walls engine', () => {
  it('starts with both pawns in the middle of their rows and 10 walls each', () => {
    const state = initialState(1);
    expect(state).toEqual({
      pawns: [76, 4],
      walls: { h: [], v: [] },
      wallsLeft: [10, 10],
      turn: 1,
      last: null,
    });
    expect(outcome(state)).toBeNull();
    expect(pawnTargets(state, 0)).toEqual([67, 75, 77]);
    // Three pawn moves and every one of the 128 walls on an empty board.
    expect(legalMoves(state)).toHaveLength(131);
  });

  describe('pawn moves', () => {
    it('steps one square, unless a wall or the edge is in the way', () => {
      const walled = position({ walls: { h: [anchor(7, 3)], v: [anchor(7, 4)] } });
      expect(pawnTargets(walled, 0)).toEqual([75]);
      expect(pawnTargets(position({ pawns: [80, 4] }), 0)).toEqual([71, 79]);
    });

    it('jumps straight over the other pawn', () => {
      const state = position({ pawns: [40, 31] });
      expect(pawnTargets(state, 0)).toEqual([22, 39, 41, 49]);
      expect(pawnTargets(state, 1)).toEqual([22, 30, 32, 49]);
    });

    it('jumps diagonally when a wall is behind the other pawn', () => {
      const state = position({ pawns: [40, 31], walls: { h: [anchor(2, 4)], v: [] } });
      expect(pawnTargets(state, 0)).toEqual([30, 32, 39, 41, 49]);
    });

    it('jumps diagonally when the edge is behind the other pawn', () => {
      const state = position({ pawns: [13, 4] });
      expect(pawnTargets(state, 0)).toEqual([3, 5, 12, 14, 22]);
    });

    it('never jumps diagonally through a wall', () => {
      // Vertical wall right of column 4 in rows 3 and 4: closes 31→32 and 40→41.
      const state = position({
        pawns: [40, 31],
        walls: { h: [anchor(2, 4)], v: [anchor(3, 4)] },
      });
      expect(pawnTargets(state, 0)).toEqual([30, 39, 49]);
    });

    it('rejects squares that are not targets', () => {
      const state = initialState(0);
      expect(applyMove(state, 0, pawn(58))).toEqual({ ok: false, reason: 'invalid_square' });
      expect(applyMove(state, 0, pawn(76))).toEqual({ ok: false, reason: 'invalid_square' });
      expect(applyMove(state, 0, pawn(-1))).toEqual({ ok: false, reason: 'invalid_square' });
      expect(applyMove(state, 0, pawn(66.5))).toEqual({ ok: false, reason: 'invalid_square' });
    });

    it('moves the pawn, records the move and passes the turn', () => {
      const start = initialState(0);
      const next = play(start, 0, pawn(67));
      expect(next.pawns).toEqual([67, 4]);
      expect(next.turn).toBe(1);
      expect(next.last).toEqual(pawn(67));
      expect(start.pawns).toEqual([76, 4]);
    });
  });

  describe('walls', () => {
    const center = anchor(4, 4);

    it('places walls on every edge anchor of an empty board', () => {
      for (const at of [0, 7, 56, 63]) {
        expect(canPlaceWall(initialState(0), 0, 'h', at)).toBe(true);
        expect(canPlaceWall(initialState(0), 0, 'v', at)).toBe(true);
      }
    });

    it('rejects anchors off the board', () => {
      for (const at of [-1, 64, 1.5]) {
        expect(wallError(initialState(0), 0, 'h', at)).toBe('invalid_anchor');
      }
    });

    it('rejects duplicates, crossings and overlaps of a horizontal wall', () => {
      const state = position({ walls: { h: [center], v: [] } });
      expect(wallError(state, 0, 'h', center)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'v', center)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'h', center - 1)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'h', center + 1)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'h', center - 2)).toBeNull();
      expect(wallError(state, 0, 'h', center + 2)).toBeNull();
      expect(wallError(state, 0, 'v', center - 8)).toBeNull();
      expect(wallError(state, 0, 'v', center + 8)).toBeNull();
    });

    it('rejects duplicates, crossings and overlaps of a vertical wall', () => {
      const state = position({ walls: { h: [], v: [center] } });
      expect(wallError(state, 0, 'v', center)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'h', center)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'v', center - 8)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'v', center + 8)).toBe('wall_overlaps');
      expect(wallError(state, 0, 'v', center - 16)).toBeNull();
      expect(wallError(state, 0, 'h', center - 1)).toBeNull();
      expect(wallError(state, 0, 'h', center + 1)).toBeNull();
    });

    it('does not wrap overlaps across rows', () => {
      // The last anchor of row 4 and the first of row 5 are not neighbours.
      const state = position({ walls: { h: [anchor(4, 7)], v: [] } });
      expect(wallError(state, 0, 'h', anchor(5, 0))).toBeNull();
    });

    it("rejects a wall that closes the other player's last path", () => {
      // Seat 1 in the top-left corner with a wall under squares 0 and 1.
      const state = position({ pawns: [76, 0], walls: { h: [anchor(0, 0)], v: [] } });
      expect(wallError(state, 0, 'v', anchor(0, 1))).toBe('wall_blocks_path');
      expect(applyMove(state, 0, v(anchor(0, 1)))).toEqual({
        ok: false,
        reason: 'wall_blocks_path',
      });
    });

    it("rejects a wall that closes the placing player's own last path", () => {
      // Seat 0 in the bottom-right corner with a wall over squares 79 and 80.
      const state = position({ pawns: [80, 4], walls: { h: [anchor(7, 7)], v: [] } });
      expect(wallError(state, 0, 'v', anchor(7, 6))).toBe('wall_blocks_path');
      // Seat 1 is checked for seat 0's path too.
      expect(wallError(state, 1, 'v', anchor(7, 6))).toBe('wall_blocks_path');
    });

    it('rejects walls when the player has none left, but still allows pawn moves', () => {
      const state = position({ wallsLeft: [0, 10] });
      expect(applyMove(state, 0, h(0))).toEqual({ ok: false, reason: 'no_walls_left' });
      expect(legalMoves(state)).toEqual([pawn(67), pawn(75), pawn(77)]);
      expect(applyMove(state, 0, pawn(67)).ok).toBe(true);
    });

    it('places the wall, keeps the lists sorted and counts it', () => {
      const start = initialState(0);
      const first = play(start, 0, h(10));
      const second = play(first, 1, h(2));
      const third = play(second, 0, v(40));
      expect(third.walls).toEqual({ h: [2, 10], v: [40] });
      expect(third.wallsLeft).toEqual([8, 9]);
      expect(third.last).toEqual(v(40));
      expect(third.turn).toBe(1);
      expect(start.walls).toEqual({ h: [], v: [] });
      expect(start.wallsLeft).toEqual([10, 10]);
    });
  });

  describe('turns and the end of the game', () => {
    it('rejects a move out of turn', () => {
      expect(applyMove(initialState(0), 1, pawn(13))).toEqual({
        ok: false,
        reason: 'not_your_turn',
      });
      expect(applyMove(initialState(1), 0, h(0))).toEqual({ ok: false, reason: 'not_your_turn' });
    });

    it('seat 0 wins on the top row', () => {
      const state = play(position({ pawns: [13, 40] }), 0, pawn(4));
      expect(outcome(state)).toEqual({ winner: 0 });
      expect(legalMoves(state)).toEqual([]);
      expect(applyMove(state, 1, pawn(31))).toEqual({ ok: false, reason: 'finished' });
    });

    it('seat 1 wins on the bottom row', () => {
      const state = play(position({ pawns: [40, square(7, 4)], turn: 1 }), 1, pawn(76));
      expect(outcome(state)).toEqual({ winner: 1 });
      expect(applyMove(state, 0, pawn(31))).toEqual({ ok: false, reason: 'finished' });
    });
  });
});
