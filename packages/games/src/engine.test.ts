import { describe, expect, it } from 'vitest';
import { LINES_OF_BOX, applyMove } from './dots-and-boxes/engine';
import { dotsAndBoxes } from './dots-and-boxes/index';
import { initialState as capsState } from './caps/engine';
import { isPublic as capsIsPublic } from './caps/view';
import { awaitingSeats, statePublic, type Outcome, type Seat } from './engine';

describe('awaitingSeats', () => {
  const engine = (result: Outcome) => ({ outcome: () => result });

  it('waits on the seat to move while the game runs', () => {
    expect(awaitingSeats(engine(null), { turn: 1 as Seat })).toEqual([1]);
  });

  it('waits on nobody once the game ends', () => {
    expect(awaitingSeats(engine({ winner: 0 }), { turn: 1 as Seat })).toEqual([]);
    expect(awaitingSeats(engine('draw'), { turn: 0 as Seat })).toEqual([]);
  });

  it("uses the engine's own awaiting when it has one", () => {
    const own = { outcome: () => null, awaiting: () => [0, 1] as Seat[] };
    expect(awaitingSeats(own, { turn: 0 as Seat })).toEqual([0, 1]);
  });

  it('keeps waiting on the player who closed a box (extra turn)', () => {
    const [top, bottom, left, right] = LINES_OF_BOX[0] as [number, number, number, number];
    let state = dotsAndBoxes.initialState(0);
    for (const line of [top, bottom, left, right]) {
      const result = applyMove(state, state.turn, line);
      if (!result.ok) throw new Error(result.reason);
      state = result.state;
    }
    // Seat 1 drew the fourth side and plays again.
    expect(awaitingSeats(dotsAndBoxes, state)).toEqual([1]);
  });
});

describe('statePublic', () => {
  const state = { turn: 0 as Seat };

  it('is false for an engine without isPublic', () => {
    expect(statePublic({}, state)).toBe(false);
  });

  it("is the engine's isPublic otherwise", () => {
    expect(statePublic({ isPublic: () => true }, state)).toBe(true);
    expect(statePublic({ isPublic: () => false }, state)).toBe(false);
  });

  it("follows Cap Football's setup: hidden until both formations are in (ADR 0023)", () => {
    const engine = { isPublic: capsIsPublic };
    expect(statePublic(engine, capsState(0, undefined, 1, true))).toBe(false);
    expect(statePublic(engine, capsState(0, undefined, 1))).toBe(true);
  });
});
