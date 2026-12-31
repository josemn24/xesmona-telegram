// The Hard bot's search (docs/games/five-in-a-row.md#bot): alpha-beta on the best few cells, one move
// deeper each time until the clock runs out. Pure: the clock and the random source are injected.
import { other, pick, type Seat } from '../engine';
import { Board } from './board';
import { CELLS, type State } from './engine';

/** Hard always finishes this depth, whatever the clock says, so it never plays below Normal. */
export const HARD_MIN_DEPTH = 2;
/** Cells looked at in each position, the ones worth most. */
const WIDTH = 10;
/** Out of the depth, how many stones in a row that force an answer are still followed. */
const FORCING = 4;
/** How often the search looks at the clock, in positions. */
const CLOCK_EVERY = 64;
/** Stones on the board until which it also picks among moves almost as good, so games differ. */
const OPENING_STONES = 6;
/** How close they must be to the best, in the units of the board's score. */
const OPENING_MARGIN = 10;

const INFINITE = 100_000_000;
/** A win now; each stone until it takes one off, so the fastest win is worth most. */
const WIN = 10_000_000;
/** Above this, a score is a forced win. */
const WINNING = WIN - CELLS;

class OutOfTime extends Error {}

export interface SearchOptions {
  /** Deepest iteration to run. */
  maxDepth: number;
  /** Stop iterations deeper than HARD_MIN_DEPTH once `now()` passes this. */
  deadline?: number;
  now?: () => number;
  rng?: () => number;
}

export function searchMove(state: State, options: SearchOptions): number {
  const { maxDepth, deadline = Infinity, now = () => 0, rng = Math.random } = options;
  const seat = state.turn;
  const board = new Board(state);
  let enforceClock = false;
  let nodes = 0;

  function tick() {
    if (enforceClock && ++nodes % CLOCK_EVERY === 0 && now() > deadline) throw new OutOfTime();
  }

  /**
   * How many stones `player` needs to win by threatening five with each one, so every answer is
   * forced, or null. The other player has no five to complete.
   */
  function forcedWin(player: Seat, left: number): number | null {
    tick();
    const rival = other(player);
    for (const cell of board.threats(player)) {
      board.put(cell, player);
      const wins = board.wins(player);
      let stones: number | null = null;
      if (wins.length > 1) stones = 3;
      else if (wins.length === 1 && left > 1) {
        const answer = wins[0]!;
        board.put(answer, rival);
        // Unless the answer makes a five to complete.
        if (board.wins(rival).length === 0) {
          const rest = forcedWin(player, left - 1);
          if (rest !== null) stones = rest + 2;
        }
        board.remove(answer, rival);
      }
      board.remove(cell, player);
      if (stones !== null) return stones;
    }
    return null;
  }

  function negamax(player: Seat, depth: number, alpha: number, beta: number, ply: number): number {
    tick();
    if (board.stones === CELLS) return 0;
    const rival = other(player);
    if (board.wins(player).length > 0) return WIN - ply;
    const mustStop = board.wins(rival);
    if (mustStop.length > 1) return -(WIN - ply - 1);
    // An answer that is forced uses no depth.
    let next = depth;
    let moves = mustStop;
    if (moves.length === 0) {
      if (depth <= 0) {
        const stones = forcedWin(player, FORCING);
        return stones === null ? board.score(player) : WIN - ply - stones + 1;
      }
      next = depth - 1;
      moves = board.best(player, WIDTH);
    }
    let best = -INFINITE;
    for (const cell of moves) {
      board.put(cell, player);
      const score = -negamax(rival, next, -beta, -alpha, ply + 1);
      board.remove(cell, player);
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  const wins = board.wins(seat);
  if (wins.length > 0) return pick(wins, rng);
  const mustStop = board.wins(other(seat));
  if (mustStop.length > 0) return pick(mustStop, rng);
  if (board.stones === 0) return pick(board.candidates(), rng);

  const margin = board.stones < OPENING_STONES ? OPENING_MARGIN : 0;
  let order = board.best(seat, WIDTH);
  let choice = order[0]!;
  try {
    for (let depth = 1; depth <= maxDepth && order.length > 1; depth++) {
      enforceClock = depth > HARD_MIN_DEPTH;
      if (enforceClock && now() > deadline) break;
      let best = -INFINITE;
      const scored = order.map((cell) => {
        board.put(cell, seat);
        // Scores within the margin of the best so far come back exact, so the choice is fair.
        const alpha = best - margin - 1;
        const score = -negamax(other(seat), depth - 1, -INFINITE, -alpha, 1);
        board.remove(cell, seat);
        if (score > best) best = score;
        return { cell, score };
      });
      // Forced wins and losses have no margin: the fastest win, the slowest loss.
      const close = Math.abs(best) > WINNING ? 0 : margin;
      choice = pick(
        scored.filter(({ score }) => score >= best - close).map(({ cell }) => cell),
        rng,
      );
      if (Math.abs(best) > WINNING) break;
      // Stable, so cells that tie keep their place.
      order = scored.sort((a, b) => b.score - a.score).map(({ cell }) => cell);
    }
  } catch (error) {
    // The board is left half played, and nothing uses it after this.
    if (!(error instanceof OutOfTime)) throw error;
  }
  return choice;
}
