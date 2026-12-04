import { describe, expect, it } from 'vitest';
import type { State } from './engine';
import { WALL_RACE_VARIANT, wallRace } from './index';

const { board, rules, notation } = WALL_RACE_VARIANT;

const state = (fields: Partial<State> = {}): State => ({ ...rules.initialState(0), ...fields });

describe('wall race', () => {
  it('starts both pawns on the bottom row of a 9×13 board', () => {
    expect(wallRace.type).toBe('wall-race');
    expect([board.columns, board.rows, board.squares, board.anchorCount]).toEqual([9, 13, 117, 96]);
    const start = rules.initialState(1);
    expect(start.pawns).toEqual([110, 114]);
    expect(start.wallsLeft).toEqual([10, 10]);
    expect(start.turn).toBe(1);
    expect(start.pawns.map(notation.squareName)).toEqual(['c1', 'g1']);
    expect(notation.squareName(4)).toBe('e13');
    expect(notation.toNotation({ kind: 'wall', orientation: 'h', at: 88 })).toBe('ha2');
  });

  it('wins on the top row for either seat', () => {
    expect(rules.outcome(rules.initialState(0))).toBeNull();
    const seat0 = rules.applyMove(state({ pawns: [11, 114] }), 0, { kind: 'pawn', to: 2 });
    expect(seat0.ok && rules.outcome(seat0.state)).toEqual({ winner: 0 });
    const seat1 = rules.applyMove(state({ pawns: [110, 15], turn: 1 }), 1, {
      kind: 'pawn',
      to: 6,
    });
    expect(seat1.ok && rules.outcome(seat1.state)).toEqual({ winner: 1 });
  });

  it('jumps two rows over a pawn right ahead', () => {
    // Seat 1 on c2, right in front of seat 0 on c1: seat 0 lands on c3.
    expect(rules.pawnTargets(state({ pawns: [110, 101] }), 0)).toEqual([92, 109, 111]);
  });

  it('refuses a wall that closes the top row off for either pawn, whoever places it', () => {
    // Seat 0 in the bottom-left corner, walled in on the right; a wall above closes the pocket.
    const pocket = state({ pawns: [108, 114], walls: { h: [], v: [88] }, wallsLeft: [9, 10] });
    expect(rules.wallError(pocket, 0, 'h', 80)).toBe('wall_blocks_path');
    expect(rules.wallError(pocket, 1, 'h', 80)).toBe('wall_blocks_path');
    expect(rules.wallError(pocket, 1, 'h', 81)).toBeNull();
  });

  it('checks overlaps with the anchor rows of the bigger board', () => {
    const walled = state({ walls: { h: [], v: [87] }, wallsLeft: [9, 10] });
    // v87 is at anchor row 10, column 7: v95 below it overlaps, v79 above it overlaps too.
    expect(rules.wallError(walled, 0, 'v', 95)).toBe('wall_overlaps');
    expect(rules.wallError(walled, 0, 'v', 79)).toBe('wall_overlaps');
    expect(rules.wallError(walled, 0, 'v', 71)).toBeNull();
    expect(rules.wallError(walled, 0, 'h', 96)).toBe('invalid_anchor');
  });

  it('parses moves within the bigger board', () => {
    expect(wallRace.parseMove({ to: 116 })).toEqual({ kind: 'pawn', to: 116 });
    expect(wallRace.parseMove({ to: 117 })).toBeUndefined();
    expect(wallRace.parseMove({ h: 95 })).toEqual({ kind: 'wall', orientation: 'h', at: 95 });
    expect(wallRace.parseMove({ v: 96 })).toBeUndefined();
  });

  it('lists exactly the moves applyMove accepts at the start', () => {
    const start = rules.initialState(0);
    const legal = rules.legalMoves(start);
    expect(legal.filter((move) => move.kind === 'pawn')).toEqual([
      { kind: 'pawn', to: 101 },
      { kind: 'pawn', to: 109 },
      { kind: 'pawn', to: 111 },
    ]);
    // Every wall fits on an empty board: 96 anchors, both orientations.
    expect(legal.filter((move) => move.kind === 'wall')).toHaveLength(192);
    for (const move of legal) expect(rules.applyMove(start, 0, move).ok).toBe(true);
  });
});
