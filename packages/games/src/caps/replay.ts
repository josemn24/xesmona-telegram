// How long a saved shot or timeout takes to watch, shared by the server, which waits that long
// before starting the next clock in a competitive game (ADR 0024), and the Mini App, which plays
// it. Both read the constants here, so the clock starts when the replay ends.
import { isTimeout, outcome, type State } from './engine';
import { DEFAULTS, HZ, simulate, type Tuning } from './physics';

/** The goal celebration, and the timeout notice, on the pitch. */
export const celebrationMs = 1500;
/** The pieces walking back to the kick-off formation after a goal or a timeout. */
export const resetMs = 360;

/**
 * The replay of `last` in milliseconds, as the Mini App plays it to two players: the shot's
 * fixed steps, then the celebration and the walk back after a goal; the notice and the walk back
 * after a timeout. Not rounded.
 */
export function replayMs(last: NonNullable<State['last']>, tuning: Tuning = DEFAULTS): number {
  if (isTimeout(last)) return celebrationMs + resetMs;
  const { steps, goal } = simulate(last.before, last, tuning);
  return (steps * 1000) / HZ + (goal === null ? 0 : celebrationMs + resetMs);
}

/**
 * `GameEngine.clockDelayMs`: how long the next clock waits after `state` is saved, rounded up so
 * it never starts before the replay ends. 0 with nothing to replay, and when the match is over,
 * since no clock follows.
 */
export function clockDelayMs(state: State): number {
  if (state.last === null || outcome(state)) return 0;
  return Math.ceil(replayMs(state.last));
}
