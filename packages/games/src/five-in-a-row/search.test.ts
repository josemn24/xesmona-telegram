import { describe, expect, it } from 'vitest';
import { outcome } from './engine';
import { at, play, position, seeded } from './fixtures';
import { HARD_MIN_DEPTH, searchMove } from './search';

/** The cell at a fixed depth, so results don't depend on the machine's speed. */
const search = (state: Parameters<typeof searchMove>[0], maxDepth: number, seed = 1) =>
  searchMove(state, { maxDepth, rng: seeded(seed) });

describe('five in a row Hard search', () => {
  // A three down and a three across, each closed at one end, that meet on (5, 5).
  const cross = [
    [2, 5],
    [3, 5],
    [4, 5],
    [5, 2],
    [5, 3],
    [5, 4],
  ] as const;
  const ends = [
    [1, 5],
    [5, 1],
    [9, 0],
    [9, 10],
    [0, 0],
    [0, 10],
  ] as const;

  it('makes two fours at once, and wins', () => {
    let state = position(cross, ends);
    expect(search(state, 2)).toBe(at(5, 5));
    for (let i = 0; i < 3; i++) state = play(state, search(state, 2));
    expect(outcome(state)).toMatchObject({ winner: 0 });
  });

  it('sees the other player’s two fours coming', () => {
    // Playing anywhere else lets them play (5, 5).
    const state = position(ends, [...cross]);
    const cell = search(state, 4);
    const after = play(state, cell);
    // The rows need these cells: taking one of them breaks the double threat.
    expect([at(5, 5), at(6, 5), at(5, 6)]).toContain(cell);
    expect(outcome(after)).toBeNull();
  });

  it('wins from an open three when it is its turn', () => {
    let state = position(
      [
        [5, 4],
        [5, 5],
        [5, 6],
      ],
      [
        [0, 0],
        [10, 10],
        [0, 10],
      ],
    );
    for (let i = 0; i < 3; i++) state = play(state, search(state, 3));
    expect(outcome(state)).toMatchObject({ winner: 0 });
  });

  it('finishes the shallowest depths when the time is up, and nothing deeper', () => {
    const state = position(
      [
        [5, 5],
        [4, 4],
        [6, 5],
        [3, 6],
      ],
      [
        [5, 6],
        [4, 5],
        [6, 6],
        [7, 4],
      ],
    );
    const late = searchMove(state, { maxDepth: 20, deadline: 0, now: () => 1, rng: seeded(1) });
    expect(late).toBe(search(state, HARD_MIN_DEPTH));
  });

  it('gives a legal cell when the time runs out in the middle of a depth', () => {
    const state = position(
      [
        [5, 5],
        [4, 4],
        [6, 5],
      ],
      [
        [5, 6],
        [4, 5],
        [6, 6],
      ],
    );
    for (const deadline of [1, 2, 3, 5, 8]) {
      let looks = 0;
      const cell = searchMove(state, { maxDepth: 20, deadline, now: () => looks++ });
      expect(() => play(state, cell)).not.toThrow();
    }
  });
});
