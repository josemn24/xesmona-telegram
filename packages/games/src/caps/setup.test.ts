import { describe, expect, it } from 'vitest';
import {
  caps,
  FORMATION_IDS,
  KICKOFF_MAX_SHOT,
  KICKOFF_VARIATION,
  TEAM,
  applyMove,
  awaiting,
  initialState,
  isSetup,
  layout,
  legalMoves,
  maxShot,
  type CapsMove,
  type FormationId,
  type Layout,
  type State,
} from './index';
import { BOT_LEVELS, type Seat } from '../engine';
import { chooseMove } from './ai';

const SEED = 4242;
const setupState = (starting: Seat = 0) => initialState(starting, undefined, SEED, true);

function play(state: State, seat: Seat, move: CapsMove) {
  const result = applyMove(state, seat, move);
  if (!result.ok) throw Error(result.reason);
  return result.state;
}
function chosen(a: FormationId, b: FormationId, starting: Seat = 0, first: Seat = 0) {
  const second: Seat = first === 0 ? 1 : 0;
  const order = first === 0 ? [a, b] : [b, a];
  const s = play(setupState(starting), first, { formation: order[0]! });
  return play(s, second, { formation: order[1]! });
}
// The kick-off layout the engine draws from a seed, as in restart().
function expected(a: Layout, b: Layout, seed = SEED) {
  return layout([a, b], () => {
    seed = (seed * 16807) % 2147483647;
    return Math.floor((seed / 2147483647) * (2 * KICKOFF_VARIATION + 1)) - KICKOFF_VARIATION;
  });
}

describe('Cap Football setup (ADR 0023)', () => {
  it('starts a setup round with no pieces, both seats awaited', () => {
    const s = setupState(1);
    expect(isSetup(s)).toBe(true);
    expect(s.formations).toEqual([null, null]);
    expect(s.caps).toEqual([]);
    expect(s.starting).toBe(1);
    expect(s.formationSeed).toBe(SEED);
    expect(awaiting(s)).toEqual([0, 1]);
    expect(caps.outcome(s)).toBeNull();
  });

  it('lets either seat choose first, never refusing not_your_turn', () => {
    for (const first of [0, 1] as const) {
      const s = setupState(0);
      const after = play(s, first, { formation: 'diamond' });
      expect(after.formations[first]).toBe('diamond');
      expect(after.caps).toEqual([]);
      expect(after.turn).toBe(first === 0 ? 1 : 0);
      expect(awaiting(after)).toEqual([first === 0 ? 1 : 0]);
    }
  });

  it('refuses a second choice, a choice after setup and a shot during setup', () => {
    const s = play(setupState(), 0, { formation: 'attacking' });
    expect(applyMove(s, 0, { formation: 'diamond' })).toEqual({
      ok: false,
      reason: 'already_chosen',
    });
    expect(applyMove(s, 1, { cap: 0, dx: 100, dy: 0 })).toEqual({ ok: false, reason: 'not_ready' });
    expect(applyMove(s, 0, { cap: 0, dx: 100, dy: 0 })).toEqual({ ok: false, reason: 'not_ready' });
    const ready = play(s, 1, { formation: 'defensive' });
    expect(applyMove(ready, 1, { formation: 'balanced' })).toEqual({
      ok: false,
      reason: 'already_chosen',
    });
  });

  it('refuses F3 and unknown formations even when called directly', () => {
    const s = setupState();
    for (const formation of ['f3', 'wall']) {
      expect(applyMove(s, 0, { formation } as unknown as CapsMove)).toEqual({
        ok: false,
        reason: 'invalid_move',
      });
    }
  });

  it.each(FORMATION_IDS)('places %s against every formation from the round seed', (a) => {
    for (const b of FORMATION_IDS) {
      const s = chosen(a, b, 1);
      const { caps: pieces, ball } = expected(a, b);
      expect(isSetup(s)).toBe(false);
      expect(s.caps).toEqual(pieces);
      expect(s.ball).toEqual(ball);
      expect(s.turn).toBe(1);
      expect(s.isKickoff).toBe(true);
      expect(maxShot(s)).toBe(KICKOFF_MAX_SHOT);
      expect(s.shots).toBe(0);
      expect(s.last).toBeNull();
      expect(awaiting(s)).toEqual([1]);
    }
  });

  it('gives the same state whichever seat chooses first', () => {
    for (const starting of [0, 1] as const) {
      expect(chosen('balanced', 'diamond', starting, 0)).toEqual(
        chosen('balanced', 'diamond', starting, 1),
      );
    }
  });

  it('restarts each team in its own formation after a goal', () => {
    let s = chosen('attacking', 'diamond');
    const seed = s.formationSeed;
    // Clear the way and put the ball on the top goal line: any push upwards scores for seat 0.
    s = {
      ...s,
      caps: s.caps.map((p, i) =>
        i === 0 ? { x: 300, y: 80 } : i < TEAM ? p : { x: 60 + 100 * (i - TEAM), y: 400 },
      ),
      ball: { x: 300, y: 20 },
      isKickoff: false,
      shots: 3,
    };
    const after = play(s, 0, { cap: 0, dx: 0, dy: -1000 });
    expect(after.score).toEqual([1, 0]);
    expect(after.formations).toEqual(['attacking', 'diamond']);
    expect(after.caps).toEqual(expected('attacking', 'diamond', seed).caps);
    expect(after.isKickoff).toBe(true);
    expect(after.turn).toBe(1);
  });

  it('plays a state saved before formations as F3 for both teams', () => {
    const legacy = initialState(1, undefined, SEED) as Partial<State>;
    delete legacy.formations;
    delete legacy.starting;
    const old = legacy as State;
    expect(isSetup(old)).toBe(false);
    expect(awaiting(old)).toEqual([1]);
    expect(legalMoves(old)).toHaveLength(240);
    const next = play(old, 1, { cap: 0, dx: 0, dy: 400 });
    expect(next.formations).toEqual(['f3', 'f3']);
    expect(next.starting).toBe(1);
  });

  it('offers the four formations to the seat in turn during setup', () => {
    const s = setupState(0);
    expect(legalMoves(s)).toEqual(FORMATION_IDS.map((formation) => ({ formation })));
    const after = play(s, 0, { formation: 'balanced' });
    expect(legalMoves(after)).toEqual(FORMATION_IDS.map((formation) => ({ formation })));
    expect(legalMoves(play(after, 1, { formation: 'balanced' }))).toHaveLength(240);
  });

  it('parses formation moves strictly and treats them as simultaneous', () => {
    for (const formation of FORMATION_IDS) {
      expect(caps.parseMove({ formation })).toEqual({ formation });
      expect(caps.encodeMove({ formation })).toEqual({ formation });
      expect(caps.simultaneous({ formation })).toBe(true);
    }
    expect(caps.simultaneous({ cap: 0, dx: 100, dy: 0 })).toBe(false);
    for (const bad of [
      { formation: 'f3' },
      { formation: 'wall' },
      { formation: 'balanced', extra: 1 },
      { formation: 'balanced', cap: 0, dx: 100, dy: 0 },
      { formation: 1 },
    ])
      expect(caps.parseMove(bad)).toBeUndefined();
    expect(caps.encodeMove({ cap: 1, dx: 2, dy: 3 })).toEqual({ cap: 1, dx: 2, dy: 3 });
  });

  it('opens every round in the setup, with nothing placed yet', () => {
    for (const starting of [0, 1] as const) {
      const s = caps.initialState(starting, undefined, SEED);
      expect(s.formations).toEqual([null, null]);
      expect(isSetup(s)).toBe(true);
      expect(s.caps).toEqual([]);
      expect(caps.awaiting(s)).toEqual([0, 1]);
    }
  });
});

describe('Cap Football bot formation (ADR 0023)', () => {
  const draws =
    (...values: number[]) =>
    () =>
      values.shift() ?? 0;

  it('picks each formation at random from the server source', () => {
    for (const [i, formation] of FORMATION_IDS.entries()) {
      const r = (i + 0.5) / FORMATION_IDS.length;
      expect(chooseMove(setupState(), 1, 'hard', draws(r))).toEqual({ formation });
    }
  });

  it('never depends on the human’s choice', () => {
    for (const level of BOT_LEVELS) {
      const picks = FORMATION_IDS.map((human) =>
        chooseMove(play(setupState(), 0, { formation: human }), 1, level, draws(0.6)),
      );
      expect(new Set(picks.map((m) => JSON.stringify(m))).size).toBe(1);
    }
  });

  it('completes the setup with its choice and shoots once the pieces are placed', () => {
    const s = play(setupState(0), 0, { formation: 'balanced' });
    const choice = chooseMove(s, 1, 'normal', draws(0.99));
    expect(choice).toEqual({ formation: 'diamond' });
    const ready = play(s, 1, choice);
    expect(ready.turn).toBe(0);
    const shot = chooseMove({ ...ready, turn: 1 }, 1, 'normal', draws(0.5));
    expect('cap' in shot).toBe(true);
  });
});
