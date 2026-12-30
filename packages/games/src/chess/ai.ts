// Bot for chess (docs/games/chess.md#bot, ADR 0005). Pure: the random source is injected so tests
// are deterministic. Easy and Normal search on chess.js (ADR 0026), which is slow, so they look two
// moves ahead at most and never play them: each move chess.js lists already carries the position
// after it. Hard has its own search (search.ts).
import { Chess, type Color, type Move as ListedMove } from 'chess.js';
import { pick, type BotLevel, type Seat } from '../engine';
import { advance, colorOf, endingOn, moveOf, type BoardMove, type State } from './engine';
import { VALUES, evaluate } from './evaluation';
import { searchMove } from './search';

/**
 * Hard's time per move: it runs inside the move request (ADR 0005), and the server runs every game in
 * one process. 250 ms, as in Walls, looks hardly any further.
 */
export const HARD_BUDGET_MS = 100;
/** Never reached in that time but in the simplest endgames. */
const HARD_MAX_DEPTH = 20;
/** How often Easy moves without thinking. */
export const EASY_RANDOM_CHANCE = 0.35;
/** Moves this close to the best, in hundredths of a pawn, are as good: one is picked at random. */
const EASY_MARGIN = 30;
const NORMAL_MARGIN = 10;

const MATE = 1_000_000;
/** After a reply that captures: what `color` wins back by taking on that square, if it can. */
function recapture(reply: ListedMove, color: Color): number {
  if (!reply.captured) return 0;
  const board = new Chess(reply.after);
  const attackers = board.attackers(reply.to, color);
  // The king can't take a piece that is defended.
  const able =
    attackers.length > 1 ||
    (attackers[0] !== undefined &&
      (board.get(attackers[0])?.type !== 'k' || !board.isAttacked(reply.to, reply.color)));
  return able ? VALUES[reply.promotion ?? reply.piece] : 0;
}

/** A listed move as ours. chess.js types a promotion as any piece. */
const played = (move: ListedMove): BoardMove => moveOf(move as BoardMove);

/** The seat's moves worth playing: all within `margin` of the best by `value`. */
function best(
  moves: readonly ListedMove[],
  margin: number,
  value: (move: ListedMove) => number,
): ListedMove[] {
  const scored = moves.map((move) => ({ move, score: value(move) }));
  const top = Math.max(...scored.map(({ score }) => score));
  return scored.filter(({ score }) => score >= top - margin).map(({ move }) => move);
}

export function chooseMove(
  state: State,
  seat: Seat,
  level: BotLevel,
  rng: () => number = Math.random,
): BoardMove {
  if (level === 'hard') {
    const now = () => Date.now();
    return searchMove(state, {
      maxDepth: HARD_MAX_DEPTH,
      deadline: now() + HARD_BUDGET_MS,
      now,
      rng,
    });
  }
  const color = colorOf(state, seat);
  const moves = new Chess(state.fen).moves({ verbose: true });
  if (level === 'easy' && rng() < EASY_RANDOM_CHANCE) return played(pick(moves, rng));

  /** A result for `seat`, or null while the game goes on. */
  const result = (board: Chess, after: State): number | null => {
    const end = endingOn(board, after);
    if (!end) return null;
    if (end.winner === null) return 0;
    return end.winner === seat ? MATE : -MATE;
  };

  // Easy looks at its own move only, so it leaves pieces where they can be taken.
  const easy = (move: ListedMove) =>
    result(new Chess(move.after), advance(state, move.after, move)) ?? evaluate(move.after, color);

  // Normal takes each move for what it is worth after the other player's best reply.
  const normal = (move: ListedMove) => {
    const after = advance(state, move.after, move);
    const board = new Chess(move.after);
    const over = result(board, after);
    if (over !== null) return over;
    let worst = Infinity;
    for (const reply of board.moves({ verbose: true })) {
      // Listed as mate: '#' ends its notation.
      if (reply.san.endsWith('#')) return -MATE;
      let score = evaluate(reply.after, color);
      if (score < worst) score += recapture(reply, color);
      worst = Math.min(worst, score);
    }
    return worst;
  };

  const choices =
    level === 'easy' ? best(moves, EASY_MARGIN, easy) : best(moves, NORMAL_MARGIN, normal);
  return played(pick(choices, rng));
}
