import { other, type MoveResult, type Outcome, type Seat } from '../engine';
import {
  DEFAULTS,
  MAX_SHOT,
  MIN_SHOT,
  TEAM,
  simulate,
  type Move,
  type Position,
  type Shot,
} from './physics';
import { layout } from './formations';

export const WIN = 2;
export const SHOT_LIMIT = 60;
export const KICKOFF_MAX_SHOT = 470;
export const KICKOFF_VARIATION = 12;
export interface State extends Position {
  isKickoff: boolean;
  formationSeed: number;
  score: [number, number];
  shots: number;
  turn: Seat;
  last: (Shot & { before: Position }) | null;
}
export type MoveError =
  'finished' | 'not_your_turn' | 'invalid_cap' | 'too_weak' | 'too_strong' | 'invalid_move';

// Park–Miller advances four times per formation. Only creation needs entropy:
// a prediction and the server must agree even when a bot replies in the same save.
const modulus = 2147483647;
function restart(seed: number) {
  const position = layout(['f3', 'f3'], () => {
    seed = (seed * 16807) % modulus;
    return Math.floor((seed / modulus) * (2 * KICKOFF_VARIATION + 1)) - KICKOFF_VARIATION;
  });
  return { ...position, formationSeed: seed, isKickoff: true };
}

export function maxShot(state: State) {
  return state.isKickoff || state.shots === 0 ? KICKOFF_MAX_SHOT : MAX_SHOT;
}

/** Round an in-range vector for the wire without pushing diagonals past either bound. */
export function roundedShot(cap: number, x: number, y: number, limit: number): Move {
  let dx = Math.round(x),
    dy = Math.round(y);
  const d2 = dx * dx + dy * dy;
  const adjust = d2 > limit * limit ? -1 : d2 < MIN_SHOT * MIN_SHOT ? 1 : 0;
  if (Math.abs(dx) >= Math.abs(dy)) dx += adjust * Math.sign(dx);
  else dy += adjust * Math.sign(dy);
  return { cap, dx, dy };
}

// The kick-off layout no longer depends on tuning; the parameter keeps callers' positions.
export function initialState(
  turn: Seat,
  _tuning = DEFAULTS,
  seed = 1 + Math.floor(Math.random() * (modulus - 1)),
): State {
  return { ...restart(seed), score: [0, 0], shots: 0, turn, last: null };
}

export function outcome(state: State): Outcome {
  const [a, b] = state.score;
  if (a < WIN && b < WIN && state.shots < SHOT_LIMIT) return null;
  return a === b ? 'draw' : { winner: a > b ? 0 : 1 };
}

export function applyMove(
  state: State,
  seat: Seat,
  move: Move,
  tuning = DEFAULTS,
): MoveResult<State, MoveError> {
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (state.turn !== seat) return { ok: false, reason: 'not_your_turn' };
  const { cap, dx, dy } = move;
  if (!Number.isInteger(cap) || cap < 0 || cap >= TEAM) return { ok: false, reason: 'invalid_cap' };
  if (!Number.isSafeInteger(dx) || !Number.isSafeInteger(dy))
    return { ok: false, reason: 'invalid_move' };
  const strength = dx * dx + dy * dy;
  if (strength < MIN_SHOT * MIN_SHOT) return { ok: false, reason: 'too_weak' };
  const limit = maxShot(state);
  if (strength > limit * limit) return { ok: false, reason: 'too_strong' };

  // Keep history one shot deep, even when playing a long game.
  const before = { caps: state.caps, ball: state.ball };
  const last = { seat, cap, dx, dy, before };
  const { end, goal } = simulate(before, last, tuning);
  const score: [number, number] = [...state.score];
  if (goal !== null) score[goal]++;
  return {
    ok: true,
    state: {
      ...(goal === null
        ? { ...end, isKickoff: false, formationSeed: state.formationSeed ?? 1 }
        : restart(state.formationSeed ?? 1)),
      turn: other(seat),
      shots: state.shots + 1,
      score,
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
  const powers =
    maxShot(state) === KICKOFF_MAX_SHOT ? [120, 250, KICKOFF_MAX_SHOT - 1] : [250, 550, 990];
  for (let cap = 0; cap < TEAM; cap++) {
    for (const power of powers) {
      for (const [x, y] of directions) {
        let dx = Math.round((x * power) / 1000),
          dy = Math.round((y * power) / 1000);
        for (let i = 0; i < 4; i++) {
          moves.push({ cap, dx, dy });
          [dx, dy] = [-dy, dx];
        }
      }
    }
  }
  return moves;
}
