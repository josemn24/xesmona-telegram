// Shared by the bot's tests.
import type { Seat } from '../engine';
import { applyMove, cellAt, initialState, type State } from './engine';

/** Small seeded random source (mulberry32), so every run plays the same games. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function play(state: State, cell: number): State {
  const result = applyMove(state, state.turn, cell);
  if (!result.ok) throw new Error(`${cell}: ${result.reason}`);
  return result.state;
}

export const at = (row: number, column: number): number => cellAt(row, column)!;

/** The position with these stones, given as [row, column], and the next one for seat `turn`. */
export function position(
  mine: readonly (readonly [number, number])[],
  theirs: readonly (readonly [number, number])[],
  turn: Seat = 0,
): State {
  // The one to move is Black with as many stones each, White with one less.
  const extra = theirs.length - mine.length;
  if (extra !== 0 && extra !== 1) throw new Error('Not a position of a game');
  const [first, second] = extra === 0 ? [mine, theirs] : [theirs, mine];
  const black: Seat = extra === 0 ? turn : turn === 0 ? 1 : 0;
  return first.reduce((state, stone, i) => {
    const next = play(state, at(...stone));
    const answer = second[i];
    return answer ? play(next, at(...answer)) : next;
  }, initialState(black));
}
