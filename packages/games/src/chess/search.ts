// The Hard bot's search (docs/games/chess.md#bot): alpha-beta on the fast board, one move deeper each
// time until the clock runs out. Pure: the clock and the random source are injected.
import { pick } from '../engine';
import { Board, KING, QUEEN, fromOf, promotionOf, toBoardMove, toOf } from './board';
import type { BoardMove, State } from './engine';
import { ENDGAME, VALUES, cornered } from './evaluation';
import { structure } from './structure';

/** Hard always finishes this depth, whatever the clock says, so it never plays below Normal. */
export const HARD_MIN_DEPTH = 2;
/** How often the search looks at the clock, in positions. */
const CLOCK_EVERY = 512;
/** Moves from the start in which it also picks among moves almost as good, so games differ. */
const OPENING_MOVES = 6;
/** How close they must be to the best, in hundredths of a pawn. */
const OPENING_MARGIN = 10;

const INFINITE = 10_000_000;
/** Mate now; each move until it takes one off, so the shortest mate is worth most. */
const MATE = 1_000_000;
/** Above this, a score is a mate. */
const MATING = MATE - 1000;
/** Further than any line gets, so the search always ends. */
const MAX_PLY = 64;
/** Out of the depth, the answers to a check are all looked at this many times. */
const CHECKS_FOLLOWED = 2;

class OutOfTime extends Error {}

export interface SearchOptions {
  /** Deepest iteration to run. */
  maxDepth: number;
  /** Stop iterations deeper than HARD_MIN_DEPTH once `now()` passes this. */
  deadline?: number;
  now?: () => number;
  rng?: () => number;
}

const placeOf = (square: number) => ({ file: square & 7, row: square >> 4 });

/** The position as the side to move sees it. It doesn't see mates or draws. */
function evaluate(board: Board): number {
  const { whiteForce, blackForce } = board;
  const endgame = whiteForce + blackForce <= ENDGAME;
  let score = (endgame ? board.end : board.middle) + structure(board, endgame);
  if (endgame) {
    const [white, black] = [placeOf(board.whiteKing), placeOf(board.blackKing)];
    if (blackForce === 0 && whiteForce >= VALUES.r) score += cornered(white, black);
    if (whiteForce === 0 && blackForce >= VALUES.r) score -= cornered(black, white);
  }
  return board.turn * score;
}

/** Captures of the most valuable piece first, by the least valuable. Quiet moves are below 0. */
function captureOrder(board: Board, move: number): number {
  const taken = Math.abs(board.squares[toOf(move)]!);
  const promotion = promotionOf(move);
  if (taken === 0 && promotion === 0) return -1;
  return (taken + promotion) * 8 - Math.abs(board.squares[fromOf(move)]!) + KING;
}

export function searchMove(state: State, options: SearchOptions): BoardMove {
  const { maxDepth, deadline = Infinity, now = () => 0, rng = Math.random } = options;
  const board = new Board(state.fen);
  /** How many times each position of the game has been there. */
  const played = new Map<number, number>();
  for (const position of state.positions) {
    const { key } = new Board(position);
    played.set(key, (played.get(key) ?? 0) + 1);
  }
  /** The positions of the line being looked at, from the current one. */
  const line: number[] = [board.key];
  /** Two quiet moves per ply that were too good for the other player: likely to be so again. */
  const killers = new Int32Array(MAX_PLY * 2 + 2);
  /** The same by piece and square, over the whole search: 6 types and 128 squares, each side. */
  const history = new Int32Array(2 * 7 * 128);
  let nodes = 0;
  let enforceClock = false;

  const historyOf = (move: number) =>
    ((board.turn > 0 ? 7 : 0) + Math.abs(board.squares[fromOf(move)]!)) * 128 + toOf(move);

  function ordered(moves: number[], ply: number): number[] {
    const order = new Map<number, number>();
    for (const move of moves) {
      const capture = captureOrder(board, move);
      if (capture >= 0) order.set(move, 1_000_000_000 + capture);
      else if (move === killers[ply * 2]) order.set(move, 999_999_999);
      else if (move === killers[ply * 2 + 1]) order.set(move, 999_999_998);
      else order.set(move, history[historyOf(move)]!);
    }
    return moves.sort((a, b) => order.get(b)! - order.get(a)!);
  }

  function tick() {
    if (enforceClock && ++nodes % CLOCK_EVERY === 0 && now() > deadline) throw new OutOfTime();
  }

  /** A draw by repetition: there in this line, or twice in the game already. */
  function repeated(key: number): boolean {
    if ((played.get(key) ?? 0) >= 2) return true;
    const first = Math.max(0, line.length - board.quiet);
    for (let i = line.length - 2; i >= first; i -= 2) if (line[i] === key) return true;
    return false;
  }

  /** Beyond the depth: captures and promotions until the position is quiet. */
  function settle(alpha: number, beta: number, ply: number, checks: number): number {
    tick();
    const check = checks > 0 && board.checked(board.turn);
    let best = check ? -MATE + ply : evaluate(board);
    if (best >= beta || ply >= MAX_PLY) return best;
    if (best > alpha) alpha = best;
    const moves = board.moves(!check);
    moves.sort((a, b) => captureOrder(board, b) - captureOrder(board, a));
    for (const move of moves) {
      // A rook or a bishop instead of a queen only matters for stalemate: not worth following.
      const promotion = promotionOf(move);
      if (!check && promotion > 0 && promotion < QUEEN) continue;
      const legal = board.make(move);
      const value = legal ? -settle(-beta, -alpha, ply + 1, checks - 1) : -INFINITE;
      board.undo();
      if (value > best) best = value;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function negamax(depth: number, alpha: number, beta: number, ply: number): number {
    tick();
    const { key } = board;
    if (repeated(key) || board.tooFewPieces()) return 0;
    const check = board.checked(board.turn);
    // A check forces the answer, so it doesn't use up depth.
    const left = check && ply < MAX_PLY / 2 ? depth + 1 : depth;
    if (left <= 0 && board.quiet < 100) return settle(alpha, beta, ply, CHECKS_FOLLOWED);

    let best = -INFINITE;
    line.push(key);
    for (const move of ordered(board.moves(), ply)) {
      const slot = historyOf(move);
      const quiet = captureOrder(board, move) < 0;
      if (!board.make(move)) {
        board.undo();
        continue;
      }
      // 50 moves each: a draw, as this move shows that it isn't mate.
      const value = board.quiet > 100 ? 0 : -negamax(left - 1, -beta, -alpha, ply + 1);
      board.undo();
      if (value > best) best = value;
      if (best > alpha) alpha = best;
      if (alpha >= beta) {
        if (quiet) {
          if (killers[ply * 2] !== move) {
            killers[ply * 2 + 1] = killers[ply * 2]!;
            killers[ply * 2] = move;
          }
          history[slot] = Math.min(900_000_000, history[slot]! + depth * depth);
        }
        break;
      }
    }
    line.pop();
    if (best === -INFINITE) return check ? -MATE + ply : 0;
    return best;
  }

  let moves = ordered(board.moves(), 0).filter((move) => {
    const legal = board.make(move);
    board.undo();
    return legal;
  });
  if (moves.length === 0) throw new Error('No legal moves');
  if (moves.length === 1) return toBoardMove(moves[0]!);

  const margin = Number(state.fen.split(' ')[5]) <= OPENING_MOVES ? OPENING_MARGIN : 0;
  let chosen = [moves[0]!];
  for (let depth = 1; depth <= maxDepth; depth++) {
    enforceClock = depth > HARD_MIN_DEPTH;
    if (enforceClock && now() > deadline) break;
    const scored: { move: number; value: number }[] = [];
    let best = -INFINITE;
    try {
      for (const move of moves) {
        board.make(move);
        // The window opens under the best so far, so moves as good as it come back exact.
        const value = -negamax(depth - 1, -INFINITE, -(best - margin - 1), 1);
        board.undo();
        scored.push({ move, value });
        if (value > best) best = value;
      }
    } catch (error) {
      if (error instanceof OutOfTime) break;
      throw error;
    }
    // A mate, given or taken, is worth what it is: no other move is almost as good.
    const near = Math.abs(best) > MATING ? 0 : margin;
    scored.sort((a, b) => b.value - a.value);
    chosen = scored.filter(({ value }) => value >= best - near).map(({ move }) => move);
    moves = scored.map(({ move }) => move);
    // A mate as short as this depth: looking deeper can't change it.
    if (Math.abs(best) > MATING && MATE - Math.abs(best) <= depth) break;
  }
  return toBoardMove(pick(chosen, rng));
}
