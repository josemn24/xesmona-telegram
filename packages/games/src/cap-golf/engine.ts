// Cap Golf's rules (docs/games/cap-golf.md): a cap and a ball each, on one of the holes. The first ball in
// wins. Everything is at rest between turns.
import { distance2 } from '../discs';
import { roundedVector } from '../discs/shot';
import { other, pick, type MoveResult, type Outcome, type Seat } from '../engine';
import { HOLES } from './holes';
import {
  DEFAULTS,
  MAX_SHOT,
  MIN_SHOT,
  ballOf,
  simulate,
  type Move,
  type Pieces,
  type Shot,
} from './physics';

/** Most shots each. Then the ball nearest to the hole wins. */
export const SHOT_LIMIT = 12;

/** The same on every hole: each cap behind its ball, and the balls near enough to be hit from the start. */
export const START: Pieces = [
  { x: 240, y: 890 },
  { x: 360, y: 890 },
  { x: 250, y: 800 },
  { x: 350, y: 800 },
];

export interface State {
  /** Its place in `HOLES`: the same one for the whole match. */
  hole: number;
  pieces: Pieces;
  starting: Seat;
  turn: Seat;
  /** Shots played by both. */
  shots: number;
  /** The last shot and the board before it, for the replay (ADR 0022). */
  last: PlayedShot | null;
}
export interface PlayedShot extends Shot {
  before: Pieces;
}
export type MoveError = 'finished' | 'not_your_turn' | 'invalid_move' | 'too_weak' | 'too_strong';

export const initialState = (starting: Seat, hole = 0): State => ({
  hole,
  pieces: START,
  starting,
  turn: starting,
  shots: 0,
  last: null,
});

/** Draws the hole of a new round: any of them, but never `last`, the one of the round before. */
export const drawHole = (rng: () => number, last?: number) =>
  pick(
    HOLES.map((_, hole) => hole).filter((hole) => hole !== last),
    rng,
  );

/** The hole a match is played on. */
export const holeOf = ({ hole }: Pick<State, 'hole'>) => HOLES[hole]!;

/** A seat's shots in the round. */
export const shotsOf = ({ shots, starting }: State, seat: Seat) =>
  seat === starting ? Math.ceil(shots / 2) : Math.floor(shots / 2);

/** An in-range vector as a move. */
export const roundedShot = (x: number, y: number, limit = MAX_SHOT): Move =>
  roundedVector(x, y, MIN_SHOT, limit);

/** Whether a seat's ball is in the hole. */
export const isHoled = ({ pieces }: State, seat: Seat) => pieces[ballOf(seat)] === null;

/** The starter's ball is in, and the other has one shot left to draw. */
export const isLastReply = (state: State) =>
  outcome(state) === null && isHoled(state, state.starting);

export function outcome(state: State): Outcome {
  const { pieces, starting, last, shots } = state;
  const second = other(starting);
  const first = isHoled(state, starting);
  if (first && isHoled(state, second)) return 'draw';
  if (isHoled(state, second)) return { winner: second };
  // The starter always has the shot more: the other may answer it.
  if (first) return last?.seat === starting ? null : { winner: starting };
  if (shots < 2 * SHOT_LIMIT) return null;
  const { cup } = holeOf(state);
  const a = distance2(pieces[2]!, cup),
    b = distance2(pieces[3]!, cup);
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
  const last: PlayedShot = { seat, dx, dy, before: state.pieces };
  return {
    ok: true,
    state: {
      ...state,
      pieces: simulate(holeOf(state), state.pieces, last, tuning).end,
      turn: other(seat),
      shots: state.shots + 1,
      last,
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
