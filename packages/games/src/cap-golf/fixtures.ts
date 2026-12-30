// Seeded matches and boards for the tests and the recorded shots.
import { applyMove, holeOf, initialState, outcome, roundedShot, type State } from './engine';
import { HOLES } from './holes';
import { ballOf, type Pieces } from './physics';

/** The matches whose shots are recorded in `golden.json`: a seed and a hole. */
export const GOLDEN_MATCHES = [
  [1, 0],
  [2, 0],
  [3, 0],
  [4, 1],
  [5, 2],
  [6, 3],
  [7, 4],
  [8, 5],
] as const;

export function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** On the first hole, a cap that holes its own ball with 500 straight up, for either seat. */
export function ready(seat: 0 | 1): Pieces {
  const { x, y } = HOLES[0]!.cup;
  const cap = { x, y: y + 160 },
    ball = { x, y: y + 100 };
  const far = { x: 500, y: 900 },
    farBall = { x: 500, y: 700 };
  return seat === 0 ? [cap, far, ball, farBall] : [far, cap, farBall, ball];
}

/** Every state of a match in which both players shoot more or less at their ball, or at the other's. */
export function playMatch(seed: number, hole = 0): State[] {
  const next = random(seed);
  const states = [initialState(seed % 2 === 0 ? 0 : 1, hole)];
  for (;;) {
    const state = states.at(-1)!;
    if (outcome(state)) return states;
    const { pieces, turn } = state;
    const cap = pieces[turn];
    const own = next() < 0.75 ? turn : turn === 0 ? 1 : 0;
    const ball = pieces[ballOf(own)] ?? holeOf(state).cup;
    const x = ball.x - cap.x + (next() - 0.5) * 50,
      y = ball.y - cap.y + (next() - 0.5) * 50;
    const k = (200 + 800 * next()) / Math.max(1, Math.sqrt(x * x + y * y));
    const result = applyMove(state, turn, roundedShot(x * k, y * k));
    if (!result.ok) throw new Error(result.reason);
    states.push(result.state);
  }
}
