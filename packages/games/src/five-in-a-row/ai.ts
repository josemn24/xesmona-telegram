// Bot for five in a row (docs/games/five-in-a-row.md#bot, ADR 0005). Pure: the random source is injected
// so tests are deterministic. What sets the levels apart is how early they see a threat: Easy when it is
// one stone from five, Normal one stone before that, and Hard by looking ahead (search.ts).
import { other, pick, type BotLevel, type Seat } from '../engine';
import { Board } from './board';
import { CELLS, outcome, type State } from './engine';
import { searchMove } from './search';

/** Hard's time per move: it runs inside the move request (ADR 0005), as in Chess. */
export const HARD_BUDGET_MS = 100;
/** How often Easy plays near the other stones without looking. */
export const EASY_RANDOM_CHANCE = 0.25;
/** Easy picks one of this many cells, the best for its own rows. */
const EASY_CHOICES = 5;
/** Normal picks any cell worth at least this part of the best. */
const NORMAL_CLOSE = 0.95;

/** Chooses the bot's cell for `seat` (which must be the seat to move). */
export function chooseMove(
  state: State,
  seat: Seat,
  level: BotLevel,
  rng: () => number = Math.random,
): number {
  if (outcome(state)) throw new Error('No legal moves');
  if (level === 'hard') {
    const now = () => Date.now();
    return searchMove(state, { maxDepth: CELLS, deadline: now() + HARD_BUDGET_MS, now, rng });
  }

  const board = new Board(state);
  const cells = board.candidates();
  if (level === 'easy' && rng() < EASY_RANDOM_CHANCE) return pick(cells, rng);

  const wins = board.wins(seat);
  if (wins.length > 0) return pick(wins, rng);
  const mustStop = board.wins(other(seat));
  if (mustStop.length > 0) return pick(mustStop, rng);

  // Easy looks at its own rows only, so it lets the other player build.
  const value = (cell: number) =>
    level === 'easy' ? board.makes(cell, seat) : board.worth(cell, seat);
  const scored = cells
    .map((cell) => ({ cell, value: value(cell) }))
    .sort((a, b) => b.value - a.value);
  const close =
    level === 'easy'
      ? scored.slice(0, EASY_CHOICES)
      : scored.filter((option) => option.value >= scored[0]!.value * NORMAL_CLOSE);
  return pick(close, rng).cell;
}
