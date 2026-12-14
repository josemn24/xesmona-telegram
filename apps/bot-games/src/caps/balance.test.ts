// Run separately from CI with CAPS_BALANCE=1. The positions depend only on the rules,
// never on the players being evaluated. Each player gets both sides of each position.
import { type BotLevel, type Seat } from '@xesmona/games';
import { caps, TEAM, maxShot, type State, type Move } from '@xesmona/games/caps';
import { expect, it } from 'vitest';

function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function play(state: State, move: Move) {
  const result = caps.applyMove(state, state.turn, move);
  if (!result.ok) throw Error(result.reason);
  return result.state;
}

function position(seed: number) {
  const rng = seeded(12013 + seed);
  let state = caps.initialState((seed % 2) as Seat, undefined, seed + 12013);
  // Start with several legal, roughly aimed shots, excluding resets after goals.
  for (let i = 0; i < 4 + (seed % 9); i++) {
    const cap = Math.floor(rng() * TEAM);
    const origin = state.caps[state.turn * TEAM + cap]!;
    const a = Math.atan2(state.ball.y - origin.y, state.ball.x - origin.x) + 0.3 * (rng() - 0.5);
    const power = Math.min(maxShot(state) - 1, 440 + rng() * 550);
    const next = play(state, {
      cap,
      dx: Math.round(Math.cos(a) * power),
      dy: Math.round(Math.sin(a) * power),
    });
    if (next.score[0] + next.score[1] === 0) state = next;
  }
  return state;
}

const trials = 340;
function series(upper: BotLevel, lower: BotLevel, positions: State[]) {
  const totals = { wins: 0, draws: 0, losses: 0, points: 0 };
  const stats = () => ({ shots: 0, contacts: 0, ownGoals: 0, kickoffs: 0, kickoffGoals: 0 });
  const players = { [upper]: stats(), [lower]: stats() };
  for (const [i, start] of positions.entries()) {
    for (const seat of [0, 1] as const) {
      let state = start;
      const random = seeded(93107 + i);
      while (!caps.outcome(state)) {
        const turn = state.turn;
        const level = turn === seat ? upper : lower;
        const counts = players[level]!;
        const next = play(state, caps.chooseMove(state, turn, level, random, trials));
        const goal = next.score[turn] > state.score[turn];
        const own = next.score[1 - turn]! > state.score[1 - turn]!;
        counts.shots++;
        if (state.isKickoff) counts.kickoffs++;
        if (state.isKickoff && goal) counts.kickoffGoals++;
        if (own) counts.ownGoals++;
        if (goal || own || state.ball.x !== next.ball.x || state.ball.y !== next.ball.y)
          counts.contacts++;
        state = next;
      }
      const result = caps.outcome(state);
      if (result === 'draw') totals.draws++;
      else if (result?.winner === seat) totals.wins++;
      else totals.losses++;
    }
  }
  totals.points = totals.wins + totals.draws / 2;
  console.log(upper, 'vs', lower, totals, players);
  return totals.points;
}

it.runIf(process.env.CAPS_BALANCE === '1')(
  'separates adjacent Cap Football levels and reports live latency',
  () => {
    const positions = Array.from({ length: 50 }, (_, i) => position(i));
    expect(positions.every((p) => p.shots > 0)).toBe(true);
    expect(new Set(positions.map((p) => JSON.stringify(p.caps))).size).toBe(50);
    const starts = Array.from({ length: 10 }, (_, i) =>
      caps.initialState(0, undefined, 52093 + i * 131071),
    );
    for (const [upper, lower] of [
      ['normal', 'easy'],
      ['hard', 'normal'],
    ] as const) {
      expect.soft(series(upper, lower, positions)).toBeGreaterThanOrEqual(60);
      console.log('From kick-off only');
      series(upper, lower, starts);
    }
    const elapsed = positions
      .map((state, i) => {
        const start = performance.now();
        const move = caps.chooseMove(state, state.turn, 'hard', seeded(93107 + i));
        const ms = performance.now() - start;
        play(state, move);
        return ms;
      })
      .sort((a, b) => a - b);
    console.log('Hard decisions (ms)', {
      median: (elapsed[24]! + elapsed[25]!) / 2,
      p95: elapsed[47],
      max: elapsed[49],
    });
  },
  180_000,
);

// Compare equal opponents separately from the difficulty ladder. Alternate the
// opening seat and use a separate stream for layouts and bot tie breaks.
it.runIf(process.env.CAPS_BALANCE === '1')(
  'checks opening goals and reports first-player results across F3 layouts',
  () => {
    for (const level of ['normal', 'hard'] as const) {
      const layouts = seeded(12730071);
      const random = seeded(93107);
      const games = level === 'hard' ? 100 : 500;
      let wins = 0,
        draws = 0,
        shots = 0,
        kickoffs = 0,
        goals = 0;
      for (let i = 0; i < games; i++) {
        const first = (i % 2) as Seat;
        let state = caps.initialState(first, undefined, 1 + Math.floor(layouts() * 2147483646));
        // The layout generator also uses Park–Miller. Reserve 4 draws for
        // each of up to 4 formations (including the final reset).
        for (let j = 0; j < 16; j++) layouts();
        while (!caps.outcome(state)) {
          const next = play(state, caps.chooseMove(state, state.turn, level, random, trials));
          if (state.isKickoff) {
            kickoffs++;
            if (next.score[0] !== state.score[0] || next.score[1] !== state.score[1]) goals++;
          }
          state = next;
        }
        shots += state.shots;
        const result = caps.outcome(state);
        if (result === 'draw') draws++;
        else if (result?.winner === first) wins++;
      }
      console.log(level, { games, wins, draws, kickoffs, goals, meanShots: shots / games });
      expect(goals).toBe(0);
      expect(wins).toBeGreaterThan(0);
      expect(wins + draws).toBeLessThan(games);
    }
  },
  180_000,
);
