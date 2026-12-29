import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT_LEVELS, other, type Seat } from '../engine';
import { chooseMove, wayToHole } from './ai';
import {
  SHOT_LIMIT,
  applyMove,
  initialState,
  isHoled,
  isLastReply,
  outcome,
  type State,
} from './engine';
import { playMatch, random, ready } from './fixtures';
import { HEIGHT, HOLES, WIDTH } from './holes';
import type * as Physics from './physics';
import { BALL, canRest, simulate, type Move, type Pieces } from './physics';

// The real physics, counted.
vi.mock('./physics', async (load) => {
  const physics = await load<typeof Physics>();
  return { ...physics, simulate: vi.fn(physics.simulate) };
});
beforeEach(() => void vi.mocked(simulate).mockClear());

function play(state: State, move: Move): State {
  const result = applyMove(state, state.turn, move);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
/** A random source that gives no error. */
const steady = () => 0.5;
const seats = [0, 1] as const;
const holes = HOLES.map((hole, index) => ({ ...hole, index }));

describe('the way to the hole', () => {
  it.each(holes)('is known from wherever a ball can rest on $name', (hole) => {
    for (let x = 0; x <= WIDTH; x += 7)
      for (let y = 0; y <= HEIGHT; y += 7) {
        const p = { x, y };
        if (!canRest(hole, p, BALL)) continue;
        const { distance, aim } = wayToHole(hole, p);
        expect(distance).toBeLessThan(2000);
        expect(distance).toBeGreaterThan(Math.hypot(x - hole.cup.x, y - hole.cup.y) - 1e-6);
        expect(aim.x >= 0 && aim.x <= WIDTH && aim.y >= 0 && aim.y <= HEIGHT).toBe(true);
      }
  });
  it('is a straight line when nothing is in it', () => {
    const { cup } = HOLES[0]!;
    expect(wayToHole(HOLES[0]!, { x: cup.x, y: cup.y + 200 })).toEqual({ distance: 200, aim: cup });
  });
  it('goes round the pond, and round the walls of the castle to its open side', () => {
    const [pond, , , castle] = HOLES;
    const round = wayToHole(pond!, { x: 300, y: 700 });
    expect(round.distance).toBeGreaterThan(535);
    expect(Math.abs(round.aim.x - 300)).toBeGreaterThan(45);
    const over = wayToHole(castle!, { x: 300, y: 500 });
    expect(over.distance).toBeGreaterThan(450);
    expect(Math.abs(over.aim.x - 300)).toBeGreaterThan(110);
  });
});

describe.each(BOT_LEVELS)('the %s bot', (level) => {
  it('plays legal, repeatable shots on every hole, and leaves the state alone', () => {
    for (const { index } of holes)
      for (const [i, state] of playMatch(index + 1, index)
        .slice(0, -1)
        .entries()) {
        if (i % 3) continue;
        const saved = JSON.stringify(state);
        const move = chooseMove(state, state.turn, level, random(7));
        expect(chooseMove(state, state.turn, level, random(7))).toEqual(move);
        expect(JSON.stringify(state)).toBe(saved);
        expect(play(state, move).shots).toBe(state.shots + 1);
      }
  }, 30_000);
  it('shoots with any error, from both seats and with the last shot', () => {
    for (const { index } of holes)
      for (const seat of seats)
        for (const error of [0, 1 - Number.EPSILON]) {
          const state = { ...initialState(other(seat), index), turn: seat };
          const last = { ...state, shots: 2 * SHOT_LIMIT - 1 };
          const move = chooseMove(last, seat, level, () => error);
          expect(outcome(play(last, move))).not.toBeNull();
        }
  }, 30_000);
  it('simulates a bounded number of shots', () => {
    chooseMove(initialState(0), 0, level, random(1));
    expect(simulate).toHaveBeenCalledTimes({ easy: 40, normal: 305, hard: 365 }[level]);
  });
  it('misses by more or less, but never by more than its error', () => {
    const state = initialState(0);
    const angle = ({ dx, dy }: Move) => (Math.atan2(dy, dx) * 180) / Math.PI;
    // The choice is the same: only the last two numbers, its error, change.
    const shot = (error: number) => {
      const next = random(3);
      const draws: number[] = [];
      chooseMove(state, 0, level, () => (draws.push(next()), draws.at(-1)!));
      let i = 0;
      return chooseMove(state, 0, level, () => (i < draws.length - 2 ? draws[i++]! : error));
    };
    const off = Math.abs(angle(shot(0)) - angle(shot(0.5)));
    expect(Math.min(off, 360 - off)).toBeCloseTo({ easy: 12, normal: 7, hard: 5 }[level], 0);
  });
  it('refuses to shoot when it isn’t its turn, or once the match is over', () => {
    expect(() => chooseMove(initialState(0), 1, level, steady)).toThrow();
    const end = playMatch(1).at(-1)!;
    expect(() => chooseMove(end, end.turn, level, steady)).toThrow();
  });
});

describe.each(['normal', 'hard'] as const)('the %s bot, without error', (level) => {
  const shoot = (state: State) => play(state, chooseMove(state, state.turn, level, steady));

  it.each(seats)('holes a ball that is near, as seat %i', (seat) => {
    const state = { ...initialState(seat), pieces: ready(seat) };
    expect(isHoled(shoot(state), seat)).toBe(true);
  });
  it('draws with the last shot when it can', () => {
    const before = ready(1);
    const pieces: Pieces = [before[0], before[1], null, before[3]];
    const last = { seat: 0 as Seat, dx: 0, dy: -500, before };
    const reply: State = { ...initialState(0), pieces, turn: 1, shots: 1, last };
    expect(isLastReply(reply)).toBe(true);
    expect(outcome(shoot(reply))).toBe('draw');
  });
  it('doesn’t lose the match by holing the other’s ball, which is in the way', () => {
    const { x, y } = HOLES[0]!.cup;
    const pieces: Pieces = [
      { x, y: y + 200 },
      { x: 500, y: 900 },
      { x, y: y + 140 },
      { x, y: y + 60 },
    ];
    expect(outcome(shoot({ ...initialState(0), pieces }))).not.toEqual({ winner: 1 });
  });
  it.each(holes)(
    'finds its way alone on $name, with its cap well placed for each shot',
    ({ index }) => {
      // The other's pieces are out of the way, and it always has the turn.
      let state: State = {
        ...initialState(0, index),
        pieces: [
          { x: 240, y: 890 },
          { x: 560, y: 960 },
          { x: 250, y: 800 },
          { x: 500, y: 970 },
        ],
      };
      let shots = 0;
      while (!isHoled(state, 0) && shots < SHOT_LIMIT) {
        state = { ...shoot(state), turn: 0, shots: 0 };
        shots++;
      }
      expect(isHoled(state, 0)).toBe(true);
      expect(shots).toBeLessThanOrEqual([2, 2, 2, 4, 4, 3][index]!);
    },
  );
});

describe('the hard bot, by the water', () => {
  // Boards found by search: without trying its best shots again with error, over half sink.
  it.each([
    [1, { x: 373, y: 551 }, { x: 448, y: 502 }],
    [3, { x: 312, y: 728 }, { x: 236, y: 680 }],
    [0, { x: 185, y: 399 }, { x: 166, y: 487 }],
  ])('chooses a shot that forgives its error, on hole %i', (hole, cap, ball) => {
    const pieces: Pieces = [cap, { x: 560, y: 960 }, ball, { x: 500, y: 970 }];
    const state = { ...initialState(0, hole), pieces };
    let sunk = 0;
    for (let i = 1; i <= 40; i++) {
      const move = chooseMove(state, 0, 'hard', random(i * 7919));
      const { drops } = simulate(HOLES[hole]!, pieces, { seat: 0, ...move });
      sunk += Number(drops.some((drop) => drop.into === 'water'));
    }
    expect(sunk).toBeLessThan(8);
  });
});

describe('the levels', () => {
  // Few matches, enough to notice a level that has stopped working. The balance itself is measured
  // with many more (docs/games/cap-golf.md).
  it.each([
    ['normal', 'easy'],
    ['hard', 'normal'],
  ] as const)(
    '%s beats %s',
    (better, worse) => {
      const rng = random(99);
      const matches = 48;
      let points = 0;
      for (let i = 0; i < matches; i++) {
        const seat: Seat = i % 2 === 0 ? 0 : 1;
        let state = initialState(i % 4 < 2 ? 0 : 1, Math.floor(i / 4) % HOLES.length);
        for (;;) {
          const end = outcome(state);
          if (end) {
            points += end === 'draw' ? 0.5 : Number(end.winner === seat);
            break;
          }
          const level = state.turn === seat ? better : worse;
          state = play(state, chooseMove(state, state.turn, level, rng));
        }
      }
      expect(points).toBeGreaterThan(matches / 2);
    },
    60_000,
  );
});
