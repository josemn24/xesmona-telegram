import { describe, expect, it } from 'vitest';
import {
  CAP,
  START,
  START_VARIATION,
  SHOT_LIMIT,
  applyMove,
  capSumo,
  capsLeft,
  initialState,
  isOn,
  legalMoves,
  outcome,
  radiusAt,
  roundedShot,
  type Caps,
  type Point,
  type State,
} from '.';
import { playMatch } from './fixtures';

const board = (mine: Point[], theirs: Point[]): Caps => [
  ...Array.from({ length: 4 }, (_, i) => mine[i] ?? null),
  ...Array.from({ length: 4 }, (_, i) => theirs[i] ?? null),
];
const at = (caps: Caps, fields: Partial<State> = {}): State => ({
  caps,
  shots: 0,
  turn: 0,
  last: null,
  ...fields,
});
function play(state: State, cap: number, dx: number, dy: number): State {
  const result = applyMove(state, state.turn, { cap, dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
const centre = { x: 300, y: 300 };

describe('the start', () => {
  it('is the same for a seed, near the diamond, and turned round for seat 1', () => {
    expect(initialState(1, 77)).toEqual(initialState(1, 77));
    expect(initialState(0, 77).caps).not.toEqual(initialState(0, 78).caps);
    for (let seed = 1; seed < 200; seed++) {
      const { caps, turn, shots, last } = initialState(1, seed);
      expect([turn, shots, last]).toEqual([1, 0, null]);
      START.forEach((p, i) => {
        expect(Math.abs(caps[i]!.x - p.x)).toBeLessThanOrEqual(START_VARIATION);
        expect(Math.abs(caps[i]!.y - p.y)).toBeLessThanOrEqual(START_VARIATION);
        expect(caps[i + 4]).toEqual({ x: 600 - caps[i]!.x, y: 600 - caps[i]!.y });
        // Nobody starts outside the first smaller platform.
        expect(isOn(caps[i]!, radiusAt(6))).toBe(true);
      });
    }
  });
});

describe('a move', () => {
  const state = at(board([centre], [{ x: 300, y: 100 }]));
  it('counts the shot, passes the turn and keeps what the replay needs', () => {
    const next = play(state, 0, 100, 0);
    expect(next).toMatchObject({ shots: 1, turn: 1 });
    expect(next.last).toEqual({ seat: 0, cap: 0, dx: 100, dy: 0, before: state.caps });
  });
  it.each([
    ['not_your_turn', 1, 0, 100, 0],
    ['invalid_cap', 0, 1, 100, 0], // Out.
    ['invalid_cap', 0, 4, 100, 0], // The rival's.
    ['invalid_cap', 0, -1, 100, 0],
    ['invalid_move', 0, 0, 100.5, 0],
    ['too_weak', 0, 0, 31, 0],
    ['too_strong', 0, 0, 1000, 1],
  ] as const)('is refused: %s', (reason, seat, cap, dx, dy) => {
    expect(applyMove(state, seat, { cap, dx, dy })).toEqual({ ok: false, reason });
  });
  it('is read only in its exact form', () => {
    const move = { cap: 3, dx: -5, dy: 900 };
    expect(capSumo.parseMove(capSumo.encodeMove(move))).toEqual(move);
    for (const bad of [{ ...move, cap: 4 }, { ...move, dx: 0.5 }, { ...move, seat: 1 }, null, {}])
      expect(capSumo.parseMove(bad)).toBeUndefined();
  });
  it('never leaves the range when a pull is rounded', () => {
    for (let i = 0; i < 360; i++) {
      for (const length of [32, 1000]) {
        const { dx, dy } = roundedShot(0, Math.cos(i) * length, Math.sin(i) * length);
        const d2 = dx * dx + dy * dy;
        expect(d2).toBeGreaterThanOrEqual(32 ** 2);
        expect(d2).toBeLessThanOrEqual(1000 ** 2);
      }
    }
  });
});

describe('the end', () => {
  it('comes when a player has no caps left', () => {
    const state = play(at(board([{ x: 480, y: 300 }], [{ x: 570, y: 300 }])), 0, 1000, 0);
    expect(outcome(state)).toEqual({ winner: 0 });
    expect(applyMove(state, 1, { cap: 0, dx: 100, dy: 0 })).toEqual({
      ok: false,
      reason: 'finished',
    });
    expect(legalMoves(state)).toEqual([]);
  });
  it('can be the shooter’s own fault', () => {
    const state = play(at(board([{ x: 550, y: 300 }], [centre])), 0, 1000, 0);
    expect(outcome(state)).toEqual({ winner: 1 });
  });
  it.each([0, 1] as const)(
    'goes against the shooter, seat %i, if both fall in one shot',
    (turn) => {
      const pair = [[{ x: 560, y: 300 }], [{ x: 570, y: 364 }]] as const;
      const caps =
        turn === 0 ? board([...pair[0]], [...pair[1]]) : board([...pair[1]], [...pair[0]]);
      const state = play(at(caps, { turn }), 0, 800, 600);
      expect([capsLeft(state.caps, 0), capsLeft(state.caps, 1)]).toEqual([0, 0]);
      expect(outcome(state)).toEqual({ winner: turn === 0 ? 1 : 0 });
    },
  );
  it('goes against the shooter if the shrinking takes both last caps', () => {
    const caps = board([{ x: 300, y: 580 }], [{ x: 300, y: 20 }]);
    const early = play(at(caps, { shots: 4 }), 0, 32, 0);
    expect(outcome(early)).toBeNull();
    const state = play(at(caps, { shots: 5 }), 0, 32, 0);
    expect(state.caps.every((p) => p === null)).toBe(true);
    expect(outcome(state)).toEqual({ winner: 1 });
  });
  it('comes at the shot limit: more caps win, the same number is a draw', () => {
    const low = { x: 300, y: 380 },
      high = { x: 300, y: 220 };
    const last = { shots: SHOT_LIMIT - 1 };
    expect(outcome(at(board([low], [high]), last))).toBeNull();
    expect(outcome(play(at(board([low], [high]), last), 0, 32, 0))).toBe('draw');
    const more = at(board([low], [high, { x: 380, y: 300 }]), last);
    expect(outcome(play(more, 0, 32, 0))).toEqual({ winner: 1 });
  });
});

describe('whole matches', () => {
  it('always end, with every cap at rest in a legal place', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const states = playMatch(seed);
      const end = states.at(-1)!;
      expect(outcome(end)).not.toBeNull();
      expect(end.shots).toBeLessThanOrEqual(SHOT_LIMIT);
      for (const [n, { caps, shots }] of states.entries()) {
        expect(caps).toHaveLength(8);
        const on = caps.filter((p) => p !== null);
        for (const [i, p] of on.entries()) {
          expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
          expect(isOn(p, radiusAt(shots))).toBe(true);
          for (const q of on.slice(0, i))
            expect((p.x - q.x) ** 2 + (p.y - q.y) ** 2).toBeGreaterThanOrEqual((2 * CAP) ** 2);
        }
        // A cap that is out stays out.
        if (n) caps.forEach((p, i) => p && expect(states[n - 1]!.caps[i]).not.toBeNull());
      }
    }
  }, 30_000);
  it('survive JSON unchanged', () => {
    const state = playMatch(3).at(-1)!;
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
  it('offer only legal moves', () => {
    const state = playMatch(5).at(-3)!;
    const moves = legalMoves(state);
    expect(moves).toHaveLength(48 * capsLeft(state.caps, state.turn));
    for (const move of moves) expect(applyMove(state, state.turn, move).ok).toBe(true);
  });
});
