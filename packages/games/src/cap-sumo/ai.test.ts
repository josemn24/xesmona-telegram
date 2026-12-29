import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT_LEVELS, other, type BotLevel, type Seat } from '../engine';
import { chooseMove } from './ai';
import { SHOT_LIMIT, applyMove, capsLeft, initialState, outcome, type State } from './engine';
import { playMatch, random } from './fixtures';
import type * as Physics from './physics';
import { mirror, simulate, type Caps, type Move, type Point } from './physics';

// The real physics, counted.
vi.mock('./physics', async (load) => {
  const physics = await load<typeof Physics>();
  return { ...physics, simulate: vi.fn(physics.simulate) };
});
beforeEach(() => void vi.mocked(simulate).mockClear());

/** `seat` shoots, and its caps are `own`; for seat 1 the board is turned. */
function board(seat: Seat, own: Point[], rivals: Point[], shots = 0): State {
  const four = (points: Point[]) =>
    Array.from({ length: 4 }, (_, i) => {
      const p = points[i];
      return p ? (seat === 0 ? p : mirror(p)) : null;
    });
  const caps: Caps = seat === 0 ? [...four(own), ...four(rivals)] : [...four(rivals), ...four(own)];
  return { caps, shots, turn: seat, last: null };
}
function play(state: State, move: Move): State {
  const result = applyMove(state, state.turn, move);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
/** A random source that gives no aiming error. */
const steady = () => 0.5;
const seats = [0, 1] as const;

describe.each(BOT_LEVELS)('the %s bot', (level) => {
  it('plays legal, repeatable shots all match long, and leaves the state alone', () => {
    for (const seed of [1, 2, 3]) {
      for (const state of playMatch(seed).slice(0, -1)) {
        const saved = JSON.stringify(state);
        const move = chooseMove(state, state.turn, level, random(seed));
        expect(chooseMove(state, state.turn, level, random(seed))).toEqual(move);
        expect(JSON.stringify(state)).toBe(saved);
        expect(play(state, move).shots).toBe(state.shots + 1);
      }
    }
  }, 30_000);
  it('can shoot with one cap left, on the edge, in the centre and with the last shot', () => {
    for (const seat of seats)
      for (const own of [
        { x: 300, y: 600 },
        { x: 300, y: 300 },
      ])
        for (const shots of [0, SHOT_LIMIT - 1]) {
          const state = board(seat, [own], [{ x: 300, y: 380 }], shots);
          expect(play(state, chooseMove(state, seat, level, steady)).shots).toBe(shots + 1);
        }
  });
  it('simulates a bounded number of shots', () => {
    const limit = { easy: 17, normal: 61, hard: 581 }[level];
    const state = initialState(1, 7);
    chooseMove(state, 1, level, steady);
    expect(simulate).toHaveBeenCalledTimes(limit);
  });
  it('refuses to shoot for the seat that isn’t to shoot', () => {
    expect(() => chooseMove(initialState(0, 7), 1, level, steady)).toThrow();
  });
});

describe.each(['normal', 'hard'] as const)('the %s bot', (level) => {
  it.each(seats)('takes a win that is there, as seat %i', (seat) => {
    const state = board(
      seat,
      [
        { x: 300, y: 500 },
        { x: 480, y: 300 },
      ],
      [{ x: 570, y: 300 }],
    );
    const end = play(state, chooseMove(state, seat, level, steady));
    expect(outcome(end)).toEqual({ winner: seat });
  });
  it.each(seats)('brings in a cap that the next shrink would drop, as seat %i', (seat) => {
    const state = board(
      seat,
      [
        { x: 300, y: 580 },
        { x: 300, y: 400 },
      ],
      [{ x: 300, y: 300 }],
      5,
    );
    const end = play(state, chooseMove(state, seat, level, steady));
    expect(capsLeft(end.caps, seat)).toBe(2);
  });
});

// Positions found by search, each with one cap a side.
describe('the last cap', () => {
  it.each([
    ['normal', { x: 204, y: 203 }, { x: 303, y: 354 }, 24],
    ['normal', { x: 47, y: 370 }, { x: 89, y: 181 }, 5],
    ['hard', { x: 187, y: 54 }, { x: 368, y: 17 }, 0],
    ['hard', { x: 71, y: 247 }, { x: 170, y: 128 }, 5],
  ] as const)('is not thrown away by a bad aim: %s at %o', (level, own, rival, shots) => {
    // With this aiming error the shot it wanted would lose the match.
    const state = board(0, [own], [rival], shots);
    const end = play(
      state,
      chooseMove(state, 0, level, () => 0),
    );
    expect(outcome(end)).not.toEqual({ winner: 1 });
  });
  it.each([
    [
      { x: 104, y: 517 },
      { x: 113, y: 453 },
    ],
    [
      { x: 585, y: 309 },
      { x: 545, y: 367 },
    ],
  ])('is not traded for the rival’s, which loses the match: %o', (own, rival) => {
    // The shrink is due and both caps are in danger.
    const state = board(0, [own], [rival], 5);
    const end = play(state, chooseMove(state, 0, 'hard', steady));
    expect(outcome(end)).not.toEqual({ winner: 1 });
  });
});

describe('the levels', () => {
  // A few matches, enough to notice a level that has stopped working. The balance itself is
  // measured with many more (docs/games/cap-sumo.md).
  it.each([
    ['normal', 'easy'],
    ['hard', 'normal'],
  ] as [BotLevel, BotLevel][])(
    '%s beats %s',
    (better, worse) => {
      const rng = random(99);
      const matches = 24;
      let points = 0;
      for (let i = 0; i < matches; i++) {
        const seat: Seat = i % 2 === 0 ? 0 : 1;
        let state = initialState(i % 4 < 2 ? 0 : 1, 1 + i);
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
});
