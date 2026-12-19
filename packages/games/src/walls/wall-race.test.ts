import { describe, expect, it } from 'vitest';
import type { State } from './engine';
import { WALL_RACE_VARIANT, wallRace } from './index';

const { board, rules, notation } = WALL_RACE_VARIANT;

const state = (fields: Partial<State> = {}): State => ({ ...rules.initialState(0), ...fields });

describe('wall race', () => {
  it('starts both pawns on the bottom row of a 9×11 board', () => {
    expect(wallRace.type).toBe('wall-race');
    expect([board.columns, board.rows, board.squares, board.anchorCount]).toEqual([9, 11, 99, 80]);
    const start = rules.initialState(1);
    expect(start.pawns).toEqual([92, 96]);
    expect(start.wallsLeft).toEqual([12, 12]);
    expect(start.turn).toBe(1);
    expect(start.pawns.map(notation.squareName)).toEqual(['c1', 'g1']);
    expect(notation.squareName(4)).toBe('e11');
    expect(notation.toNotation({ kind: 'wall', orientation: 'h', at: 72 })).toBe('ha2');
  });

  it('wins on the top row for either seat', () => {
    expect(rules.outcome(rules.initialState(0))).toBeNull();
    const seat0 = rules.applyMove(state({ pawns: [11, 96] }), 0, { kind: 'pawn', to: 2 });
    expect(seat0.ok && rules.outcome(seat0.state)).toEqual({ winner: 0 });
    const seat1 = rules.applyMove(state({ pawns: [92, 15], turn: 1 }), 1, {
      kind: 'pawn',
      to: 6,
    });
    expect(seat1.ok && rules.outcome(seat1.state)).toEqual({ winner: 1 });
  });

  it('jumps two rows over a pawn right ahead', () => {
    // Seat 1 on c2, right in front of seat 0 on c1: seat 0 lands on c3.
    expect(rules.pawnTargets(state({ pawns: [92, 83] }), 0)).toEqual([74, 91, 93]);
  });

  it('refuses a wall that closes the top row off for either pawn, whoever places it', () => {
    // Seat 0 in the bottom-left corner, walled in on the right; a wall above closes the pocket.
    const pocket = state({ pawns: [90, 96], walls: { h: [], v: [72] }, wallsLeft: [9, 10] });
    expect(rules.wallError(pocket, 0, 'h', 64)).toBe('wall_blocks_path');
    expect(rules.wallError(pocket, 1, 'h', 64)).toBe('wall_blocks_path');
    expect(rules.wallError(pocket, 1, 'h', 65)).toBeNull();
  });

  it('checks overlaps with the anchor rows of the bigger board', () => {
    const walled = state({ walls: { h: [], v: [71] }, wallsLeft: [9, 10] });
    // v71 is at anchor row 8, column 7: v79 below it overlaps, v63 above it overlaps too.
    expect(rules.wallError(walled, 0, 'v', 79)).toBe('wall_overlaps');
    expect(rules.wallError(walled, 0, 'v', 63)).toBe('wall_overlaps');
    expect(rules.wallError(walled, 0, 'v', 55)).toBeNull();
    expect(rules.wallError(walled, 0, 'h', 80)).toBe('invalid_anchor');
  });

  it('gives each player 12 walls: the 12th is placed, a 13th is refused', () => {
    const lastWall = state({ wallsLeft: [1, 12] });
    const placed = rules.applyMove(lastWall, 0, { kind: 'wall', orientation: 'h', at: 0 });
    expect(placed.ok && placed.state.wallsLeft).toEqual([0, 12]);
    const none = state({ wallsLeft: [0, 12] });
    expect(rules.wallError(none, 0, 'h', 0)).toBe('no_walls_left');
    expect(rules.legalMoves(none).every((move) => move.kind === 'pawn')).toBe(true);
  });

  it('parses moves within the bigger board', () => {
    expect(wallRace.parseMove({ to: 98 })).toEqual({ kind: 'pawn', to: 98 });
    expect(wallRace.parseMove({ to: 99 })).toBeUndefined();
    expect(wallRace.parseMove({ h: 79 })).toEqual({ kind: 'wall', orientation: 'h', at: 79 });
    expect(wallRace.parseMove({ v: 80 })).toBeUndefined();
  });

  it('lists exactly the moves applyMove accepts at the start', () => {
    const start = rules.initialState(0);
    const legal = rules.legalMoves(start);
    expect(legal.filter((move) => move.kind === 'pawn')).toEqual([
      { kind: 'pawn', to: 83 },
      { kind: 'pawn', to: 91 },
      { kind: 'pawn', to: 93 },
    ]);
    // Every wall fits on an empty board: 80 anchors, both orientations.
    expect(legal.filter((move) => move.kind === 'wall')).toHaveLength(160);
    for (const move of legal) expect(rules.applyMove(start, 0, move).ok).toBe(true);
  });
});
