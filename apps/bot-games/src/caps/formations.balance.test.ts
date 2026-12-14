// Formation balance (ADR 0023, point 8). Run separately from CI with CAPS_BALANCE=1; it takes a
// few minutes. Bots of the same level play every formation pair in both kick-off orders, from
// seeded rounds that start with the formation setup.
import { BOT_LEVELS, type BotLevel, type Seat } from '@xesmona/games';
import {
  caps,
  initialState,
  DEFAULT_FORMATION,
  FORMATION_IDS,
  type CapsMove,
  type FormationId,
  type State,
} from '@xesmona/games/caps';
import { expect, it } from 'vitest';

const GAMES = 200;
const DEFAULT_MIRROR_GAMES = 600;

function stream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function play(state: State, seat: Seat, move: CapsMove) {
  const result = caps.applyMove(state, seat, move);
  if (!result.ok) throw Error(result.reason);
  return result.state;
}

interface Tally {
  games: number;
  /** Points of seat 0, which takes the first kick-off: a win is 1, a draw ½. */
  points: number;
  kickoffs: number;
  /** Goals scored by the kick-off itself. */
  direct: number;
  /** Kick-offs conceded on the very next shot. */
  reply: number;
  own: number;
  shots: number;
}

function series(first: FormationId, second: FormationId, level: BotLevel, games: number): Tally {
  const t: Tally = { games, points: 0, kickoffs: 0, direct: 0, reply: 0, own: 0, shots: 0 };
  const master = stream(0x5eed + FORMATION_IDS.indexOf(first) * 31 + FORMATION_IDS.indexOf(second));
  for (let g = 0; g < games; g++) {
    const seed = 1 + Math.floor(master() * 2147483646);
    const rngs = [stream(master() * 4294967296), stream(master() * 4294967296)] as const;
    let state = initialState(0, undefined, seed, true);
    state = play(play(state, 0, { formation: first }), 1, { formation: second });
    let afterKickoff = false;
    while (!caps.outcome(state)) {
      const turn = state.turn;
      const next = play(state, turn, caps.chooseMove(state, turn, level, rngs[turn]));
      const scored = next.score[turn]! > state.score[turn]!;
      if (state.isKickoff) {
        t.kickoffs++;
        if (scored) t.direct++;
      } else if (afterKickoff && scored) t.reply++;
      if (next.score[1 - turn]! > state.score[1 - turn]!) t.own++;
      afterKickoff = state.isKickoff;
      t.shots++;
      state = next;
    }
    const result = caps.outcome(state);
    t.points += result === 'draw' ? 0.5 : result?.winner === 0 ? 1 : 0;
  }
  return t;
}

const pct = (part: number, whole: number) => Math.round((1000 * part) / whole) / 10;

it.runIf(process.env.CAPS_BALANCE === '1')(
  'keeps every formation matchup within ADR 0023’s criteria',
  () => {
    const runs = new Map<string, Tally>();
    for (const a of FORMATION_IDS)
      for (const b of FORMATION_IDS)
        for (const level of BOT_LEVELS) {
          const games = a === b && a === DEFAULT_FORMATION ? DEFAULT_MIRROR_GAMES : GAMES;
          runs.set(`${a}/${b}/${level}`, series(a, b, level, games));
        }
    const rows = [...runs].map(([key, t]) => ({
      key,
      games: t.games,
      kickOffSide: pct(t.points, t.games),
      reply: pct(t.reply, t.kickoffs),
      direct: t.direct,
      shotsPerGame: Math.round((10 * t.shots) / t.games) / 10,
    }));
    console.table(rows);

    for (const t of runs.values()) expect.soft(t.direct).toBe(0);
    // Each matchup, averaged over both kick-off orders and all levels: 42–58 points.
    for (const [i, a] of FORMATION_IDS.entries())
      for (const b of FORMATION_IDS.slice(i + 1)) {
        let points = 0,
          games = 0;
        for (const level of BOT_LEVELS) {
          const asFirst = runs.get(`${a}/${b}/${level}`)!;
          const asSecond = runs.get(`${b}/${a}/${level}`)!;
          points += asFirst.points / asFirst.games + 1 - asSecond.points / asSecond.games;
          games += 2;
        }
        const score = (100 * points) / games;
        console.log(`${a} vs ${b}: ${score.toFixed(1)} points for ${a}`);
        expect.soft(score, `${a} vs ${b}`).toBeGreaterThanOrEqual(42);
        expect.soft(score, `${a} vs ${b}`).toBeLessThanOrEqual(58);
      }
    // The default formation's mirror match, the most common one.
    let points = 0,
      games = 0;
    for (const level of BOT_LEVELS) {
      const t = runs.get(`${DEFAULT_FORMATION}/${DEFAULT_FORMATION}/${level}`)!;
      expect.soft(pct(t.reply, t.kickoffs), `reply in ${level}`).toBeLessThanOrEqual(15);
      points += t.points;
      games += t.games;
    }
    expect.soft(pct(points, games)).toBeGreaterThanOrEqual(45);
    expect.soft(pct(points, games)).toBeLessThanOrEqual(55);
  },
  900_000,
);
