// Seeded matches for the tests and the recorded shots.
import { applyMove, initialState, outcome, roundedShot, type State } from './engine';
import { HOLES } from './holes';
import { teeFor } from './physics';

export function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Places to go through on each hole, from the tee: straight at the hole there is always something. */
const ROUTES = [
  [{ x: 110, y: 480 }],
  [
    { x: 480, y: 560 },
    { x: 130, y: 330 },
  ],
  [{ x: 100, y: 400 }],
];

/** Every state of a match in which both players shoot more or less at the hole or at each other. */
export function playMatch(seed: number): State[] {
  const next = random(seed);
  const states = [initialState(seed % 2 === 0 ? 0 : 1)];
  for (;;) {
    const state = states.at(-1)!;
    if (outcome(state)) return states;
    const hole = HOLES[state.hole]!;
    const rival = state.caps[state.turn === 0 ? 1 : 0];
    const from = state.caps[state.turn] ?? teeFor(hole, rival);
    const to =
      rival && next() < 0.25
        ? rival
        : (ROUTES[state.hole]!.find((p) => from.y > p.y + 40) ?? hole.cup);
    const x = to.x - from.x + (next() - 0.5) * 120,
      y = to.y - from.y + (next() - 0.5) * 60;
    const length = Math.max(1, Math.sqrt(x * x + y * y));
    // About as strong as the way is long, so that some shots stop at the hole.
    const power = Math.min(1000, (250 + 0.75 * length) * (0.7 + 0.8 * next())) / length;
    const result = applyMove(state, state.turn, roundedShot(x * power, y * power));
    if (!result.ok) throw new Error(result.reason);
    states.push(result.state);
  }
}
