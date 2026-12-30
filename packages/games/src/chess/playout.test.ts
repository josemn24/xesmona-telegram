// Whole random games, against one chess.js board that keeps its history: our engine rebuilds its
// own from the saved state at every move, and both must agree on everything.
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { pick } from '../engine';
import { applyMove, ending, initialState, legalMoves, type State } from './engine';

/** Small seeded random source (mulberry32), so every run plays the same games. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Enough for draws and mates; more only take longer. */
const GAMES = 8;

describe('random chess games', () => {
  it('end, and agree with a board that remembers the game', () => {
    const reasons = new Set<string>();
    for (let seed = 1; seed <= GAMES; seed++) {
      const rng = seeded(seed);
      const reference = new Chess();
      let state: State = initialState(seed % 2 === 0 ? 0 : 1);
      let end = ending(state);
      while (!end) {
        const move = pick(legalMoves(state), rng);
        const before = JSON.stringify(state);
        const result = applyMove(state, state.turn, move);
        if (!result.ok) throw new Error(result.reason);
        expect(JSON.stringify(state)).toBe(before);
        state = JSON.parse(JSON.stringify(result.state)) as State;
        reference.move(move);
        end = ending(state);
        expect(state.fen).toBe(reference.fen());
        expect(state.positions.length).toBeLessThanOrEqual(101);
        expect(end !== null).toBe(reference.isGameOver());
      }
      expect(end.reason === 'checkmate').toBe(reference.isCheckmate());
      expect(legalMoves(state)).toEqual([]);
      reasons.add(end.reason);
    }
    expect(reasons.size).toBeGreaterThan(1);
  }, 60_000);
});
