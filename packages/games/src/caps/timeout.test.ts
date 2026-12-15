// Cap Football's competitive rules (ADR 0024): a timeout is a goal for the other seat, and the
// next clock waits for the replay of what was saved.
import { describe, expect, it } from 'vitest';
import { examples } from './fixtures';
import {
  caps,
  celebrationMs,
  clockDelayMs,
  HZ,
  initialState,
  isTimeout,
  KICKOFF_MAX_SHOT,
  maxShot,
  outcome,
  replayMs,
  resetMs,
  simulate,
  timeout,
  type State,
} from './index';

/** A round in play, Balanced against Balanced, seat 0 to kick off. */
const start = () => initialState(0, undefined, 12345);

function shoot(state: State, cap = 1, dx = 0, dy = -300): State {
  const result = caps.applyMove(state, state.turn, { cap, dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function timedOut(state: State): State {
  const result = timeout(state, state.turn);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('a timeout', () => {
  it('gives the other seat a goal and the kick-off to the seat that ran out', () => {
    const state = shoot(start());
    expect(state.turn).toBe(1);
    const next = timedOut(state);
    expect(next.score).toEqual([1, 0]);
    expect(next.timeouts).toEqual([1, 0]);
    expect(next.turn).toBe(1);
    expect(next.shots).toBe(state.shots);
    expect(next.isKickoff).toBe(true);
    expect(maxShot(next)).toBe(KICKOFF_MAX_SHOT);
    expect(next.last).toEqual({
      seat: 1,
      timeout: true,
      before: { caps: state.caps, ball: state.ball },
    });
    expect(isTimeout(next.last)).toBe(true);
    expect(isTimeout(state.last)).toBe(false);
  });

  it('restarts from the next kick-off formation, as after a goal', () => {
    const { before, shot } = examples.find((e) => e.name === 'goal')!;
    const state: State = { ...start(), ...before, isKickoff: false, shots: 1 };
    const goal = caps.applyMove(state, 0, shot);
    if (!goal.ok) throw new Error(goal.reason);
    expect(goal.state.score).toEqual([1, 0]);
    const next = timedOut(state);
    expect(next.formationSeed).not.toBe(state.formationSeed);
    expect(next.formationSeed).toBe(goal.state.formationSeed);
    expect(next.caps).toEqual(goal.state.caps);
    expect(next.ball).toEqual(goal.state.ball);
  });

  it('ends the match when it is the second goal', () => {
    // Seat 1 runs out, kicks off, and runs out again.
    const once = timedOut(shoot(start()));
    const twice = timedOut(once);
    expect(twice.score).toEqual([2, 0]);
    expect(twice.timeouts).toEqual([2, 0]);
    expect(outcome(twice)).toEqual({ winner: 0 });
    expect(timeout(twice, twice.turn)).toEqual({ ok: false, reason: 'finished' });
  });

  it('refuses the setup and a seat that is not to shoot', () => {
    const setup = caps.initialState(0);
    expect(timeout(setup, 0)).toEqual({ ok: false, reason: 'not_ready' });
    const state = start();
    expect(timeout(state, 1)).toEqual({ ok: false, reason: 'not_your_turn' });
  });

  it('counts from zero in a state saved before timeouts existed', () => {
    const old = shoot(start());
    delete old.timeouts;
    expect(timedOut(old).timeouts).toEqual([1, 0]);
  });

  it('is never a move a client can send', () => {
    expect(caps.parseMove({ timeout: true })).toBeUndefined();
    expect(caps.parseMove({ seat: 1, timeout: true, before: start() })).toBeUndefined();
  });
});

describe('the clock delay', () => {
  it("is a shot's steps, plus the celebration and the walk back after a goal", () => {
    for (const { name, before, shot } of examples) {
      const { steps, goal } = simulate(before, shot);
      const ms = (steps * 1000) / HZ + (goal === null ? 0 : celebrationMs + resetMs);
      expect(replayMs({ ...shot, before }), name).toBe(ms);
    }
  });

  it('is the notice and the walk back after a timeout', () => {
    const next = timedOut(shoot(start()));
    expect(clockDelayMs(next)).toBe(celebrationMs + resetMs);
  });

  it('rounds the replay up to whole milliseconds', () => {
    const state = shoot(start());
    const delay = clockDelayMs(state);
    expect(Number.isInteger(delay)).toBe(true);
    expect(delay).toBeGreaterThanOrEqual(replayMs(state.last!));
    expect(delay - replayMs(state.last!)).toBeLessThan(1);
    expect(caps.clockDelayMs(state)).toBe(delay);
  });

  it('is zero with nothing to replay or once the match is over', () => {
    expect(clockDelayMs(start())).toBe(0);
    expect(clockDelayMs(caps.initialState(0))).toBe(0);
    const over = timedOut(timedOut(shoot(start())));
    expect(clockDelayMs(over)).toBe(0);
  });

  it('stays under the 15 s the database accepts', () => {
    const longest = Math.max(...examples.map(({ before, shot }) => replayMs({ ...shot, before })));
    expect(longest).toBeLessThan(15_000);
    // The step cap bounds any shot: 10 s, plus a goal's celebration and walk back.
    expect(10_000 + celebrationMs + resetMs).toBeLessThan(15_000);
  });
});
