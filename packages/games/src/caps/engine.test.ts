import { describe, expect, it } from 'vitest';
import {
  caps,
  MAX_SHOT,
  TEAM,
  applyMove,
  initialState,
  layout,
  mirror,
  maxShot,
  KICKOFF_MAX_SHOT,
  outcome,
  type Move,
  type State,
} from './index';
import { examples } from './fixtures';

const move = { cap: 1, dx: 137, dy: 101 };

describe('Cap Football', () => {
  it('places a seeded symmetric Balanced within 12 units of each line without setup', () => {
    const base = layout(['balanced', 'balanced']);
    expect(base.caps.slice(0, 5)).toEqual([
      { x: 300, y: 928 },
      { x: 220, y: 880 },
      { x: 380, y: 880 },
      { x: 175, y: 660 },
      { x: 425, y: 660 },
    ]);
    const positions = new Set<string>();
    for (let i = 1; i <= 100; i++) {
      const s = initialState(0, undefined, i * 192713);
      expect(s.ball).toEqual({ x: 300, y: 500 });
      expect(s.caps[0]).toEqual(base.caps[0]);
      expect(s.caps.slice(5)).toEqual(s.caps.slice(0, 5).map(mirror));
      for (const j of [1, 3]) {
        const { x, y } = s.caps[j]!;
        expect(s.caps[j + 1]).toEqual({ x: 600 - x, y });
        expect(Math.abs(x - base.caps[j]!.x)).toBeLessThanOrEqual(12);
        expect(Math.abs(y - base.caps[j]!.y)).toBeLessThanOrEqual(12);
      }
      positions.add(JSON.stringify(s.caps));
    }
    expect(positions.size).toBeGreaterThan(90);
  });
  it.each([0, 1] as const)('limits only the first shot of seat %i, even if it misses', (seat) => {
    const start = initialState(seat);
    expect(maxShot(start)).toBe(460);
    expect(applyMove(start, seat, { cap: 3, dx: 871, dy: -491 })).toEqual({
      ok: false,
      reason: 'too_strong',
    });
    const next = applyMove(start, seat, { cap: 0, dx: KICKOFF_MAX_SHOT, dy: 0 });
    if (!next.ok) throw Error(next.reason);
    expect(next.state.isKickoff).toBe(false);
    expect(next.state.formationSeed).toBe(start.formationSeed);
    expect(applyMove(next.state, next.state.turn, { cap: 0, dx: 1000, dy: 0 }).ok).toBe(true);
    expect(applyMove(next.state, next.state.turn, { cap: 0, dx: 1000, dy: 1 }).ok).toBe(false);
  });
  it('accepts free aim and rejects untrusted input', () => {
    expect(caps.parseMove(caps.encodeMove(move))).toEqual(move);
    for (const v of [
      undefined,
      null,
      5,
      {},
      [],
      { ...move, cap: -1 },
      { ...move, cap: TEAM },
      { ...move, dx: 0.1 },
      { ...move, dy: NaN },
      { ...move, seat: 1 },
    ])
      expect(caps.parseMove(v)).toBeUndefined();
    const state = initialState(0);
    const moves = caps.legalMoves(state);
    expect(moves).toHaveLength(240);
    expect(moves).not.toContainEqual(move);
    for (const m of [...moves, move]) expect(applyMove(state, 0, m).ok).toBe(true);
    expect(typeof caps.chooseMove).toBe('function');
  });
  it('bounds strength in both axes and checks the owner', () => {
    const s = initialState(0);
    const play = (m: Partial<Move>) => applyMove(s, 0, { ...move, ...m });
    expect(play({ dx: MAX_SHOT, dy: 1 })).toEqual({ ok: false, reason: 'too_strong' });
    expect(play({ dx: 1, dy: 1 })).toEqual({ ok: false, reason: 'too_weak' });
    expect(play({ cap: 5 })).toEqual({ ok: false, reason: 'invalid_cap' });
    expect(applyMove(s, 1, move)).toEqual({ ok: false, reason: 'not_your_turn' });
  });
  it('only moves the second player’s piece and keeps one before image', () => {
    const s = initialState(1, undefined, 787);
    const next = applyMove(s, 1, { cap: 2, dx: 35, dy: 0 });
    if (!next.ok) throw Error(next.reason);
    expect(next.state.turn).toBe(0);
    expect(next.state.caps[7]!.x).toBeGreaterThan(s.caps[7]!.x);
    expect(next.state.caps[2]).toEqual(s.caps[2]);
    const again = applyMove(next.state, 0, move);
    if (!again.ok) throw Error(again.reason);
    expect(again.state.last?.before).toEqual({ caps: next.state.caps, ball: next.state.ball });
    expect(s).toEqual(initialState(1, undefined, 787));
  });
  function goal(own: boolean, fields: Partial<State> = {}) {
    const { before, shot } = examples.find((e) => e.name === 'goal')!;
    const position = { ...before, caps: [...before.caps] };
    if (own) [position.caps[0], position.caps[5]] = [position.caps[5]!, position.caps[0]!];
    const turn = own ? 1 : 0;
    const result = applyMove(
      {
        ...initialState(turn, undefined, 1234),
        shots: 2,
        isKickoff: false,
        ...position,
        ...fields,
      },
      turn,
      shot,
    );
    if (!result.ok) throw Error(result.reason);
    return result.state;
  }
  it('counts an own goal for the opponent and always passes the turn', () => {
    for (const own of [false, true]) {
      const s = goal(own);
      expect(s).toMatchObject({ isKickoff: true, turn: own ? 0 : 1, score: [1, 0], shots: 3 });
      expect(outcome(s)).toBeNull();
      expect(s).toEqual(goal(own));
      expect(s.caps).not.toEqual(initialState(0, undefined, 1234).caps);
      expect(applyMove(s, s.turn, { cap: 2, dx: 460, dy: 1 })).toEqual({
        ok: false,
        reason: 'too_strong',
      });
    }
  });
  it('counts the second goal, including on shot 60, before deciding a winner or draw', () => {
    for (const s of [goal(false, { score: [1, 1] }), goal(false, { shots: 59 })]) {
      expect(outcome(s)).toEqual({ winner: 0 });
      expect(caps.legalMoves(s)).toEqual([]);
      expect(applyMove(s, 1, move)).toEqual({ ok: false, reason: 'finished' });
    }
    expect(outcome(goal(true, { shots: 59, score: [0, 1] }))).toBe('draw');
  });
});
