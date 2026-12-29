import { describe, expect, it } from 'vitest';
import { inexactArithmetic } from '../caps/arithmetic';
import { roundedShot } from '../cap-golf/engine';
import { random } from '../cap-golf/fixtures';
import {
  DEFAULTS,
  HOLE,
  SHOT_LIMIT,
  START,
  applyMove,
  canRest,
  initialState,
  isLastReply,
  outcome,
  simulate,
  type Pieces,
  type State,
} from './index';

const { cup } = HOLE;
/** A cap that holes its ball by shooting straight up, for either seat. */
const ready = (seat: 0 | 1): Pieces => {
  const cap = { x: cup.x, y: cup.y + 160 },
    ball = { x: cup.x, y: cup.y + 100 };
  const far = { x: 500, y: 900 },
    farBall = { x: 500, y: 700 };
  return seat === 0 ? [cap, far, ball, farBall] : [far, cap, farBall, ball];
};
const at = (pieces: Pieces, more: Partial<State> = {}): State => ({
  ...initialState(0),
  pieces,
  ...more,
});
function play(state: State, dx: number, dy: number) {
  const result = applyMove(state, state.turn, { dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('only uses reproducible arithmetic (ADR 0022)', () => {
  const sources = import.meta.glob('../**/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  expect(inexactArithmetic('./physics.ts', sources).problems).toEqual([]);
});

it('starts the same for both sides', () => {
  const mirror = (p: { x: number; y: number } | null) => p && { x: 600 - p.x, y: p.y };
  expect([START[1], START[3]]).toEqual([mirror(START[0]), mirror(START[2])]);
});

describe('the end of a match', () => {
  it('gives the other one last shot when the starter holes first', () => {
    const holed = play(at(ready(0)), 0, -500);
    expect(holed.pieces[2]).toBeNull();
    expect(isLastReply(holed)).toBe(true);
    expect(outcome(play(holed, 0, 100))).toEqual({ winner: 0 });
  });
  it('is a draw if that shot goes in too', () => {
    const pieces = ready(1);
    const reply = at([pieces[0], pieces[1], null, pieces[3]], {
      turn: 1,
      last: { seat: 0, dx: 0, dy: -500, before: pieces },
    });
    expect(outcome(reply)).toBeNull();
    expect(outcome(play(reply, 0, -500))).toBe('draw');
  });
  it('ends at once when the second player holes', () => {
    expect(outcome(play(at(ready(1), { turn: 1 }), 0, -500))).toEqual({ winner: 1 });
  });
  it('gives the match to the owner of the ball, whoever hits it in', () => {
    const [a, b, ball, far] = ready(0);
    // Seat 0 holes seat 1's ball, and the other way round.
    expect(outcome(play(at([a, b, far, ball]), 0, -500))).toEqual({ winner: 1 });
    expect(outcome(play(at([b, a, ball, far], { turn: 1 }), 0, -500))).toEqual({ winner: 0 });
  });
  it('goes to the nearest ball after the last shot', () => {
    const pieces: Pieces = [
      { x: 100, y: 900 },
      { x: 500, y: 900 },
      { x: 300, y: 400 },
      { x: 300, y: 700 },
    ];
    const state = at(pieces, { turn: 1, shots: 2 * SHOT_LIMIT - 1 });
    expect(outcome(state)).toBeNull();
    expect(outcome(play(state, 0, 50))).toEqual({ winner: 0 });
  });
});

describe('the hole and the water', () => {
  it('takes a slow ball and lets a fast one go past', () => {
    const drops = (catchSpeed: number) =>
      simulate(HOLE, ready(0), { seat: 0, dx: 0, dy: -500 }, { ...DEFAULTS, catchSpeed }).drops;
    expect(drops(DEFAULTS.catchSpeed)).toMatchObject([{ piece: 2, into: 'hole' }]);
    expect(drops(0.5)).toEqual([]);
  });
  it('sends back a cap that would cover the hole', () => {
    const pieces: Pieces = [{ x: 300, y: 300 }, START[1], START[2], START[3]];
    let covered = 0;
    for (let dy = -40; dy >= -600; dy -= 5) {
      const { end } = simulate(HOLE, pieces, { seat: 0, dx: 0, dy });
      expect(canRest(end[0], 32, HOLE)).toBe(true);
      if (end[0].x === 300 && end[0].y === 300) covered++;
    }
    expect(covered).toBeGreaterThan(0);
  });
  it('sends back a ball or a cap that goes into the water', () => {
    const ball: Pieces = [{ x: 300, y: 700 }, START[1], { x: 300, y: 600 }, START[3]];
    const hit = simulate(HOLE, ball, { seat: 0, dx: 0, dy: -400 });
    expect(hit.drops).toMatchObject([{ piece: 2, into: 'water' }]);
    // The cap has stopped where the ball was, so it goes beside it.
    expect(Math.hypot(hit.end[2]!.x - 300, hit.end[2]!.y - 600)).toBeLessThan(50);
    const cap: Pieces = [{ x: 300, y: 660 }, START[1], { x: 100, y: 500 }, START[3]];
    const own = simulate(HOLE, cap, { seat: 0, dx: 0, dy: -400 });
    expect(own.drops).toMatchObject([{ piece: 0, into: 'water' }]);
    expect(own.end).toEqual(cap);
  });
});

it('always ends, with everything at rest in a legal place', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const next = random(seed);
    let state = initialState(seed % 2 === 0 ? 0 : 1);
    while (!outcome(state)) {
      const cap = state.pieces[state.turn],
        ball = state.pieces[state.turn === 0 ? 2 : 3] ?? cup;
      const x = ball.x - cap.x + (next() - 0.5) * 50,
        y = ball.y - cap.y + (next() - 0.5) * 50;
      const k = (200 + 800 * next()) / Math.max(1, Math.hypot(x, y));
      const move = roundedShot(x * k, y * k);
      state = play(state, move.dx, move.dy);
      state.pieces.forEach((p, i) => {
        if (!p) return;
        expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
        expect(canRest(p, i < 2 ? 32 : 18, HOLE)).toBe(true);
        state.pieces.forEach((q, j) => {
          if (q && j > i)
            expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(
              (i < 2 ? 32 : 18) + (j < 2 ? 32 : 18),
            );
        });
      });
    }
    expect(state.shots).toBeLessThanOrEqual(2 * SHOT_LIMIT);
  }
});
