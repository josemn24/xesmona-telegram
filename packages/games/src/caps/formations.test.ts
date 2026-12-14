import { describe, expect, it } from 'vitest';
import {
  CAP,
  HEIGHT,
  KICKOFF_VARIATION,
  TEAM,
  WIDTH,
  FORMATION_IDS,
  DEFAULT_FORMATION,
  initialState,
  kickoff,
  layout,
  mirror,
  team,
  type Layout,
  type Point,
  type State,
  type CapsMove,
  KICKOFF_MAX_SHOT,
  applyMove,
  outcome,
  roundedShot,
  simulate,
} from './index';
import { chooseMove } from './ai';
import type { Seat } from '../engine';

// ADR 0023, seat 0: keeper, then pieces 1–4 in engine order.
const BASE: Record<Layout, Point[]> = {
  f3: [
    { x: 300, y: 928 },
    { x: 205, y: 790 },
    { x: 395, y: 790 },
    { x: 120, y: 645 },
    { x: 480, y: 645 },
  ],
  balanced: [
    { x: 300, y: 928 },
    { x: 220, y: 880 },
    { x: 380, y: 880 },
    { x: 175, y: 660 },
    { x: 425, y: 660 },
  ],
  attacking: [
    { x: 300, y: 928 },
    { x: 300, y: 815 },
    { x: 195, y: 665 },
    { x: 405, y: 665 },
    { x: 300, y: 665 },
  ],
  defensive: [
    { x: 300, y: 928 },
    { x: 300, y: 795 },
    { x: 150, y: 795 },
    { x: 450, y: 795 },
    { x: 300, y: 700 },
  ],
  diamond: [
    { x: 300, y: 928 },
    { x: 300, y: 820 },
    { x: 135, y: 720 },
    { x: 465, y: 720 },
    { x: 300, y: 650 },
  ],
};
const ALL: Layout[] = ['f3', ...FORMATION_IDS];
const zero = [0, 0, 0, 0];

describe('Cap Football formations (ADR 0023)', () => {
  it('offers four formations with Balanced as the default, and F3 only internally', () => {
    expect(FORMATION_IDS).toEqual(['balanced', 'attacking', 'defensive', 'diamond']);
    expect(DEFAULT_FORMATION).toBe('balanced');
    expect(FORMATION_IDS).not.toContain('f3');
  });

  it.each(ALL)('places %s at its base coordinates for both seats', (id) => {
    for (const other of ALL) {
      const { caps, ball } = layout([id, other]);
      expect(caps).toHaveLength(2 * TEAM);
      expect(caps.slice(0, TEAM)).toEqual(BASE[id]);
      expect(caps.slice(TEAM)).toEqual(BASE[other].map(mirror));
      expect(ball).toEqual({ x: 300, y: 500 });
    }
  });

  it('keeps today’s F3 kick-off for new rounds', () => {
    expect(kickoff()).toEqual(layout(['f3', 'f3']));
    const s = initialState(0, undefined, 192713);
    expect(s.caps.slice(TEAM)).toEqual(s.caps.slice(0, TEAM).map(mirror));
    expect(s.caps[0]).toEqual(BASE.f3[0]);
  });

  it('moves the outer pair by the first two offsets and mirrors its partner', () => {
    for (const id of ALL) {
      const moved = team(id, [7, -5, 0, 0]);
      const base = team(id, zero);
      const [left, right] = id === 'f3' || id === 'balanced' ? [3, 4] : [2, 3];
      expect(moved[left]).toEqual({ x: base[left]!.x + 7, y: base[left]!.y - 5 });
      expect(moved[right]).toEqual({ x: base[right]!.x - 7, y: base[right]!.y - 5 });
    }
  });

  it('moves pair defenders in x and y, central pieces in y only', () => {
    for (const id of ['f3', 'balanced'] as const) {
      const t = team(id, [0, 0, 6, -9]);
      expect(t[1]).toEqual({ x: BASE[id][1]!.x + 6, y: BASE[id][1]!.y - 9 });
      expect(t[2]).toEqual({ x: BASE[id][2]!.x - 6, y: BASE[id][2]!.y - 9 });
    }
    for (const id of ['attacking', 'defensive', 'diamond'] as const) {
      const t = team(id, [0, 0, 6, -9]);
      expect(t[1]).toEqual({ x: 300, y: BASE[id][1]!.y + 6 });
      expect(t[4]).toEqual({ x: 300, y: BASE[id][4]!.y - 9 });
    }
  });

  it.each(ALL)('keeps %s legal for every offset of ±12', (id) => {
    const r = KICKOFF_VARIATION;
    let closest = Infinity;
    const d = [0, 0, 0, 0];
    for (d[0] = -r; d[0] <= r; d[0]++)
      for (d[1] = -r; d[1] <= r; d[1]++)
        for (d[2] = -r; d[2] <= r; d[2]++)
          for (d[3] = -r; d[3] <= r; d[3]++) {
            const t = team(id, d);
            for (let a = 0; a < TEAM; a++) {
              const p = t[a]!;
              // Own half, clear of the halfway line, the side walls and the ball.
              if (p.y - HEIGHT / 2 < CAP || p.x < CAP || p.x > WIDTH - CAP)
                throw Error(`${id} ${d}`);
              if ((p.x - 300) ** 2 + (p.y - 500) ** 2 < 50 ** 2) throw Error(`${id} ${d}`);
              for (let b = 0; b < a; b++) {
                const q = t[b]!;
                closest = Math.min(closest, (p.x - q.x) ** 2 + (p.y - q.y) ** 2);
              }
            }
          }
    // Two touching caps are 64 apart; every formation keeps at least 71.
    expect(Math.sqrt(closest)).toBeGreaterThanOrEqual(71);
  });

  // A small sample of the stress scan behind CAPS_BALANCE=1 (apps/bot-games): the straight
  // central kick-off that scored against F3 must not score against the default formation.
  it.each(['attacking', 'defensive', 'diamond'] as const)(
    'gives %s no straight central goal from kick-off against Balanced',
    (attacker) => {
      for (const k of [-12, 0, 12])
        for (const l of [-12, 0, 12]) {
          const draws = [0, 0, k, l];
          const board = layout([attacker, 'balanced'], () => draws.shift()!);
          for (let dx = -85; dx <= 85; dx += 5) {
            const dy = -Math.sqrt(KICKOFF_MAX_SHOT ** 2 - dx * dx);
            const move = roundedShot(4, dx, dy, KICKOFF_MAX_SHOT);
            expect(simulate(board, { seat: 0, ...move }).goal).not.toBe(0);
          }
        }
    },
  );

  // A checksum of one seeded Normal game per formation pair: any change to formations, the bot
  // or physics changes the snapshot, so it shows up in review.
  it('plays the same seeded game for every formation pair', () => {
    const lcg = (seed: number) => () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const results: string[] = [];
    for (const a of FORMATION_IDS)
      for (const b of FORMATION_IDS) {
        const rngs = [lcg(11), lcg(29)];
        const play = (state: State, seat: Seat, move: CapsMove) => {
          const result = applyMove(state, seat, move);
          if (!result.ok) throw Error(result.reason);
          return result.state;
        };
        let state = initialState(0, undefined, 4242, true);
        state = play(play(state, 0, { formation: a }), 1, { formation: b });
        while (!outcome(state))
          state = play(
            state,
            state.turn,
            chooseMove(state, state.turn, 'normal', rngs[state.turn]!),
          );
        const last = state.last!;
        // The final shot and a sum of the positions it was taken from.
        const before = [...last.before.caps, last.before.ball].reduce(
          (sum, p, n) => sum + (n + 1) * (p.x * 1009 + p.y),
          0,
        );
        results.push(
          `${a}/${b} ${state.score.join('-')} in ${state.shots}; last ${last.seat}:${last.cap} ${last.dx},${last.dy} from ${before}`,
        );
      }
    expect(results).toMatchSnapshot();
  });
});
