import { describe, expect, it } from 'vitest';
import {
  CAP,
  HOLES,
  RECENT,
  SHOT_LIMIT,
  applyMove,
  canRest,
  capGolf,
  initialState,
  legalMoves,
  outcome,
  roundedShot,
  simulate,
  starterOf,
  totalOf,
  type State,
} from '.';
import { playMatch } from './fixtures';

function play(state: State, dx: number, dy: number): State {
  const result = applyMove(state, state.turn, { dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
const at = (fields: Partial<State>): State => ({ ...initialState(0), ...fields });
/** On the first hole, straight below the hole: 500 up holes it, 32 across doesn't. */
const near = { x: 430, y: 350 };
const far = { x: 100, y: 800 };
const holed = (state: State) => play(state, 0, -500);
const nudge = (state: State) => play(state, 32, 0);

describe('a move', () => {
  it('starts from the tee, counts the shot, passes the turn and keeps the replay', () => {
    const start = initialState(1);
    expect(start).toMatchObject({ turn: 1, caps: [null, null], shots: 0 });
    const next = play(start, 0, -300);
    expect(next).toMatchObject({
      turn: 0,
      shots: 1,
      hole: 0,
      strokes: [
        [0, 0, 0],
        [1, 0, 0],
      ],
    });
    expect(next.caps[0]).toBeNull();
    expect(next.caps[1]!.x).toBe(HOLES[0]!.tee.x);
    expect(next.recent).toEqual([{ seat: 1, dx: 0, dy: -300, hole: 0, before: [null, null] }]);
  });
  it('starts beside the tee if the other cap is still there', () => {
    const next = nudge(nudge(initialState(0)));
    expect(next.caps[0]!.x).toBeLessThan(310);
    expect(next.caps[1]!.x).toBeGreaterThanOrEqual(HOLES[0]!.tee.x + 72);
  });
  it.each([
    ['not_your_turn', 1, 100, 0],
    ['invalid_move', 0, 100.5, 0],
    ['invalid_move', 0, NaN, 0],
    ['too_weak', 0, 31, 0],
    ['too_strong', 0, 1000, 1],
  ] as const)('is refused: %s', (reason, seat, dx, dy) => {
    expect(applyMove(initialState(0), seat, { dx, dy })).toEqual({ ok: false, reason });
  });
  it('is read only in its exact form', () => {
    const move = { dx: -5, dy: 900 };
    expect(capGolf.parseMove(capGolf.encodeMove(move))).toEqual(move);
    for (const bad of [{ ...move, dx: 0.5 }, { ...move, cap: 0 }, { dx: 5 }, null, {}])
      expect(capGolf.parseMove(bad)).toBeUndefined();
  });
  it('never leaves the range when a pull is rounded', () => {
    for (let i = 0; i < 360; i++) {
      for (const length of [32, 1000]) {
        const { dx, dy } = roundedShot(Math.cos(i) * length, Math.sin(i) * length);
        const d2 = dx * dx + dy * dy;
        expect(d2).toBeGreaterThanOrEqual(32 ** 2);
        expect(d2).toBeLessThanOrEqual(1000 ** 2);
      }
    }
  });
});

describe('finishing a hole', () => {
  it('leaves the other to play on alone', () => {
    let state = holed(at({ caps: [near, far] }));
    expect(state).toMatchObject({ finished: [true, false], turn: 1, hole: 0 });
    expect(state.caps[0]).toBeNull();
    state = nudge(nudge(state));
    expect(state).toMatchObject({
      turn: 1,
      strokes: [
        [1, 0, 0],
        [2, 0, 0],
      ],
    });
  });
  it('also happens when the other player knocks the cap in, with the shots it had', () => {
    const state = at({
      turn: 1,
      caps: [
        { x: 430, y: 230 },
        { x: 430, y: 320 },
      ],
      strokes: [
        [2, 0, 0],
        [2, 0, 0],
      ],
    });
    const next = play(state, 0, -500);
    expect(next.finished[0]).toBe(true);
    expect(next.strokes[0][0]).toBe(2);
    // The one who shot is still there, and goes on.
    if (!next.finished[1]) expect(next.turn).toBe(1);
  });
  it('comes at the shot limit, and the cap leaves the board', () => {
    const before = at({
      caps: [far, near],
      strokes: [
        [SHOT_LIMIT - 1, 0, 0],
        [3, 0, 0],
      ],
    });
    const next = nudge(before);
    expect(next).toMatchObject({ finished: [true, false], turn: 1 });
    expect(next.caps).toEqual([null, near]);
    expect(next.strokes[0][0]).toBe(SHOT_LIMIT);
  });
  it('costs a shot and nothing else in the water', () => {
    const below = at({
      caps: [
        { x: 100, y: 700 },
        { x: 500, y: 800 },
      ],
    });
    const next = play(below, 0, -500);
    expect(next.caps).toEqual(below.caps);
    expect(next.strokes[0]).toEqual([1, 0, 0]);
    // After a first shot the cap goes back to the tee.
    expect(play(initialState(0), 0, -600)).toMatchObject({ caps: [null, null], turn: 1 });
  });
  it('opens the next hole, which the players take turns starting', () => {
    for (const starting of [0, 1] as const) {
      expect([0, 1, 2].map((hole) => starterOf(hole, starting))).toEqual([
        starting,
        1 - starting,
        starting,
      ]);
      for (const hole of [0, 1]) {
        const { cup } = HOLES[hole]!;
        const state = at({
          hole,
          starting,
          finished: [false, true],
          caps: [{ x: cup.x, y: cup.y + 60 }, null],
        });
        expect(play(state, 0, -300)).toMatchObject({
          hole: hole + 1,
          caps: [null, null],
          finished: [false, false],
          turn: starterOf(hole + 1, starting),
        });
      }
    }
  });
});

describe('the end', () => {
  const last = (strokes: State['strokes']) =>
    at({ hole: 2, finished: [false, true], caps: [{ x: 300, y: 210 }, null], strokes });
  it.each([
    [
      'the first',
      [
        [2, 3, 1],
        [3, 4, 1],
      ],
      { winner: 0 },
    ],
    [
      'the second',
      [
        [2, 3, 1],
        [1, 3, 2],
      ],
      { winner: 1 },
    ],
    [
      'nobody',
      [
        [2, 3, 1],
        [2, 3, 2],
      ],
      'draw',
    ],
  ] as const)('goes to %s, by total shots', (_, strokes, result) => {
    const before = last(strokes);
    expect(outcome(before)).toBeNull();
    const state = play(before, 0, -300);
    expect(outcome(state)).toEqual(result);
    expect(totalOf(state, 0)).toBe(7);
    expect(legalMoves(state)).toEqual([]);
    for (const seat of [0, 1] as const)
      expect(applyMove(state, seat, { dx: 100, dy: 0 })).toEqual({ ok: false, reason: 'finished' });
  });
});

describe('the shots kept for the replay', () => {
  it('fit the longest save: a hole finished alone and the first shot of the next', () => {
    // Seat 0 holes with its first shot; seat 1 hasn't played, takes 8 and starts the second hole.
    let state = holed(at({ caps: [near, null] }));
    for (let i = 0; i < SHOT_LIMIT; i++) {
      expect(state.turn).toBe(1);
      state = nudge(state);
    }
    expect(state).toMatchObject({ hole: 1, turn: 1 });
    state = nudge(state);
    expect(state.turn).toBe(0);
    expect(state.recent).toHaveLength(RECENT);
    expect(state.recent[0]).toMatchObject({ seat: 0, before: [near, null] });
    expect(state.recent.at(-1)).toMatchObject({ seat: 1, hole: 1, before: [null, null] });
    state = nudge(state);
    expect(state.recent).toHaveLength(RECENT);
    expect(state.recent[0]!.seat).toBe(1);
  });
  it('lead from one board to the next', () => {
    const states = playMatch(4);
    for (const [n, state] of states.entries()) {
      if (!n) continue;
      const shot = state.recent.at(-1)!;
      expect(shot.before).toEqual(states[n - 1]!.caps);
      const { end } = simulate(HOLES[shot.hole]!, shot.before, shot);
      state.caps.forEach((p, seat) => p && expect(end[seat]).toEqual(p));
    }
  });
});

describe('whole matches', () => {
  it('always end, with every cap at rest in a legal place', () => {
    const results = new Set<string>();
    for (let seed = 1; seed <= 150; seed++) {
      const states = playMatch(seed);
      const end = states.at(-1)!;
      results.add(JSON.stringify(outcome(end)));
      expect(end.shots).toBe(states.length - 1);
      expect(totalOf(end, 0) + totalOf(end, 1)).toBe(end.shots);
      for (const row of end.strokes) for (const n of row) expect(n).toBeLessThanOrEqual(SHOT_LIMIT);
      for (const { caps, hole, finished, turn } of states) {
        const [a, b] = caps;
        for (const p of [a, b]) {
          if (!p) continue;
          expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
          expect(canRest(p, HOLES[hole]!)).toBe(true);
        }
        if (a && b)
          expect((a.x - b.x) ** 2 + (a.y - b.y) ** 2).toBeGreaterThanOrEqual((2 * CAP) ** 2);
        // Nobody who has finished is asked to shoot, until the end.
        if (!(finished[0] && finished[1])) expect(finished[turn]).toBe(false);
      }
    }
    expect(results.size).toBe(3);
  }, 30_000);
  it('survive JSON unchanged', () => {
    const state = playMatch(3).at(-1)!;
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
  it('offer only legal moves', () => {
    const state = playMatch(5).at(-3)!;
    const moves = legalMoves(state);
    expect(moves).toHaveLength(48);
    for (const move of moves) expect(applyMove(state, state.turn, move).ok).toBe(true);
  });
});
