import { describe, expect, it } from 'vitest';
import type { BotLevel, Seat } from '../engine';
import { EASY_RANDOM_CHANCE, HARD_BUDGET_MS, chooseMove } from './ai';
import { applyMove, ending, initialState, stateAt, type BoardMove, type State } from './engine';
import { searchMove } from './search';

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

function apply(state: State, move: BoardMove): State {
  const result = applyMove(state, state.turn, move);
  if (!result.ok) throw new Error(`${move.from}${move.to}: ${result.reason}`);
  return result.state;
}

/** Every move `level` may choose in a position, over many random sources, as 'e2e4'. */
function choices(fen: string | State, level: BotLevel = 'normal', tries = 12): string[] {
  const state = typeof fen === 'string' ? stateAt(fen) : fen;
  const chosen = Array.from({ length: tries }, (_, i) => {
    const { from, to, promotion = '' } = chooseMove(state, state.turn, level, seeded(i));
    return `${from}${to}${promotion}`;
  });
  return [...new Set(chosen)];
}

/** A game between two levels, or null if it is still on after 300 moves. */
function playGame(levels: readonly [BotLevel, BotLevel], white: Seat, rng: () => number) {
  let state = initialState(white);
  for (let ply = 0; ply < 300; ply++) {
    const end = ending(state);
    if (end) return end;
    const before = JSON.stringify(state);
    const level = levels[state.turn];
    // Hard at a fixed depth, below what it reaches: results don't depend on the machine's speed.
    const move =
      level === 'hard'
        ? searchMove(state, { maxDepth: 3, rng })
        : chooseMove(state, state.turn, level, rng);
    expect(JSON.stringify(state)).toBe(before);
    state = apply(state, move);
  }
  return null;
}

describe('chess bot', () => {
  it('Normal beats Easy with both colours, and both play only legal moves', () => {
    const rng = seeded(20261230);
    let won = 0;
    for (let game = 0; game < 8; game++) {
      // Normal is seat 0.
      if (playGame(['normal', 'easy'], game % 2 === 0 ? 0 : 1, rng)?.winner === 0) won++;
    }
    expect(won).toBeGreaterThanOrEqual(7);
  }, 60_000);

  it('Hard beats Normal with both colours', () => {
    const rng = seeded(20261231);
    let won = 0;
    for (let game = 0; game < 6; game++) {
      // Hard is seat 0.
      if (playGame(['hard', 'normal'], game % 2 === 0 ? 0 : 1, rng)?.winner === 0) won++;
    }
    expect(won).toBeGreaterThanOrEqual(5);
  }, 60_000);

  it('mates in one, with either colour', () => {
    expect(choices('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')).toEqual(['a1a8']);
    expect(choices('r5k1/8/8/8/8/8/5PPP/6K1 b - - 0 1')).toEqual(['a8a1']);
    // Easy too, when it thinks.
    const thinks = () => EASY_RANDOM_CHANCE;
    const state = stateAt('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
    expect(chooseMove(state, 0, 'easy', thinks)).toEqual({ from: 'a1', to: 'a8' });
  });

  it('sees a mate coming on Normal', () => {
    // Black threatens Ra1; only giving the king air or guarding the first row stops it.
    const state = stateAt('r5k1/5ppp/8/8/8/8/1R3PPP/6K1 w - - 0 1');
    for (const move of choices(state)) {
      const [from, to] = [move.slice(0, 2), move.slice(2, 4)];
      const after = apply(state, { from, to });
      const mate = applyMove(after, after.turn, { from: 'a8', to: 'a1' });
      expect(mate.ok && ending(mate.state)?.reason, move).not.toBe('checkmate');
    }
  });

  it('takes what is free on Normal, and not what is defended', () => {
    expect(choices('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1')).toEqual(['d1d5']);
    expect(choices('4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1')).not.toContain('d1d5');
  });

  it('knows that a king cannot take back a defended piece', () => {
    // The rook on d2 is guarded only by the king, and Black attacks it twice.
    const state = stateAt('3qk3/3r4/8/8/8/8/3R4/3K4 w - - 0 1');
    for (const move of choices(state)) expect(move.slice(0, 2), move).toBe('d2');
  });

  it('promotes to a queen, but not when that is stalemate', () => {
    expect(choices('8/P6k/8/8/8/8/8/K7 w - - 0 1')).toEqual(['a7a8q']);
    // f8=Q leaves the king on h7 without a move and not in check.
    expect(choices('8/5P1k/8/6K1/8/8/8/8 w - - 0 1')).not.toContain('f7f8q');
  });

  it('does not repeat a position for the third time when it is winning', () => {
    const state = stateAt('8/8/8/3k4/8/8/8/KQ6 w - - 0 1');
    const [favourite] = choices(state, 'normal', 1);
    const move = { from: favourite!.slice(0, 2), to: favourite!.slice(2, 4) };
    // The same position, but its favourite move leads to one that has been there twice.
    const seen = apply(state, move).positions.at(-1)!;
    const again = { ...state, positions: [seen, seen, ...state.positions] };
    expect(ending(apply(again, move))?.reason).toBe('repetition');
    for (const level of ['easy', 'normal'] as const) {
      // Without Easy's random moves.
      const chosen = chooseMove(again, 0, level, () => EASY_RANDOM_CHANCE);
      expect(ending(apply(again, chosen)), level).toBeNull();
    }
  });

  it.each([
    ['normal', 0],
    ['hard', HARD_BUDGET_MS],
  ] as const)('answers in time on %s in a position with many moves', (level, budget) => {
    const state = stateAt('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    const started = Date.now();
    const move = chooseMove(state, 0, level, seeded(1));
    const elapsed = Date.now() - started;
    expect(applyMove(state, 0, move).ok).toBe(true);
    // Loose, so slow CI runners don't fail; the measured figure is in the message.
    expect(elapsed, `${elapsed} ms`).toBeLessThan(budget + 1000);
  });
});
