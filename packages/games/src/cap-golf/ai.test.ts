import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT_LEVELS, other, type BotLevel, type Seat } from '../engine';
import { chooseMove, wayToHole } from './ai';
import { SHOT_LIMIT, applyMove, initialState, outcome, type State } from './engine';
import { playMatch, random } from './fixtures';
import { HOLES } from './holes';
import type * as Physics from './physics';
import { HEIGHT, WIDTH, canRest, simulate, type Move, type Point } from './physics';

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
/** `seat` to shoot on `hole`, with its cap at `own`, or not on the board yet. */
function board(hole: number, seat: Seat, own: Point | null, rival: Point | null = null): State {
  return {
    ...initialState(0),
    hole,
    turn: seat,
    caps: seat === 0 ? [own, rival] : [rival, own],
  };
}
/** `seat` has the hole for itself. */
const alone = (state: State): State => ({
  ...state,
  finished: state.turn === 0 ? [false, true] : [true, false],
});
/** A random source that gives no error. */
const steady = () => 0.5;
const seats = [0, 1] as const;
const holes = HOLES.map((_, i) => i);

describe('the way to the hole', () => {
  it('is known from every place where a cap can rest, and never shorter than a straight line', () => {
    for (const hole of HOLES)
      for (let x = 0; x <= WIDTH; x += 7)
        for (let y = 0; y <= HEIGHT; y += 7) {
          if (!canRest({ x, y }, hole)) continue;
          const way = wayToHole(hole, { x, y });
          expect(way).toBeLessThan(3000);
          expect(way).toBeGreaterThan(Math.hypot(x - hole.cup.x, y - hole.cup.y) - 1e-6);
        }
  });
  it('goes over the bridge, not through the water', () => {
    const [bridge] = HOLES;
    // Straight up from here is water; the bridge is to the right.
    expect(wayToHole(bridge!, { x: 40, y: 640 })).toBeGreaterThan(
      wayToHole(bridge!, { x: 300, y: 640 }) + 200,
    );
  });
  it('goes round the end of the long wall', () => {
    const uTurn = HOLES[1]!;
    const { tee, cup } = uTurn;
    // Up to the end of the wall and down again.
    expect(wayToHole(uTurn, tee)).toBeGreaterThan(tee.y - 330 + (cup.y - 330));
    // Just across the wall it is much nearer.
    expect(wayToHole(uTurn, { x: 280, y: 900 })).toBeLessThan(300);
  });
  it('goes in by the open end of the alley', () => {
    const alley = HOLES[2]!;
    expect(wayToHole(alley, { x: 180, y: 120 })).toBeGreaterThan(400);
    expect(wayToHole(alley, { x: 300, y: 320 })).toBeLessThan(220);
  });
});

describe.each(BOT_LEVELS)('the %s bot', (level) => {
  it('plays legal, repeatable shots all match long, and leaves the state alone', () => {
    for (const seed of [1, 2, 3])
      for (const state of playMatch(seed).slice(0, -1)) {
        const saved = JSON.stringify(state);
        const move = chooseMove(state, state.turn, level, random(seed));
        expect(chooseMove(state, state.turn, level, random(seed))).toEqual(move);
        expect(JSON.stringify(state)).toBe(saved);
        expect(play(state, move).shots).toBe(state.shots + 1);
      }
  }, 30_000);
  it('shoots with any error, with the tee taken and with its last shot', () => {
    for (const hole of holes)
      for (const seat of seats)
        for (const error of [0, 0.5, 1 - Number.EPSILON]) {
          const state = board(hole, seat, null, HOLES[hole]!.tee);
          const strokes = [0, 1].map(() => HOLES.map((_, i) => (i === hole ? SHOT_LIMIT - 1 : 1)));
          const last = { ...state, strokes: strokes as unknown as State['strokes'] };
          const next = play(
            last,
            chooseMove(last, seat, level, () => error),
          );
          expect(next.shots).toBe(1);
          expect(next.finished[seat]).toBe(true);
        }
  });
  it('simulates a bounded number of shots', () => {
    const count = { easy: 60, normal: 245, hard: 534 }[level];
    chooseMove(initialState(0), 0, level, random(1));
    expect(simulate).toHaveBeenCalledTimes(count);
  });
  it('refuses to shoot when it isn’t its turn, or once the match is over', () => {
    expect(() => chooseMove(initialState(0), 1, level, steady)).toThrow();
    const end = playMatch(1).at(-1)!;
    expect(() => chooseMove(end, end.turn, level, steady)).toThrow();
  });
});

describe.each(['normal', 'hard'] as const)('the %s bot, without error', (level) => {
  it.each(seats)('holes a cap that is near, as seat %i', (seat) => {
    for (const hole of holes) {
      const { cup } = HOLES[hole]!;
      const state = alone(board(hole, seat, { x: cup.x, y: cup.y + 120 }));
      const next = play(state, chooseMove(state, seat, level, steady));
      expect(next.recent).toHaveLength(1);
      expect(next.hole > hole || outcome(next) !== null).toBe(true);
    }
  });
  it('finds its way from anywhere on every hole, and never gets stuck', () => {
    for (const hole of holes)
      for (const from of [null, { x: 40, y: 960 }, { x: 180, y: 380 }, { x: 560, y: 40 }]) {
        let state = alone(board(hole, 0, from));
        let shots = 0;
        while (state.hole === hole && !outcome(state)) {
          state = play(state, chooseMove(state, 0, level, steady));
          shots++;
        }
        expect(shots).toBeLessThanOrEqual(5);
      }
  });
});

describe('the hard bot, by the water', () => {
  // Positions found by search: without trying its best shots again with error, about half sink.
  it.each([
    { x: 60, y: 700 },
    { x: 500, y: 800 },
  ])('chooses a shot that forgives its error, from %o', (from) => {
    const state = alone(board(0, 0, from));
    let sunk = 0;
    for (let i = 1; i <= 60; i++) {
      const move = chooseMove(state, 0, 'hard', random(i * 7919));
      const { drops } = simulate(HOLES[0]!, state.caps, { seat: 0, ...move });
      sunk += Number(drops.some((drop) => drop.into === 'water'));
    }
    expect(sunk).toBeLessThan(18);
  });
});

describe('the levels', () => {
  /** The shots `level` takes on `hole`, on average, playing alone from the tee. */
  const average = (level: BotLevel, hole: number, times: number) => {
    const rng = random(5);
    let shots = 0;
    for (let i = 0; i < times; i++) {
      let state = alone(board(hole, 0, null));
      while (state.hole === hole && !outcome(state)) {
        state = play(state, chooseMove(state, 0, level, rng));
        shots++;
      }
    }
    return shots / times;
  };
  // Few matches, enough to notice a level that has stopped working. The balance itself is
  // measured with many more (docs/plans/cap-golf-bot.md).
  it.each([
    ['normal', 'easy'],
    ['hard', 'normal'],
  ] as const)(
    '%s beats %s',
    (better, worse) => {
      const rng = random(99);
      const matches = 40;
      let points = 0;
      for (let i = 0; i < matches; i++) {
        const seat: Seat = i % 2 === 0 ? 0 : 1;
        let state = initialState(i % 4 < 2 ? 0 : 1);
        for (;;) {
          const end = outcome(state);
          if (end) {
            points += end === 'draw' ? 0.5 : Number(end.winner !== other(seat));
            break;
          }
          const level = state.turn === seat ? better : worse;
          state = play(state, chooseMove(state, state.turn, level, rng));
        }
      }
      expect(points).toBeGreaterThan(matches / 2);
    },
    30_000,
  );
  it('all make mistakes on the bridge, which can be holed in one', () => {
    for (const level of BOT_LEVELS) expect(average(level, 0, 40)).toBeGreaterThan(1.3);
  }, 30_000);
});
