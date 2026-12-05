import { describe, expect, it } from 'vitest';
import {
  BOXES_OF_LINE,
  BOX_COUNT,
  LINES_OF_BOX,
  LINE_COUNT,
  applyMove,
  horizontalLine,
  initialState,
  legalMoves,
  outcome,
  score,
  verticalLine,
  type Seat,
  type State,
} from './engine';
import { dotsAndBoxes } from './index';

/** Plays moves for whoever's turn it is, failing on any illegal one. */
function playAll(lines: number[], starting: Seat = 0): State {
  return lines.reduce((state, line) => {
    const result = applyMove(state, state.turn, line);
    if (!result.ok) throw new Error(`${line}: ${result.reason}`);
    return result.state;
  }, initialState(starting));
}

/** The four sides of the top-left box, top first. */
const [TOP, BOTTOM, LEFT, RIGHT] = LINES_OF_BOX[0] as [number, number, number, number];

describe('dots and boxes engine', () => {
  it('has 31 lines and 12 boxes on 4×5 dots', () => {
    expect(LINE_COUNT).toBe(31);
    expect(BOX_COUNT).toBe(12);
    expect(new Set(LINES_OF_BOX.flat()).size).toBe(LINE_COUNT);
    // Edge lines border one box, inner lines two.
    expect(BOXES_OF_LINE[horizontalLine(0, 0)]).toEqual([0]);
    expect(BOXES_OF_LINE[horizontalLine(1, 0)]).toEqual([0, 3]);
    expect(BOXES_OF_LINE[verticalLine(0, 1)]).toEqual([0, 1]);
    expect(BOXES_OF_LINE[verticalLine(3, 3)]).toEqual([11]);
  });

  it('starts empty with the given seat to move', () => {
    const state = initialState(1);
    expect(state.turn).toBe(1);
    expect(legalMoves(state)).toHaveLength(31);
    expect(score(state)).toEqual([0, 0]);
  });

  it('passes the turn when no box is completed, and never mutates the input', () => {
    const start = initialState(0);
    const result = applyMove(start, 0, TOP);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.lines[TOP]).toBe(true);
    expect(result.state.turn).toBe(1);
    expect(start.lines[TOP]).toBe(false);
  });

  it('gives a completed box to the player, who moves again', () => {
    const state = playAll([TOP, BOTTOM, LEFT, RIGHT]);
    // Seat 1 drew the fourth side (turns: 0, 1, 0, 1).
    expect(state.boxes[0]).toBe(1);
    expect(state.turn).toBe(1);
    expect(score(state)).toEqual([0, 1]);
  });

  it('gives two boxes for one line that closes both', () => {
    // Boxes 0 and 1 share their middle line; draw every other side first.
    const sides = [...(LINES_OF_BOX[0] ?? []), ...(LINES_OF_BOX[1] ?? [])];
    const middle = verticalLine(0, 1);
    const others = [...new Set(sides)].filter((line) => line !== middle);
    const state = playAll([...others, middle]);
    const mover = others.length % 2 === 0 ? 0 : 1;
    expect(state.boxes[0]).toBe(mover);
    expect(state.boxes[1]).toBe(mover);
    expect(state.turn).toBe(mover);
  });

  it('rejects wrong turn, taken and invalid lines', () => {
    const state = playAll([TOP]);
    expect(applyMove(state, 0, LEFT)).toEqual({ ok: false, reason: 'not_your_turn' });
    expect(applyMove(state, 1, TOP)).toEqual({ ok: false, reason: 'taken' });
    expect(applyMove(state, 1, 31)).toEqual({ ok: false, reason: 'invalid_line' });
    expect(applyMove(state, 1, 1.5)).toEqual({ ok: false, reason: 'invalid_line' });
  });

  it('ends when every box is taken: more boxes wins, 6–6 is a draw', () => {
    const boxes = (owners: string) => [...owners].map((c) => (c === '0' ? 0 : 1) as Seat);
    const full = Array<boolean>(LINE_COUNT).fill(true);
    expect(outcome({ lines: full, boxes: boxes('000000111111'), turn: 0 })).toBe('draw');
    expect(outcome({ lines: full, boxes: boxes('000000011111'), turn: 0 })).toEqual({ winner: 0 });
    expect(outcome({ lines: full, boxes: boxes('100000111111'), turn: 0 })).toEqual({ winner: 1 });
    expect(outcome(playAll([TOP]))).toBeNull();
  });

  it('refuses moves once the game is over', () => {
    const state = playAll([...Array(LINE_COUNT).keys()]);
    expect(outcome(state)).not.toBeNull();
    expect(legalMoves(state)).toEqual([]);
    expect(applyMove(state, state.turn, 0)).toEqual({ ok: false, reason: 'finished' });
  });

  it('parses and encodes moves as { line }', () => {
    expect(dotsAndBoxes.parseMove({ line: 30 })).toBe(30);
    expect(dotsAndBoxes.parseMove({ line: 31 })).toBeUndefined();
    expect(dotsAndBoxes.parseMove({ line: -1 })).toBeUndefined();
    expect(dotsAndBoxes.parseMove({ cell: 3 })).toBeUndefined();
    expect(dotsAndBoxes.encodeMove(7)).toEqual({ line: 7 });
  });
});
