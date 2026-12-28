// Seeded matches for the tests and the recorded shots.
import { applyMove, initialState, outcome, roundedShot, team, type State } from './engine';
import type { Point } from './physics';

export function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Every state of a match in which both players shoot hard and more or less at a rival cap. */
export function playMatch(seed: number): State[] {
  const next = random(seed);
  const states = [initialState(seed % 2 === 0 ? 0 : 1, seed)];
  for (;;) {
    const state = states.at(-1)!;
    if (outcome(state)) return states;
    const pick = <T>(items: T[]) => items[Math.floor(next() * items.length)]!;
    const own = team(state.caps, state.turn);
    const cap = pick(own.flatMap((p, i) => (p ? [i] : [])));
    const from = own[cap]!;
    const to: Point = pick(team(state.caps, state.turn === 0 ? 1 : 0).filter((p) => p !== null));
    const x = to.x - from.x + (next() - 0.5) * 80,
      y = to.y - from.y + (next() - 0.5) * 80;
    const power = (300 + 700 * next()) / Math.sqrt(x * x + y * y);
    const result = applyMove(state, state.turn, roundedShot(cap, x * power, y * power));
    if (!result.ok) throw new Error(result.reason);
    states.push(result.state);
  }
}
