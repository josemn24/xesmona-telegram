// Cap Golf's rules (docs/games/cap-golf.md): one cap each, the same three holes, the fewest shots
// wins. Everything is at rest between turns.
import { roundedVector } from '../discs/shot';
import { other, type MoveResult, type Outcome, type Seat } from '../engine';
import { HOLES } from './holes';
import { DEFAULTS, MAX_SHOT, MIN_SHOT, simulate, type Caps, type Move, type Shot } from './physics';

/** Most shots on a hole. Whoever takes them has finished it, holed or not. */
export const SHOT_LIMIT = 8;
/**
 * How many shots the state keeps for the replay. The most in one save (ADR 0015): the person's,
 * the bot's `SHOT_LIMIT` to finish the hole alone and its first on the next.
 */
export const RECENT = SHOT_LIMIT + 2;

type Pair<T> = readonly [T, T];

export interface State {
  /** The hole being played, from 0. */
  hole: number;
  caps: Caps;
  /** Whether each seat has finished this hole. */
  finished: Pair<boolean>;
  /** Each seat's shots on each hole. */
  strokes: Pair<readonly number[]>;
  /** The seat that started the round. */
  starting: Seat;
  turn: Seat;
  /** Shots played in the round. */
  shots: number;
  /** The last shots, oldest first, for the replay (ADR 0022). */
  recent: readonly PlayedShot[];
}
export interface PlayedShot extends Shot {
  hole: number;
  /** The caps before it. The shooter's is null if it was its first shot, from the tee. */
  before: Caps;
}
export type MoveError = 'finished' | 'not_your_turn' | 'invalid_move' | 'too_weak' | 'too_strong';

/** The players take turns starting the holes. */
export const starterOf = (hole: number, starting: Seat): Seat =>
  hole % 2 === 0 ? starting : other(starting);

export function initialState(starting: Seat): State {
  const none = HOLES.map(() => 0);
  return {
    hole: 0,
    caps: [null, null],
    finished: [false, false],
    strokes: [none, none],
    starting,
    turn: starterOf(0, starting),
    shots: 0,
    recent: [],
  };
}

/** A seat's shots in the round. */
export const totalOf = ({ strokes }: Pick<State, 'strokes'>, seat: Seat) =>
  strokes[seat].reduce((sum, n) => sum + n, 0);

/** An in-range vector as a move. */
export const roundedShot = (x: number, y: number, limit = MAX_SHOT): Move =>
  roundedVector(x, y, MIN_SHOT, limit);

export function outcome(state: State): Outcome {
  // Between holes, `finished` is already false for the next one.
  if (!state.finished[0] || !state.finished[1]) return null;
  const a = totalOf(state, 0),
    b = totalOf(state, 1);
  return a === b ? 'draw' : { winner: a < b ? 0 : 1 };
}

export function applyMove(
  state: State,
  seat: Seat,
  { dx, dy }: Move,
  tuning = DEFAULTS,
): MoveResult<State, MoveError> {
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (state.turn !== seat) return { ok: false, reason: 'not_your_turn' };
  if (!Number.isSafeInteger(dx) || !Number.isSafeInteger(dy))
    return { ok: false, reason: 'invalid_move' };
  const strength = dx * dx + dy * dy;
  if (strength < MIN_SHOT * MIN_SHOT) return { ok: false, reason: 'too_weak' };
  if (strength > MAX_SHOT * MAX_SHOT) return { ok: false, reason: 'too_strong' };

  const { hole } = state;
  const shot: PlayedShot = { seat, dx, dy, hole, before: state.caps };
  const { end, drops } = simulate(HOLES[hole]!, state.caps, shot, tuning);
  const count = (of: Seat) =>
    of === seat ? state.strokes[of].map((n, i) => (i === hole ? n + 1 : n)) : state.strokes[of];
  const strokes = [count(0), count(1)] as const;
  const isDone = (of: Seat) =>
    state.finished[of] ||
    strokes[of][hole]! >= SHOT_LIMIT ||
    drops.some((drop) => drop.seat === of && drop.into === 'hole');
  const finished = [isDone(0), isDone(1)] as const;
  const next = {
    ...state,
    strokes,
    shots: state.shots + 1,
    recent: [...state.recent, shot].slice(-RECENT),
  };
  if (finished[0] && finished[1] && hole + 1 < HOLES.length)
    return {
      ok: true,
      state: {
        ...next,
        hole: hole + 1,
        caps: [null, null],
        finished: [false, false],
        turn: starterOf(hole + 1, state.starting),
      },
    };
  return {
    ok: true,
    state: {
      ...next,
      // Whoever reaches the shot limit without holing leaves the board too.
      caps: [finished[0] ? null : end[0], finished[1] ? null : end[1]],
      finished,
      turn: finished[other(seat)] ? seat : other(seat),
    },
  };
}

// Representative vectors only. Any in-range integer vector is legal.
const directions = [
  [1000, 0],
  [924, 383],
  [707, 707],
  [383, 924],
] as const;
export function legalMoves(state: State): Move[] {
  if (outcome(state)) return [];
  const moves: Move[] = [];
  for (const power of [250, 550, 990]) {
    for (const [x, y] of directions) {
      let dx = Math.round((x * power) / 1000),
        dy = Math.round((y * power) / 1000);
      for (let i = 0; i < 4; i++) {
        moves.push({ dx, dy });
        [dx, dy] = [-dy, dx];
      }
    }
  }
  return moves;
}
