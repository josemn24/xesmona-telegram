import { expect, describe, it } from 'vitest';
import { capGolf } from './index';
import {
  SHOT_LIMIT,
  START,
  applyMove,
  drawHole,
  initialState,
  isLastReply,
  legalMoves,
  outcome,
  shotsOf,
  type State,
} from './engine';
import { playMatch, ready } from './fixtures';
import { HOLES, WIDTH } from './holes';
import { BALL, CAP, canRest, simulate, type Pieces } from './physics';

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

it('starts the same for both sides', () => {
  const mirror = (p: { x: number; y: number } | null) => p && { x: 600 - p.x, y: p.y };
  expect([START[1], START[3]]).toEqual([mirror(START[0]), mirror(START[2])]);
  const radius = (i: number) => (i < 2 ? CAP : BALL);
  const sorted = (items: readonly object[]) => items.map((item) => JSON.stringify(item)).sort();
  for (const hole of HOLES) {
    const { cup, walls, sand, water } = hole;
    expect(cup.x).toBe(WIDTH / 2);
    for (const areas of [sand, water])
      expect(
        sorted(areas.map((a) => ({ ...a, left: WIDTH - a.right, right: WIDTH - a.left }))),
      ).toEqual(sorted(areas));
    // A wall is the same from either end.
    const ends = walls.map(({ from, to }) => sorted([from, to]));
    const mirroredEnds = walls.map(({ from, to }) => sorted([mirror(from)!, mirror(to)!]));
    expect(sorted(mirroredEnds)).toEqual(sorted(ends));
    START.forEach((p, i) => expect(canRest(hole, p!, radius(i))).toBe(true));
  }
});

describe('the hole of a round', () => {
  /** An even spread of draws, and the two ends of the range. */
  const draws = [...Array.from({ length: 60 }, (_, i) => i / 60), 1 - Number.EPSILON];
  const all = HOLES.map((_, hole) => hole);
  const drawn = (last?: number) =>
    [...new Set(draws.map((n) => drawHole(() => n, last)))].sort((a, b) => a - b);

  it('can be any of them in the first round', () => {
    expect(drawn()).toEqual(all);
    for (let i = 0; i < 50; i++) {
      const state = capGolf.initialState(1);
      expect(state).toEqual(initialState(1, state.hole));
      expect(all).toContain(state.hole);
    }
  });
  it('can be any but the last one in a rematch, which starts afresh', () => {
    for (const last of all) {
      expect(drawn(last)).toEqual(all.filter((hole) => hole !== last));
      const over = playMatch(1, last).at(-1)!;
      const next = capGolf.rematchState(over, 1, () => 0);
      expect(next).toEqual(initialState(1, last === 0 ? 1 : 0));
    }
  });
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
  it('is a draw if one shot holes both balls, whichever goes in first', () => {
    const { x, y } = HOLES[0]!.cup;
    const far = { x: 500, y: 900 };
    const cap = { x, y: y + 157 },
      near = { x, y: y + 60 },
      behind = { x, y: y + 97 };
    // The shooter's own ball goes in first, and then the other's first.
    for (const [pieces, first] of [
      [[cap, far, behind, near], 2],
      [[cap, far, near, behind], 3],
    ] as const) {
      const { drops } = simulate(HOLES[0]!, pieces, { seat: 0, dx: 0, dy: -660 });
      expect(drops.map(({ piece, into }) => [piece, into])).toEqual([
        [first, 'hole'],
        [first === 2 ? 3 : 2, 'hole'],
      ]);
      expect(outcome(play(at(pieces), 0, -660))).toBe('draw');
    }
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

it('counts the shots of each player from who started', () => {
  const states = playMatch(1);
  states.forEach((state, i) => {
    const of = (seat: 0 | 1) => states.slice(1, i + 1).filter((s) => s.last!.seat === seat).length;
    expect([shotsOf(state, 0), shotsOf(state, 1)]).toEqual([of(0), of(1)]);
  });
});

it('refuses what is not a shot', () => {
  const state = initialState(0);
  expect(applyMove(state, 1, { dx: 0, dy: -300 })).toEqual({ ok: false, reason: 'not_your_turn' });
  for (const [dx, dy, reason] of [
    [0, -1001, 'too_strong'],
    [0, 31, 'too_weak'],
    [0.5, -300, 'invalid_move'],
  ] as const)
    expect(applyMove(state, 0, { dx, dy })).toEqual({ ok: false, reason });
  const over = playMatch(1).at(-1)!;
  expect(applyMove(over, over.turn, { dx: 0, dy: -300 })).toEqual({
    ok: false,
    reason: 'finished',
  });
  expect(legalMoves(over)).toEqual([]);
  expect(capGolf.parseMove({ dx: 0, dy: -300 })).toEqual({ dx: 0, dy: -300 });
  for (const move of [{ dx: 0 }, { cap: 0, dx: 0, dy: -300 }, null])
    expect(capGolf.parseMove(move)).toBeUndefined();
});

it('has only legal moves to offer', () => {
  for (const move of legalMoves(initialState(0)))
    expect(applyMove(initialState(0), 0, move).ok).toBe(true);
});

it('always ends, with everything at rest in a legal place', () => {
  const radius = (i: number) => (i < 2 ? CAP : BALL);
  for (let seed = 1; seed <= 90; seed++) {
    const hole = seed % HOLES.length;
    const states = playMatch(seed, hole);
    expect(states.every((state) => state.hole === hole)).toBe(true);
    expect(states.at(-1)!.shots).toBeLessThanOrEqual(2 * SHOT_LIMIT);
    for (const { pieces } of states)
      pieces.forEach((p, i) => {
        if (!p) return;
        expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
        expect(canRest(HOLES[hole]!, p, radius(i))).toBe(true);
        pieces.forEach((q, j) => {
          if (q && j > i)
            expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(radius(i) + radius(j));
        });
      });
  }
});
