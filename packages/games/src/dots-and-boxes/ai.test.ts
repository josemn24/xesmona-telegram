import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, SEARCH_LINES, chooseMove, exactValues, type BotLevel } from './ai';
import {
  LINES_OF_BOX,
  applyMove,
  initialState,
  legalMoves,
  outcome,
  score,
  type Seat,
  type State,
} from './engine';

function play(state: State, line: number): State {
  const result = applyMove(state, state.turn, line);
  if (!result.ok) throw new Error(`${line}: ${result.reason}`);
  return result.state;
}

/** A small deterministic random source. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

/** Plays a whole game between two levels; returns the final state. */
function game(levels: Record<Seat, BotLevel>, rng: () => number, from = initialState(0)): State {
  let state = from;
  while (!outcome(state)) {
    state = play(state, chooseMove(state, state.turn, levels[state.turn], rng));
  }
  return state;
}

describe('dots and boxes bot', () => {
  it.each(BOT_LEVELS)('%s always returns a legal move', (level) => {
    const rng = seeded(1);
    let state = initialState(0);
    while (!outcome(state)) {
      const line = chooseMove(state, state.turn, level, rng);
      expect(legalMoves(state)).toContain(line);
      state = play(state, line);
    }
  });

  it('throws when there is no move to make', () => {
    const state = game({ 0: 'easy', 1: 'easy' }, seeded(2));
    expect(() => chooseMove(state, state.turn, 'easy')).toThrow();
  });

  it.each(['normal', 'hard'] as const)('%s takes a ready box', (level) => {
    const [top, bottom, left, right] = LINES_OF_BOX[0] as number[];
    // Three sides of box 0 drawn; seat 1 to move.
    const state = play(play(play(initialState(0), top!), bottom!), left!);
    expect(chooseMove(state, state.turn, level, () => 0.5)).toBe(right);
  });

  it('normal never draws the third side of a box while a safe line exists', () => {
    const rng = seeded(3);
    let state = initialState(0);
    while (!outcome(state)) {
      const line = chooseMove(state, state.turn, 'normal', rng);
      const next = play(state, line);
      const thirdSide = LINES_OF_BOX.some(
        (lines, box) => next.boxes[box] === null && lines.filter((l) => next.lines[l]).length === 3,
      );
      const hadSafe = legalMoves(state).some((l) => {
        const after = play(state, l);
        return !LINES_OF_BOX.some(
          (lines, box) =>
            after.boxes[box] === null && lines.filter((x) => after.lines[x]).length === 3,
        );
      });
      const tookBox = score(next)[state.turn] > score(state)[state.turn];
      if (!tookBox && hadSafe) expect(thirdSide).toBe(false);
      state = next;
    }
  });

  it('hard gets at least the exact value of the endgame against any level', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = seeded(seed);
      // Play randomly into the endgame, then let hard (seat to move) finish against normal.
      let state = initialState(0);
      while (legalMoves(state).length > 14)
        state = play(state, chooseMove(state, state.turn, 'easy', rng));
      if (outcome(state)) continue;
      const hard = state.turn;
      const expected = Math.max(...exactValues(state.lines, legalMoves(state)));
      const before = score(state);
      const end = game(
        { [hard]: 'hard', [hard === 0 ? 1 : 0]: 'normal' } as Record<Seat, BotLevel>,
        rng,
        state,
      );
      const after = score(end);
      const margin =
        after[hard] - before[hard] - (after[hard === 0 ? 1 : 0] - before[hard === 0 ? 1 : 0]);
      expect(margin).toBeGreaterThanOrEqual(expected);
    }
  }, 120_000);

  // Each Hard move searches up to 18 lines; CI runners are several times slower than a laptop.
  it('hard beats normal more often than not', () => {
    let hardWins = 0;
    let normalWins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      // Alternate who starts.
      const hard: Seat = seed % 2 === 0 ? 0 : 1;
      const levels = { [hard]: 'hard', [hard === 0 ? 1 : 0]: 'normal' } as Record<Seat, BotLevel>;
      const result = outcome(game(levels, seeded(seed)));
      if (result && result !== 'draw') {
        if (result.winner === hard) hardWins++;
        else normalWins++;
      }
    }
    expect(hardWins).toBeGreaterThan(normalWins);
  }, 120_000);

  it(`hard's search stays fast with ${SEARCH_LINES} lines left`, () => {
    const rng = seeded(4);
    let state = initialState(0);
    while (legalMoves(state).length > SEARCH_LINES) {
      state = play(state, chooseMove(state, state.turn, 'normal', rng));
    }
    const start = Date.now();
    chooseMove(state, state.turn, 'hard', rng);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
