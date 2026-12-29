// Golf with a ball (docs/plans/cap-golf-ball.md): a cap and a ball each, and one hole. The first
// ball in wins. A prototype for the Lab: no bot, server or database knows it.
import type { Area, Hole } from '../cap-golf/holes';
import { MAX_SHOT, MIN_SHOT, type Move } from '../cap-golf/physics';
import { distance2 } from '../discs';
import { other, type MoveResult, type Outcome, type Seat } from '../engine';
import { DEFAULTS, ballOf, simulate, type Pieces, type Shot } from './physics';

/** Most shots each. Then the ball nearest to the hole wins. */
export const SHOT_LIMIT = 12;

const mirrored = ({ left, right, ...rest }: Area): Area => ({
  ...rest,
  left: 600 - right,
  right: 600 - left,
});
const bunker: Area = { left: 60, top: 170, right: 190, bottom: 300 };
/** The same for both sides: the right half mirrors the left one. */
export const HOLE: Hole = {
  tee: { x: 300, y: 850 },
  cup: { x: 300, y: 170 },
  walls: [],
  sand: [bunker, mirrored(bunker)],
  water: [{ left: 265, top: 400, right: 335, bottom: 550 }],
};
/** Each cap behind its ball, and the balls near enough to be hit from the start. */
export const START: Pieces = [
  { x: 240, y: 890 },
  { x: 360, y: 890 },
  { x: 250, y: 800 },
  { x: 350, y: 800 },
];

export interface State {
  pieces: Pieces;
  starting: Seat;
  turn: Seat;
  /** Shots played by both. */
  shots: number;
  /** The last shot and the board before it, for the replay. */
  last: PlayedShot | null;
}
export interface PlayedShot extends Shot {
  before: Pieces;
}
export type MoveError = 'finished' | 'not_your_turn' | 'invalid_move' | 'too_weak' | 'too_strong';

export const initialState = (starting: Seat): State => ({
  pieces: START,
  starting,
  turn: starting,
  shots: 0,
  last: null,
});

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
  const a = distance2(pieces[2]!, HOLE.cup),
    b = distance2(pieces[3]!, HOLE.cup);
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
      pieces: simulate(HOLE, state.pieces, last, tuning).end,
      turn: other(seat),
      shots: state.shots + 1,
      last,
    },
  };
}
