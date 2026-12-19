// Bot for every game played by Walls' rules (docs/games/walls.md#bot, ADR 0005). Written against
// the board, so Walls and Wall Race share it. Pure: the random source and, for Hard, the clock are
// injected so tests are deterministic.
//
// Every level scores a position by `opponentPath − ownPath`: the steps each pawn still needs to
// reach its goal row. A wall that costs the opponent more than it costs you is worth placing.

import { pick, type BotLevel, type Seat } from '../engine';
import type { Move, Rules, State } from './engine';
import type { Board } from './paths';

/** Hard's time budget per move: it runs inside the move request (ADR 0005). */
export const HARD_BUDGET_MS = 250;
/** Hard always finishes this depth, whatever the clock says, so it never plays below Normal. */
export const HARD_MIN_DEPTH = 2;
const HARD_MAX_DEPTH = 12;
/** One turn in five, Easy places a random wall while it has walls. */
const EASY_WALL_CHANCE = 0.2;

const WIN = 1_000_000;
/** Ties between equal path differences go to the side with more walls left. */
const WALL_WEIGHT = 0.1;
/** Moving next is worth half a step: with equal paths, the player to move wins the race. */
const TEMPO = 0.5;
/** How often the search looks at the clock, in nodes. */
const CLOCK_EVERY = 64;
/**
 * When Hard's best move is a wait (a pawn move that doesn't shorten its own path) and the last
 * move was a pawn move too, it plays its best other move this often instead (never giving up a
 * forced win, nor walking into a forced loss). Two sides that both gain by waiting (a mutual
 * zugzwang) would otherwise shuffle forever: the game has no draws and the state no history to
 * spot the repetition (docs/games/walls.md#bot).
 */
export const HARD_YIELD_CHANCE = 0.25;

class OutOfTime extends Error {}

export interface SearchOptions {
  /** Deepest iteration to run. */
  maxDepth: number;
  /** Stop iterations deeper than HARD_MIN_DEPTH once `now()` passes this. */
  deadline?: number;
  now?: () => number;
  rng?: () => number;
  /** HARD_YIELD_CHANCE by default; 0 never breaks a standoff. */
  yieldChance?: number;
}

export interface Ai {
  chooseMove(state: State, seat: Seat, level: BotLevel, rng?: () => number): Move;
  /** Hard's search, with the depth and clock in the caller's hands (tests). */
  searchMove(state: State, seat: Seat, options: SearchOptions): Move;
}

const wall = (orientation: 'h' | 'v', at: number): Move => ({ kind: 'wall', orientation, at });

export function createAi(board: Board, rules: Rules): Ai {
  const { columns, anchorColumns, anchorRows } = board;

  /** Steps each seat's pawn needs to reach its goal row. */
  function distances(state: State): [number, number] {
    const mask = board.blockedMask(state.walls);
    const distance = (seat: Seat) =>
      board.distanceToGoal(mask, state.pawns[seat], board.goalRow(seat)) ?? Infinity;
    return [distance(0), distance(1)];
  }

  /**
   * The race as `seat` sees it: the path difference, plus half a step for whoever moves next. A
   * finished game is worth ±WIN; a pawn one step from its goal with the move wins next turn.
   */
  function race(state: State, seat: Seat): number {
    const outcome = rules.outcome(state);
    if (outcome && outcome !== 'draw') return outcome.winner === seat ? WIN : -WIN;
    const d = distances(state);
    const mover = state.turn;
    if (d[mover] <= 1) return mover === seat ? WIN / 2 : -WIN / 2;
    const opponent = seat === 0 ? 1 : 0;
    return d[opponent] - d[seat] + (mover === seat ? TEMPO : -TEMPO);
  }

  /** Walls left, `seat`'s minus the opponent's. */
  const wallsAhead = (state: State, seat: Seat) =>
    state.wallsLeft[seat] - state.wallsLeft[seat === 0 ? 1 : 0];

  /** The position as `seat` sees it: the race, with walls in hand breaking ties. */
  const score = (state: State, seat: Seat) =>
    race(state, seat) + WALL_WEIGHT * wallsAhead(state, seat);

  /**
   * Walls that would cut a step of the given paths, not yet checked against the rules (callers
   * apply them and skip the ones refused). A few dozen instead of every anchor.
   */
  function wallsAcross(paths: readonly (readonly number[])[]): Move[] {
    const seen = new Set<string>();
    const result: Move[] = [];
    const add = (orientation: 'h' | 'v', row: number, column: number) => {
      if (row < 0 || row >= anchorRows || column < 0 || column >= anchorColumns) return;
      const at = board.anchor(row, column);
      const key = `${orientation}${at}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push(wall(orientation, at));
    };
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1] as number;
        const b = path[i] as number;
        const row = Math.min(board.rowOf(a), board.rowOf(b));
        const column = Math.min(board.columnOf(a), board.columnOf(b));
        if (Math.abs(a - b) === columns) {
          // A vertical step: a horizontal wall under `row`, over this column.
          add('h', row, column - 1);
          add('h', row, column);
        } else {
          // A sideways step: a vertical wall right of `column`, beside this row.
          add('v', row - 1, column);
          add('v', row, column);
        }
      }
    }
    return result;
  }

  function pathOf(state: State, seat: Seat): number[] {
    const mask = board.blockedMask(state.walls);
    return board.shortestPath(mask, state.pawns[seat], board.goalRow(seat)) ?? [];
  }

  /** Pawn moves, nearest to the goal first. */
  function pawnMoves(state: State, seat: Seat): Move[] {
    const mask = board.blockedMask(state.walls);
    const goal = board.goalRow(seat);
    return rules
      .pawnTargets(state, seat)
      .map((to) => ({ to, distance: board.distanceToGoal(mask, to, goal) ?? Infinity }))
      .sort((a, b) => a.distance - b.distance)
      .map(({ to }) => ({ kind: 'pawn', to }));
  }

  function play(state: State, seat: Seat, move: Move): State | undefined {
    const result = rules.applyMove(state, seat, move);
    return result.ok ? result.state : undefined;
  }

  const wins = (state: State, seat: Seat) => {
    const outcome = rules.outcome(state);
    return outcome !== null && outcome !== 'draw' && outcome.winner === seat;
  };

  // --- Easy and Normal ---------------------------------------------------------------------

  function easy(state: State, seat: Seat, rng: () => number): Move {
    if (state.wallsLeft[seat] > 0 && rng() < EASY_WALL_CHANCE) {
      const walls = rules.legalMoves(state).filter((move) => move.kind === 'wall');
      if (walls.length > 0) return pick(walls, rng);
    }
    const mask = board.blockedMask(state.walls);
    const goal = board.goalRow(seat);
    const targets = rules.pawnTargets(state, seat);
    const distance = (to: number) => board.distanceToGoal(mask, to, goal) ?? Infinity;
    const nearest = Math.min(...targets.map(distance));
    const to = pick(
      targets.filter((sq) => distance(sq) === nearest),
      rng,
    );
    return { kind: 'pawn', to };
  }

  function normal(state: State, seat: Seat, rng: () => number): Move {
    const opponent = seat === 0 ? 1 : 0;
    const walls = state.wallsLeft[seat] > 0 ? wallsAcross([pathOf(state, opponent)]) : [];
    // Ahead in the race, keep walls for later; behind, a wall as good as a step is better.
    const walling = race(state, seat) < 0 ? -WALL_WEIGHT : WALL_WEIGHT;
    let best = -Infinity;
    let bestMoves: Move[] = [];
    for (const move of [...pawnMoves(state, seat), ...walls]) {
      const next = play(state, seat, move);
      if (!next) continue;
      if (wins(next, seat)) return move;
      const value = race(next, seat) + walling * wallsAhead(next, seat);
      if (value > best) {
        best = value;
        bestMoves = [move];
      } else if (value === best) {
        bestMoves.push(move);
      }
    }
    return pick(bestMoves, rng);
  }

  // --- Hard: iterative deepening negamax with alpha-beta ------------------------------------

  /** Moves worth searching for the seat to move: pawn moves, then walls across either path. */
  function searchMoves(state: State): Move[] {
    const seat = state.turn;
    const opponent = seat === 0 ? 1 : 0;
    const pawns = pawnMoves(state, seat);
    if (state.wallsLeft[seat] <= 0) return pawns;
    // Walls across the opponent's path first: they are the ones that can gain.
    const walls = wallsAcross([pathOf(state, opponent), pathOf(state, seat)]);
    const [step, ...otherPawns] = pawns;
    return step ? [step, ...walls, ...otherPawns] : walls;
  }

  function searchMove(state: State, seat: Seat, options: SearchOptions): Move {
    const {
      maxDepth,
      deadline = Infinity,
      now = () => 0,
      rng = Math.random,
      yieldChance = HARD_YIELD_CHANCE,
    } = options;
    let nodes = 0;
    let enforceClock = false;

    function negamax(node: State, depth: number, alpha: number, beta: number): number {
      if (enforceClock && ++nodes % CLOCK_EVERY === 0 && now() > deadline) throw new OutOfTime();
      // The player who just moved won: worse for the side to move the sooner it happened.
      if (rules.outcome(node)) return -(WIN + depth);
      if (depth === 0) return score(node, node.turn);
      let best = -Infinity;
      for (const move of searchMoves(node)) {
        const child = play(node, node.turn, move);
        if (!child) continue;
        const value = -negamax(child, depth - 1, -beta, -alpha);
        if (value > best) best = value;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }

    const ownDistance = (node: State) => distances(node)[seat];
    const startDistance = ownDistance(state);
    const rootMoves = searchMoves({ ...state, turn: seat });
    const children = rootMoves.flatMap((move) => {
      const child = play(state, seat, move);
      if (!child) return [];
      // A wait: a pawn move that doesn't shorten the bot's own path.
      const wait = move.kind === 'pawn' && ownDistance(child) >= startDistance;
      return [{ move, child, wait }];
    });
    if (children.length === 0) throw new Error('No legal moves');
    const winning = children.find(({ child }) => wins(child, seat));
    if (winning) return winning.move;

    // A standoff can only follow a pawn move: a wall changes the board. Then the search also
    // keeps exact values for the best move that isn't a wait (a step forward or a wall), in
    // case the bot yields.
    const watchStandoff =
      yieldChance > 0 &&
      state.last?.kind === 'pawn' &&
      children.some((c) => c.wait) &&
      children.some((c) => !c.wait);

    let chosen: Move[] = [children[0]?.move as Move];
    let chosenWait = children[0]?.wait ?? false;
    let progress: Move[] = [];
    let progressValue = -Infinity;
    for (let depth = 1; depth <= maxDepth; depth++) {
      enforceClock = depth > HARD_MIN_DEPTH;
      const scored: { move: Move; value: number; wait: boolean }[] = [];
      let best = -Infinity;
      let bestProgress = -Infinity;
      try {
        for (const { move, child, wait } of children) {
          // Window just under the best so far: moves as good as it come back exact, so ties
          // are kept for the random pick.
          const floor = watchStandoff && !wait ? bestProgress : best;
          const value = -negamax(child, depth - 1, -Infinity, -(floor - 1e-6));
          scored.push({ move, value, wait });
          if (value > best) best = value;
          if (!wait && value > bestProgress) bestProgress = value;
        }
      } catch (error) {
        if (error instanceof OutOfTime) break;
        throw error;
      }
      const top = scored.filter((s) => s.value === best);
      chosen = top.map((s) => s.move);
      chosenWait = top.every((s) => s.wait);
      progress = scored.filter((s) => !s.wait && s.value === bestProgress).map((s) => s.move);
      progressValue = bestProgress;
      // Search this iteration's best first next time: more cut-offs.
      const first = chosen[0];
      children.sort((a, b) => (a.move === first ? -1 : b.move === first ? 1 : 0));
      // A forced win: deeper search can't improve on it, and the bot never yields it away.
      if (best >= WIN) return pick(chosen, rng);
    }
    if (
      watchStandoff &&
      chosenWait &&
      progress.length > 0 &&
      progressValue > -WIN / 2 && // Never yield into a forced loss.
      rng() < yieldChance
    ) {
      return pick(progress, rng);
    }
    return pick(chosen, rng);
  }

  function chooseMove(
    state: State,
    seat: Seat,
    level: BotLevel,
    rng: () => number = Math.random,
  ): Move {
    switch (level) {
      case 'easy':
        return easy(state, seat, rng);
      case 'normal':
        return normal(state, seat, rng);
      case 'hard': {
        const now = () => Date.now();
        return searchMove(state, seat, {
          maxDepth: HARD_MAX_DEPTH,
          deadline: now() + HARD_BUDGET_MS,
          now,
          rng,
        });
      }
    }
  }

  return { chooseMove, searchMove };
}
