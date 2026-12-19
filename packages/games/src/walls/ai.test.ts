import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, pick, type BotLevel, type Seat } from '../engine';
import { createAi, HARD_BUDGET_MS, HARD_YIELD_CHANCE } from './ai';
import type { Move, State } from './engine';
import { WALL_RACE_VARIANT, WALLS_VARIANT, type WallsVariant } from './index';

/** Small seeded random source (mulberry32), so every run plays the same games. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hard's search at a fixed depth, so results don't depend on the machine's speed. */
const HARD_TEST_DEPTH = 2;
const MAX_PLIES = 400;

type Player = (state: State, seat: Seat, rng: () => number) => Move;

function players({ board, rules }: WallsVariant): Record<BotLevel, Player> {
  const ai = createAi(board, rules);
  return {
    easy: (state, seat, rng) => ai.chooseMove(state, seat, 'easy', rng),
    normal: (state, seat, rng) => ai.chooseMove(state, seat, 'normal', rng),
    hard: (state, seat, rng) => ai.searchMove(state, seat, { maxDepth: HARD_TEST_DEPTH, rng }),
  };
}

/** Plays one game between two bots; every move must be legal. Returns the winner's seat. */
function playGame(
  { rules }: WallsVariant,
  bots: readonly [Player, Player],
  starting: Seat,
  rng: () => number,
  onMove?: (before: State, after: State, move: Move) => void,
): Seat {
  let state = rules.initialState(starting);
  for (let ply = 0; ply < MAX_PLIES; ply++) {
    const outcome = rules.outcome(state);
    if (outcome && outcome !== 'draw') return outcome.winner;
    const seat = state.turn;
    const move = bots[seat](state, seat, rng);
    const result = rules.applyMove(state, seat, move);
    if (!result.ok)
      throw new Error(`ply ${ply}: illegal ${JSON.stringify(move)}: ${result.reason}`);
    onMove?.(state, result.state, move);
    state = result.state;
  }
  throw new Error('game too long');
}

/** A crowded mid-game board: 18 seeded walls, as in the rules' performance test. */
function crowded({ rules }: WallsVariant, pawns: [number, number]): State {
  const rng = seeded(7);
  let state: State = { ...rules.initialState(0), pawns };
  while (state.wallsLeft[0] + state.wallsLeft[1] > 2) {
    const walls = rules.legalMoves(state).filter((move) => move.kind === 'wall');
    const result = rules.applyMove(state, state.turn, pick(walls, rng));
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
  }
  return state;
}

describe.each([
  { name: 'walls', variant: WALLS_VARIANT, crowdedPawns: [49, 31] as [number, number] },
  { name: 'wall race', variant: WALL_RACE_VARIANT, crowdedPawns: [49, 51] as [number, number] },
])('$name bot', ({ variant, crowdedPawns }) => {
  const { board, rules } = variant;
  const ai = createAi(board, rules);
  const bots = players(variant);
  const state = (fields: Partial<State>): State => ({ ...rules.initialState(0), ...fields });
  const distance = (s: State, seat: Seat) =>
    board.distanceToGoal(board.blockedMask(s.walls), s.pawns[seat], board.goalRow(seat)) ?? 0;

  it('plays only legal moves at every level, in either seat, and games end', () => {
    const rng = seeded(20261204);
    for (const a of BOT_LEVELS) {
      for (const b of BOT_LEVELS) {
        for (const starting of [0, 1] as const) {
          expect([0, 1]).toContain(playGame(variant, [bots[a], bots[b]], starting, rng));
        }
      }
    }
  }, 120_000);

  it('takes a one-step win at every level', () => {
    // Seat 0's pawn one row from the top; seat 1's far from its goal.
    const near = state({ pawns: [10, board.starts[1]] });
    for (const level of BOT_LEVELS) {
      const move = ai.chooseMove(near, 0, level, seeded(1));
      if (level === 'easy') expect(move.kind).toBe('pawn');
      else expect(move).toEqual({ kind: 'pawn', to: 1 });
    }
  });

  it('walls an opponent one step from its goal (Normal and Hard)', () => {
    // Seat 1 to move, at its start; seat 0's pawn one row from the top.
    const threat = state({ pawns: [10, board.starts[1]], turn: 1 });
    for (const level of ['normal', 'hard'] as const) {
      const move = ai.chooseMove(threat, 1, level, seeded(2));
      expect(move.kind, level).toBe('wall');
      const after = rules.applyMove(threat, 1, move);
      expect(after.ok && distance(after.state, 0)).toBeGreaterThan(1);
    }
  });

  it('only moves its pawn on Easy once its walls are gone', () => {
    const rng = seeded(3);
    const noWalls = state({ wallsLeft: [0, 10] });
    for (let i = 0; i < 50; i++) expect(ai.chooseMove(noWalls, 0, 'easy', rng).kind).toBe('pawn');
  });

  it('never places a wall on Normal that slows itself more than the opponent', () => {
    const rng = seeded(4);
    let walls = 0;
    const check = (before: State, after: State, move: Move) => {
      if (move.kind !== 'wall') return;
      walls++;
      const seat = before.turn;
      const opponent = seat === 0 ? 1 : 0;
      const gain = distance(after, opponent) - distance(before, opponent);
      const cost = distance(after, seat) - distance(before, seat);
      expect(gain).toBeGreaterThanOrEqual(cost);
    };
    for (let game = 0; game < 6; game++) {
      playGame(variant, [bots.normal, bots.normal], (game % 2) as Seat, rng, check);
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('wins most games on Hard against Easy, and holds its own against Normal', () => {
    const rng = seeded(5);
    const score = (opponent: Player, games: number) => {
      let won = 0;
      for (let game = 0; game < games; game++) {
        // Hard plays seat 0 and seat 1 in turn, and each starts half the games.
        const hardSeat = (game % 2) as Seat;
        const seats: [Player, Player] =
          hardSeat === 0 ? [bots.hard, opponent] : [opponent, bots.hard];
        if (playGame(variant, seats, ((game >> 1) % 2) as Seat, rng) === hardSeat) won++;
      }
      return won;
    };
    expect(score(bots.easy, 8)).toBeGreaterThanOrEqual(7);
    expect(score(bots.normal, 8)).toBeGreaterThanOrEqual(4);
  }, 120_000);

  it('chooses a Hard move on a crowded board within its time budget', () => {
    const crowdedState = crowded(variant, crowdedPawns);
    const started = Date.now();
    const move = ai.chooseMove(crowdedState, crowdedState.turn, 'hard', seeded(6));
    const elapsed = Date.now() - started;
    expect(rules.applyMove(crowdedState, crowdedState.turn, move).ok).toBe(true);
    // Loose bound so slow CI runners don't flake; the measured figure is in the failure message.
    expect(elapsed, `${elapsed.toFixed(0)} ms`).toBeLessThan(HARD_BUDGET_MS + 250);
  });
});

describe('wall race standoff', () => {
  const { board, rules } = WALL_RACE_VARIANT;
  const ai = createAi(board, rules);
  // The bottom row's exits are at columns 2, 7 and 8, and the column-2 one leads into a pocket
  // one wall seals. Whoever steps in first gets sealed, and both pawns need that corridor: a
  // mutual zugzwang where each side waits by shuffling sideways.
  const standoff = (wallsLeft: [number, number]): State => ({
    pawns: [92, 94],
    walls: { h: [0, 5, 15, 19, 38, 66, 72, 75, 77], v: [65] },
    wallsLeft,
    turn: 0,
    last: null,
  });
  /** Plies Hard vs Hard takes to finish from the position, or null if not within `plies`. */
  function play(
    state: State,
    rng: () => number,
    { plies = 200, yieldChance = HARD_YIELD_CHANCE }: { plies?: number; yieldChance?: number } = {},
  ): number | null {
    for (let ply = 0; ply < plies; ply++) {
      if (rules.outcome(state)) return ply;
      const move = ai.searchMove(state, state.turn, { maxDepth: 3, rng, yieldChance });
      const result = rules.applyMove(state, state.turn, move);
      if (!result.ok) throw new Error(`ply ${ply}: ${result.reason}`);
      state = result.state;
    }
    return null;
  }

  it('shuffles forever when Hard never yields', () => {
    // The same position comes back every six plies; 36 is plenty to show it never ends.
    expect(play(standoff([7, 7]), seeded(8), { plies: 36, yieldChance: 0 })).toBeNull();
  }, 30_000);

  it('breaks the standoff on Hard, so the game ends', () => {
    for (const wallsLeft of [
      [7, 7],
      [5, 5],
    ] as [number, number][]) {
      for (const seed of [1, 2, 3]) {
        expect(play(standoff(wallsLeft), seeded(seed)), `${wallsLeft} seed ${seed}`).not.toBeNull();
      }
    }
  }, 60_000);
});

describe('hard never yields a forced win', () => {
  const { board, rules } = WALLS_VARIANT;
  const ai = createAi(board, rules);
  const won = (s: State, seat: Seat) => {
    const outcome = rules.outcome(s);
    return outcome !== null && outcome !== 'draw' && outcome.winner === seat;
  };
  /** Seat 0, to move with `plies` left (odd), reaches its goal whatever seat 1 does. */
  function forcedWin(s: State, plies: number): boolean {
    return rules.pawnTargets(s, 0).some((to) => {
      const result = rules.applyMove(s, 0, { kind: 'pawn', to });
      return (
        result.ok && (won(result.state, 0) || (plies >= 3 && survives(result.state, plies - 1)))
      );
    });
  }
  /** Every seat 1 move, seat 1 to move with `plies` left, still loses. */
  function survives(s: State, plies: number): boolean {
    return rules.legalMoves(s).every((move) => {
      const result = rules.applyMove(s, 1, move);
      return !result.ok || (!won(result.state, 1) && forcedWin(result.state, plies - 1));
    });
  }

  it('plays a winning wait even when it would always yield', () => {
    // Seat 0 (r2c7, two steps from the top) has one wall; seat 1 one wall. Stepping up to
    // square 16 lets seat 1 wall it in; stepping right to 26, which doesn't shorten the path,
    // wins by force within five plies. Hard at depth 5 sees the win.
    const position: State = {
      pawns: [25, 49],
      walls: { h: [31], v: [7, 22, 25] },
      wallsLeft: [1, 1],
      turn: 0,
      last: { kind: 'pawn', to: 49 },
    };
    const wait: Move = { kind: 'pawn', to: 26 };
    const after = rules.applyMove(position, 0, wait);
    if (!after.ok) throw new Error(after.reason);
    const distance = (s: State) =>
      board.distanceToGoal(board.blockedMask(s.walls), s.pawns[0], board.goalRow(0));
    expect(distance(after.state)).toBe(distance(position)); // A wait…
    expect(survives(after.state, 4)).toBe(true); // …that wins whatever seat 1 does.
    for (const seed of [1, 2, 3]) {
      const move = ai.searchMove(position, 0, { maxDepth: 5, rng: seeded(seed), yieldChance: 1 });
      expect(move, `seed ${seed}`).toEqual(wait);
    }
  }, 60_000);
});
