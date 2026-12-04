import { describe, expect, it } from 'vitest';
import { pick, type Seat } from '../engine';
import {
  applyMove,
  canPlaceWall,
  initialState,
  legalMoves,
  outcome,
  pawnTargets,
  type Move,
  type State,
} from './engine';
import {
  ANCHORS,
  ANCHOR_COUNT,
  SQUARES,
  WALLS_PER_PLAYER,
  blockedMask,
  goalRow,
  hasPath,
  shortestPath,
} from './paths';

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

const key = (move: Move) =>
  move.kind === 'pawn' ? `p${move.to}` : `${move.orientation}${move.at}`;

/** Half the time a random legal move, otherwise a step along a shortest path, so games end. */
function nextMove(state: State, legal: Move[], rng: () => number): Move {
  if (rng() < 0.5) return pick(legal, rng);
  const path = shortestPath(blockedMask(state.walls), state.pawns[state.turn], goalRow(state.turn));
  const targets = pawnTargets(state, state.turn);
  const along = path?.[1];
  const to = along !== undefined && targets.includes(along) ? along : pick(targets, rng);
  return { kind: 'pawn', to };
}

function expectInvariants(state: State) {
  const { h, v } = state.walls;
  expect(h).toEqual([...h].sort((a, b) => a - b));
  expect(v).toEqual([...v].sort((a, b) => a - b));
  for (const at of h) {
    expect(v).not.toContain(at);
    if (at % ANCHORS < ANCHORS - 1) expect(h).not.toContain(at + 1);
  }
  for (const at of v) expect(v).not.toContain(at + ANCHORS);

  expect(state.wallsLeft[0]).toBeGreaterThanOrEqual(0);
  expect(state.wallsLeft[1]).toBeGreaterThanOrEqual(0);
  expect(h.length + v.length + state.wallsLeft[0] + state.wallsLeft[1]).toBe(2 * WALLS_PER_PLAYER);

  const mask = blockedMask(state.walls);
  for (const seat of [0, 1] as const)
    expect(hasPath(mask, state.pawns[seat], goalRow(seat))).toBe(true);
  expect(state.pawns[0]).not.toBe(state.pawns[1]);
  // The player to move always has a pawn move, so the engine never needs to pass a turn.
  if (!outcome(state)) expect(pawnTargets(state, state.turn).length).toBeGreaterThan(0);
}

/** Every pawn square and every wall: accepted by applyMove exactly when legalMoves lists it. */
function expectLegalMovesAgree(state: State, legal: Move[]) {
  const listed = new Set(legal.map(key));
  const candidates: Move[] = [];
  for (let to = 0; to < SQUARES; to++) candidates.push({ kind: 'pawn', to });
  for (const orientation of ['h', 'v'] as const) {
    for (let at = 0; at < ANCHOR_COUNT; at++) candidates.push({ kind: 'wall', orientation, at });
  }
  for (const move of candidates) {
    expect(applyMove(state, state.turn, move).ok, key(move)).toBe(listed.has(key(move)));
  }
}

const GAMES = 300;
const FULL_CHECK_GAMES = 40;
const MAX_PLIES = 1000;

describe('walls random playouts', () => {
  it(`plays ${GAMES} seeded games that keep every rule and end`, () => {
    const rng = seeded(20261204);
    for (let game = 0; game < GAMES; game++) {
      let state = initialState((game % 2) as Seat);
      let plies = 0;
      while (!outcome(state)) {
        expect(plies, `game ${game} too long`).toBeLessThan(MAX_PLIES);
        const legal = legalMoves(state);
        if (game < FULL_CHECK_GAMES) expectLegalMovesAgree(state, legal);
        const move = nextMove(state, legal, rng);
        const result = applyMove(state, state.turn, move);
        if (!result.ok)
          throw new Error(`game ${game}, ply ${plies}: ${key(move)} ${result.reason}`);
        state = result.state;
        expectInvariants(state);
        plies++;
      }
      expect(legalMoves(state)).toEqual([]);
    }
  }, 120_000);
});

describe('walls performance', () => {
  /** A crowded mid-game board: 18 seeded walls and the pawns in the middle rows. */
  function crowded(): State {
    const rng = seeded(7);
    let state: State = { ...initialState(0), pawns: [49, 31] };
    while (state.wallsLeft[0] + state.wallsLeft[1] > 2) {
      const walls = legalMoves(state).filter((move) => move.kind === 'wall');
      state = (applyMove(state, state.turn, pick(walls, rng)) as { ok: true; state: State }).state;
    }
    return state;
  }

  it('lists legal moves on a crowded board well within budget', () => {
    const state = crowded();
    expect(state.walls.h.length + state.walls.v.length).toBe(18);
    const runs = 50;
    const started = Date.now();
    let checks = 0;
    for (let i = 0; i < runs; i++) {
      legalMoves(state);
      for (let at = 0; at < ANCHOR_COUNT; at++) {
        canPlaceWall(state, state.turn, 'h', at);
        canPlaceWall(state, state.turn, 'v', at);
        checks += 2;
      }
    }
    const elapsed = Date.now() - started;
    // Loose bound so slow CI runners don't flake; the measured figure is in the failure message.
    const perRun = `${(elapsed / runs).toFixed(2)} ms per run, ${((elapsed / checks) * 1000).toFixed(1)} µs per wall check`;
    expect(elapsed / runs, perRun).toBeLessThan(40);
  });
});
