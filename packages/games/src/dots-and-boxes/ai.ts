// Bot opponent (ADR 0005). Pure: the random source is injected so tests are deterministic.
import { pick, type BotLevel } from '../engine';
import {
  BOXES_OF_LINE,
  LINES_OF_BOX,
  legalMoves,
  sidesDrawn,
  type Seat,
  type State,
} from './engine';

export { BOT_LEVELS, type BotLevel } from '../engine';

/** Hard searches the rest of the game exactly once this few lines are left (ADR 0015). */
export const SEARCH_LINES = 18;

/** Lines that complete at least one box. */
function completing(lines: readonly boolean[], moves: readonly number[]): number[] {
  return moves.filter((line) =>
    (BOXES_OF_LINE[line] ?? []).some((box) => sidesDrawn(lines, box) === 3),
  );
}

/** Lines that don't draw the third side of any box, so they give nothing away. */
function safe(lines: readonly boolean[], moves: readonly number[]): number[] {
  return moves.filter((line) =>
    (BOXES_OF_LINE[line] ?? []).every((box) => sidesDrawn(lines, box) < 2),
  );
}

/** Boxes the opponent takes after `line` if they then take every box they can. */
function givenAway(lines: readonly boolean[], line: number): number {
  const drawn = [...lines];
  drawn[line] = true;
  let taken = 0;
  for (;;) {
    const next = completing(drawn, legalLines(drawn))[0];
    if (next === undefined) return taken;
    drawn[next] = true;
    taken += (BOXES_OF_LINE[next] ?? []).filter((box) => sidesDrawn(drawn, box) === 4).length;
  }
}

const legalLines = (lines: readonly boolean[]) =>
  lines.flatMap((drawn, line) => (drawn ? [] : [line]));

/** Takes a box, else plays safe, else gives away as few boxes as possible. */
function normalMoves(lines: readonly boolean[], moves: readonly number[]): number[] {
  const take = completing(lines, moves);
  if (take.length > 0) return take;
  const quiet = safe(lines, moves);
  if (quiet.length > 0) return quiet;
  const cost = moves.map((line) => givenAway(lines, line));
  const least = Math.min(...cost);
  return moves.filter((_, i) => cost[i] === least);
}

// Exact search over bit masks of drawn lines (LINE_COUNT ≤ 31, so they fit a 32-bit int).
const BOX_MASKS = LINES_OF_BOX.map((lines) => lines.reduce((mask, line) => mask | (1 << line), 0));

/** Boxes `line` completes when drawn onto `mask`. */
function boxesMade(mask: number, line: number): number {
  const after = mask | (1 << line);
  return (BOXES_OF_LINE[line] ?? []).filter((box) => {
    const boxMask = BOX_MASKS[box] ?? 0;
    return (after & boxMask) === boxMask;
  }).length;
}

/**
 * The exact value of every move: the mover's boxes minus the opponent's, from here to the end,
 * with best play. Memoised per subset of the lines still free, in an Int8Array (values fit).
 */
export function exactValues(lines: readonly boolean[], moves: readonly number[]): number[] {
  const root = lines.reduce((m, drawn, line) => (drawn ? m | (1 << line) : m), 0);
  const free = moves;
  const all = (1 << free.length) - 1;
  const memo = new Int8Array(1 << free.length).fill(-128);

  // `mask` holds every drawn line; `subset` the same drawn lines among `free`, by position.
  const value = (mask: number, subset: number): number => {
    if (subset === all) return 0;
    const known = memo[subset] ?? -128;
    if (known !== -128) return known;
    let best = -128;
    for (let i = 0; i < free.length; i++) {
      if (subset & (1 << i)) continue;
      const v = moveValue(mask, subset, i);
      if (v > best) best = v;
    }
    memo[subset] = best;
    return best;
  };
  // A box keeps the move; otherwise the opponent's best is our worst.
  const moveValue = (mask: number, subset: number, i: number): number => {
    const line = free[i] ?? 0;
    const made = boxesMade(mask, line);
    const after = mask | (1 << line);
    const next = subset | (1 << i);
    return made > 0 ? made + value(after, next) : -value(after, next);
  };
  return free.map((_, i) => moveValue(root, 0, i));
}

/** The moves with the best exact value. */
function searchedMoves(lines: readonly boolean[], moves: readonly number[]): number[] {
  const scored = exactValues(lines, moves);
  const best = Math.max(...scored);
  return moves.filter((_, i) => scored[i] === best);
}

/** Chooses the bot's move for `seat` (which must be the seat to move). */
export function chooseMove(
  state: State,
  _seat: Seat,
  level: BotLevel,
  rng: () => number = Math.random,
): number {
  const moves = legalMoves(state);
  if (moves.length === 0) throw new Error('No legal moves');
  switch (level) {
    case 'easy': {
      // Takes a ready box only half the time.
      const take = completing(state.lines, moves);
      return pick(take.length > 0 && rng() < 0.5 ? take : moves, rng);
    }
    case 'normal':
      return pick(normalMoves(state.lines, moves), rng);
    case 'hard':
      return pick(
        moves.length <= SEARCH_LINES
          ? searchedMoves(state.lines, moves)
          : normalMoves(state.lines, moves),
        rng,
      );
  }
}
