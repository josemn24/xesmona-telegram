import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, type Seat } from '../engine';
import { bestShot, chooseMove, HARD_BUDGET_MS } from './ai';
import { applyMove, initialState, outcome, type State } from './engine';
import { examples, referenceBoard } from './fixtures';
import { BALL, mirror, simulate, TEAM, WIDTH, type Move, type Point } from './physics';

function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function play(state: State, move: Move) {
  const result = applyMove(state, state.turn, move);
  if (!result.ok) throw Error(result.reason);
  return result.state;
}

function pitch(turn: Seat, ball: Point, own: Point[], rivals: Point[]) {
  const state = { ...initialState(turn, undefined, 1234), shots: 2, isKickoff: false };
  const orient = (p: Point) => (turn === 0 ? p : mirror(p));
  state.ball = orient(ball);
  for (const [i, p] of own.entries()) state.caps[turn * TEAM + i] = orient(p);
  for (const [i, p] of rivals.entries()) state.caps[(1 - turn) * TEAM + i] = orient(p);
  return state;
}

describe('Cap Football bot', () => {
  it('plays legal repeatable shots from both ends without changing the input', () => {
    for (const level of BOT_LEVELS) {
      const rng = seeded(124);
      let state = initialState(1, undefined, 1234);
      for (let i = 0; i < 16; i++) {
        const original = JSON.stringify(state);
        const seed = Math.ceil(rng() * 1_000_000);
        const pick = () => chooseMove(state, state.turn, level, seeded(seed), 40);
        const move = pick();
        expect(pick()).toEqual(move);
        expect(JSON.stringify(state)).toEqual(original);
        state = play(state, move);
        if (outcome(state)) state = initialState(state.turn, undefined, 1234 + i);
      }
    }
  });

  it('aims Easy at the ball with varying accuracy and power, missing more often than Normal', () => {
    const state = initialState(0, undefined, 1234);
    const rng = seeded(127);
    const powers: number[] = [];
    let easy = 0,
      normal = 0;
    for (let i = 0; i < 100; i++) {
      const move = chooseMove(state, 0, 'easy', rng);
      expect([3, 4]).toContain(move.cap);
      const origin = state.caps[move.cap]!;
      const aim = Math.atan2(state.ball.y - origin.y, state.ball.x - origin.x);
      expect(Math.abs(Math.atan2(move.dy, move.dx) - aim)).toBeLessThan(0.4);
      powers.push(Math.hypot(move.dx, move.dy));
      function hit(m: Move) {
        const next = play(state, m);
        return (
          next.score[0] + next.score[1] > 0 ||
          next.ball.x !== state.ball.x ||
          next.ball.y !== state.ball.y
        );
      }
      if (hit(move)) easy++;
      if (hit(chooseMove(state, 0, 'normal', rng))) normal++;
    }
    expect(Math.max(...powers)).toBeLessThanOrEqual(470);
    expect(Math.max(...powers) - Math.min(...powers)).toBeGreaterThan(200);
    expect(easy).toBeGreaterThan(0);
    expect(normal).toBeGreaterThan(easy);
  });

  it.each([0, 1] as const)('uses the open scoring lane and clears danger for seat %i', (seat) => {
    const attack = pitch(
      seat,
      { x: 300, y: 300 },
      [
        { x: 300, y: 650 },
        { x: 165, y: 300 },
      ],
      [
        { x: 57, y: 72 },
        { x: 232, y: 300 },
      ],
    );
    const move = chooseMove(attack, seat, 'normal', () => 0.5);
    expect(move.cap).toBe(0);
    expect(play(attack, move).score[seat]).toBe(1);
    const danger = pitch(seat, { x: 300, y: 780 }, [{ x: 300, y: 900 }], [{ x: 300, y: 420 }]);
    const clear = play(
      danger,
      chooseMove(danger, seat, 'normal', () => 0.5),
    );
    const end = seat === 0 ? clear.ball : mirror(clear.ball);
    expect(end.y).toBeLessThan(780);
    expect(clear.score[1 - seat]).toBe(0);
  });

  it('picks only scoring shots when available, randomizes ties and leaves a sole goal untouched', () => {
    const state = initialState(0, undefined, 1234);
    Object.assign(state, examples.find((e) => e.name === 'goal')!.before, {
      shots: 2,
      isKickoff: false,
    });
    const left = { cap: 0, dx: 0, dy: -720 };
    const right = { cap: 0, dx: 0, dy: -800 };
    const miss = { cap: 1, dx: 0, dy: -120 };
    const rng = seeded(132);
    const chosen = new Set<Move>();
    for (let i = 0; i < 20; i++) {
      expect(bestShot(state, 0, [miss, left], rng)).toBe(left);
      chosen.add(bestShot(state, 0, [left, miss, right], rng));
    }
    expect(chosen).toEqual(new Set([left, right]));
  });

  it('can score via a side wall after a glancing contact', () => {
    const state = play(
      { ...initialState(0), ...referenceBoard(), shots: 2, isKickoff: false },
      { cap: 4, dx: -193, dy: -282 },
    );
    const move = chooseMove(state, 1, 'hard', () => 0, 25);
    const path: number[] = [];
    const result = simulate(state, { ...move, seat: 1 }, undefined, (frame) =>
      path.push(frame.ball.x),
    );
    expect(result.goal).toBe(1);
    expect(path.some((x) => x < BALL + 4 || x > WIDTH - BALL - 4)).toBe(true);
  });

  it('avoids an own goal and secures a draw on the last shot', () => {
    const { before, shot } = examples.find((e) => e.name === 'goal')!;
    const state: State = {
      ...initialState(1),
      ...before,
      isKickoff: false,
      caps: [...before.caps],
      shots: 59,
    };
    [state.caps[0], state.caps[5]] = [state.caps[5]!, state.caps[0]!];
    const safe = { cap: 1, dx: 45, dy: 0 };
    expect(outcome(play(state, shot))).toEqual({ winner: 0 });
    expect(bestShot(state, 1, [shot, safe], () => 0)).toEqual(safe);
    expect(outcome(play(state, safe))).toBe('draw');
  });

  it.each(BOT_LEVELS)('keeps %s kick-offs legal from either end across formations', (level) => {
    const rng = seeded(247);
    for (let i = 1; i <= 24; i++) {
      const state = initialState((i % 2) as Seat, undefined, 113047 * i);
      const move = chooseMove(state, state.turn, level, rng, 340);
      expect(Math.hypot(move.dx, move.dy)).toBeLessThanOrEqual(470);
      expect(play(state, move).score).toEqual([0, 0]);
    }
  });
  it('returns a legal live shot within a loose CI budget', () => {
    const state = initialState(1, undefined, 1234);
    const rng = seeded(247);
    const start = Date.now();
    const live = chooseMove(state, 1, 'hard', rng);
    expect(Date.now() - start).toBeLessThan(HARD_BUDGET_MS + 250);
    expect(play(state, live).shots).toBe(1);
  });
});
