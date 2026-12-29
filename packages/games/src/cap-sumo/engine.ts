// Cap Sumo's rules (docs/games/cap-sumo.md): push the other player's caps off a platform that
// shrinks. Everything is at rest between turns.
import { roundedVector } from '../discs/shot';
import { other, type MoveResult, type Outcome, type Seat } from '../engine';
import {
  DEFAULTS,
  MAX_SHOT,
  MIN_SHOT,
  TEAM,
  isOn,
  mirror,
  radiusAt,
  simulate,
  type Caps,
  type Move,
  type Point,
  type Shot,
} from './physics';

export const SHOT_LIMIT = 40;
/** How far each cap may start from its place, in x and in y. */
export const START_VARIATION = 12;
/** Seat 0's caps at the start; seat 1's are the same, turned 180°. */
export const START: readonly Readonly<Point>[] = [
  { x: 300, y: 390 },
  { x: 200, y: 455 },
  { x: 400, y: 455 },
  { x: 300, y: 520 },
];

export interface State {
  caps: Caps;
  /** Shots played. The platform's radius comes from it (`radiusAt`). */
  shots: number;
  turn: Seat;
  /** The last shot and the caps before it, for the replay (ADR 0022). */
  last: LastShot | null;
}
export type LastShot = Shot & { before: Caps };
export type MoveError =
  'finished' | 'not_your_turn' | 'invalid_cap' | 'invalid_move' | 'too_weak' | 'too_strong';

// Park–Miller, as in Cap Football: a seed always gives the same start.
const modulus = 2147483647;

/** A new round. The seed is the only entropy it needs. The Lab tries other starts. */
export function initialState(
  turn: Seat,
  seed = 1 + Math.floor(Math.random() * (modulus - 1)),
  start = START,
): State {
  const vary = (n: number) => {
    seed = (seed * 16807) % modulus;
    return n + Math.floor((seed / modulus) * (2 * START_VARIATION + 1)) - START_VARIATION;
  };
  const team = start.map(({ x, y }) => ({ x: vary(x), y: vary(y) }));
  return { caps: [...team, ...team.map(mirror)], shots: 0, turn, last: null };
}

/** A seat's four caps, null for the ones that are out. */
export const team = (caps: Caps, seat: Seat) => caps.slice(seat * TEAM, (seat + 1) * TEAM);

/** How many caps a seat has left. */
export const capsLeft = (caps: Caps, seat: Seat) => team(caps, seat).filter(Boolean).length;

/** An in-range vector as a move. */
export const roundedShot = (cap: number, x: number, y: number, limit = MAX_SHOT): Move => ({
  cap,
  ...roundedVector(x, y, MIN_SHOT, limit),
});

export function outcome({ caps, shots, turn }: State): Outcome {
  const mine = capsLeft(caps, turn),
    theirs = capsLeft(caps, other(turn));
  // Both lost their last cap in the same turn: whoever shot loses, and the turn has passed.
  if (!mine && !theirs) return { winner: turn };
  if (mine && theirs && shots < SHOT_LIMIT) return null;
  return mine === theirs ? 'draw' : { winner: mine > theirs ? turn : other(turn) };
}

export function applyMove(
  state: State,
  seat: Seat,
  { cap, dx, dy }: Move,
  tuning = DEFAULTS,
): MoveResult<State, MoveError> {
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (state.turn !== seat) return { ok: false, reason: 'not_your_turn' };
  // Out of range, not a number or already out.
  if (!team(state.caps, seat)[cap]) return { ok: false, reason: 'invalid_cap' };
  if (!Number.isSafeInteger(dx) || !Number.isSafeInteger(dy))
    return { ok: false, reason: 'invalid_move' };
  const strength = dx * dx + dy * dy;
  if (strength < MIN_SHOT * MIN_SHOT) return { ok: false, reason: 'too_weak' };
  if (strength > MAX_SHOT * MAX_SHOT) return { ok: false, reason: 'too_strong' };

  const last = { seat, cap, dx, dy, before: state.caps };
  const { end } = simulate(state.caps, last, radiusAt(state.shots, tuning), tuning);
  const shots = state.shots + 1;
  const radius = radiusAt(shots, tuning);
  return {
    ok: true,
    state: {
      caps: end.map((p) => (p && isOn(p, radius) ? p : null)),
      shots,
      turn: other(seat),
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
  team(state.caps, state.turn).forEach((p, cap) => {
    if (!p) return;
    for (const power of [250, 550, 990]) {
      for (const [x, y] of directions) {
        let dx = Math.round((x * power) / 1000),
          dy = Math.round((y * power) / 1000);
        for (let i = 0; i < 4; i++) {
          moves.push({ cap, dx, dy });
          [dx, dy] = [-dy, dx];
        }
      }
    }
  });
  return moves;
}
