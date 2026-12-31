import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, type Seat } from '../engine';
import { bestShot, candidates, chooseShot } from './ai';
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

// The scenes below were built on this board: one 1–2–2 kick-off, kept fixed so that pieces
// the scenes don't place stay where the scenes expect them.
const BOARD: Point[] = [
  { x: 300, y: 928 },
  { x: 203, y: 802 },
  { x: 397, y: 802 },
  { x: 108, y: 640 },
  { x: 492, y: 640 },
];

function pitch(turn: Seat, ball: Point, own: Point[], rivals: Point[]) {
  const state = {
    ...initialState(turn, undefined, 1234),
    caps: [...BOARD, ...BOARD.map(mirror)],
    shots: 2,
    isKickoff: false,
  };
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
        const pick = () => chooseShot(state, state.turn, level, seeded(seed));
        const move = pick();
        expect(pick()).toEqual(move);
        expect(JSON.stringify(state)).toEqual(original);
        state = play(state, move);
        if (outcome(state)) state = initialState(state.turn, undefined, 1234 + i);
      }
    }
  }, 30_000);

  it('switches Easy from a clear scoring lane to a nearby cap at 80%', () => {
    const state = pitch(
      0,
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
    const pick = (roll: number) => {
      const draws = [roll, 0, 0.5, 0.5];
      return chooseShot(state, 0, 'easy', () => draws.shift() ?? 0.5);
    };
    expect(pick(0.799).cap).toBe(0);
    expect(pick(0.8)).toEqual({ cap: 1, dx: 805, dy: 0 });
  });

  it.each([
    ['easy', 650, 960, 4],
    ['normal', 750, 990, 2],
    ['hard', 975, 975, 1.85],
  ] as const)(
    'uses the %s power range and angular spread on an open lane',
    (level, min, max, degrees) => {
      const state = {
        ...initialState(0),
        ...examples.find((e) => e.name === 'goal')!.before,
        shots: 2,
        isKickoff: false,
      };
      for (const roll of [0, 0.999999]) {
        const draws = level === 'normal' ? [roll, roll] : [0, roll, roll];
        const move = chooseShot(state, 0, level, () => draws.shift() ?? 0.5);
        expect(move.cap).toBe(0);
        expect(Math.abs(Math.hypot(move.dx, move.dy) - (roll ? max : min))).toBeLessThan(1);
        expect((Math.atan2(move.dx, -move.dy) * 180) / Math.PI).toBeCloseTo(
          roll ? degrees : -degrees,
          1,
        );
      }
    },
  );

  it('retries a predicted own goal once, then uses a short sideways tap', () => {
    const { before } = examples.find((e) => e.name === 'goal')!;
    const state = {
      ...initialState(1),
      ...before,
      caps: [...before.caps],
      shots: 3,
      isKickoff: false,
    };
    [state.caps[0], state.caps[5]] = [state.caps[5]!, state.caps[0]!];
    expect(play(state, { cap: 0, dx: 0, dy: -805 }).score).toEqual([1, 0]);
    const attempt = [0.9, 0, 0.5, 0.5];
    const draws = [...attempt, ...attempt];
    const safe = chooseShot(state, 1, 'easy', () => draws.shift()!);
    expect(draws).toHaveLength(0);
    expect(safe).toEqual({ cap: 0, dx: 80, dy: 0 });
    expect(play(state, safe).score).toEqual([0, 0]);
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
    const move = chooseShot(attack, seat, 'normal', () => 0.5);
    expect(move.cap).toBe(0);
    expect(play(attack, move).score[seat]).toBe(1);
    const danger = pitch(seat, { x: 300, y: 780 }, [{ x: 300, y: 900 }], [{ x: 300, y: 420 }]);
    const clear = play(
      danger,
      chooseShot(danger, seat, 'normal', () => 0.5),
    );
    const end = seat === 0 ? clear.ball : mirror(clear.ball);
    expect(end.y).toBeLessThan(780);
    expect(clear.score[1 - seat]).toBe(0);
  });

  it.each([0, 1] as const)(
    'Hard can reach and score a ball resting on the goal line for seat %i',
    (seat) => {
      // From a real game, where the ball stopped 17 units past the line and nobody could reach it.
      const own = [
        { x: 212, y: 871 },
        { x: 262, y: 601 },
        { x: 136, y: 311 },
        { x: 260, y: 215 },
        { x: 68, y: 169 },
      ];
      const rivals = [
        { x: 563, y: 617 },
        { x: 266, y: 427 },
        { x: 222, y: 318 },
        { x: 544, y: 219 },
        { x: 98, y: 51 },
      ];
      const state = pitch(seat, { x: 281, y: 0 }, own, rivals);
      const rng = seeded(31);
      let goals = 0;
      for (let i = 0; i < 20; i++)
        goals += play(state, chooseShot(state, seat, 'hard', rng)).score[seat];
      expect(goals).toBeGreaterThan(5);
    },
  );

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
    function* twoGoals() {
      yield left;
      yield miss;
      yield right;
      throw Error('searched past the second goal');
    }
    expect(bestShot(state, 0, twoGoals(), () => 0.9)).toBe(right);
  });

  it('can score via a side wall after a glancing contact', () => {
    const state = play(
      { ...initialState(0), ...referenceBoard(), shots: 2, isKickoff: false },
      { cap: 4, dx: -193, dy: -285 },
    );
    const move = chooseShot(state, 1, 'hard', () => 0.5);
    const path: number[] = [];
    const result = simulate(state, { ...move, seat: 1 }, undefined, (frame) =>
      path.push(frame.ball.x),
    );
    expect(result.goal).toBe(1);
    expect(path.some((x) => x < BALL + 4 || x > WIDTH - BALL - 4)).toBe(true);
  });

  it('keeps the original Hard shot when execution error would concede', () => {
    const state = pitch(0, { x: 383, y: 900 }, [{ x: 100, y: 920 }], []);
    // With a −1.85° error this deflection goes in.
    expect(play(state, { cap: 2, dx: -218, dy: 951 }).score).toEqual([0, 1]);
    const move = chooseShot(state, 0, 'hard', () => 0);
    expect(move).toEqual({ cap: 2, dx: -249, dy: 943 });
    expect(play(state, move).score[1]).toBe(0);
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
      const move = chooseShot(state, state.turn, level, rng);
      expect(Math.hypot(move.dx, move.dy)).toBeLessThanOrEqual(460);
      expect(play(state, move).score).toEqual([0, 0]);
    }
  });
  it('considers exactly five targets per cap and clamps each before simulation', () => {
    const state = initialState(1, undefined, 1234);
    const moves = [...candidates(state, 1)];
    expect(moves).toHaveLength(25);
    for (let i = 0; i < TEAM; i++) expect(moves.filter((m) => m.cap === i)).toHaveLength(5);
    for (const move of moves) expect(Math.hypot(move.dx, move.dy)).toBeLessThanOrEqual(460);
  });
});
