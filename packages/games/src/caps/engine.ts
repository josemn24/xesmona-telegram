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
import { FORMATION_IDS, layout, type FormationId, type Layout } from './formations';

export const WIN = 2;
export const SHOT_LIMIT = 60;
export const KICKOFF_MAX_SHOT = 470;
export const KICKOFF_VARIATION = 12;
export interface State extends Position {
  /**
   * Each seat's formation, null until it has chosen (ADR 0023). While one is null the round is
   * in its setup: `caps` is empty and `turn` names a seat still to choose.
   */
  formations: [Layout | null, Layout | null];
  /** The seat that takes the round's first kick-off. */
  starting: Seat;
  isKickoff: boolean;
  formationSeed: number;
  score: [number, number];
  shots: number;
  turn: Seat;
  last: (Shot & { before: Position }) | null;
}
/** Choosing a formation during the round's setup. */
export interface FormationMove {
  formation: FormationId;
}
/** A move is a shot, as `simulate` takes it, or a formation choice. */
export type CapsMove = Move | FormationMove;
export type MoveError =
  | 'finished'
  | 'not_your_turn'
  | 'not_ready'
  | 'already_chosen'
  | 'invalid_cap'
  | 'too_weak'
  | 'too_strong'
  | 'invalid_move';

// Park–Miller advances four times per formation. Only creation needs entropy:
// a prediction and the server must agree even when a bot replies in the same save.
const modulus = 2147483647;
function restart(seed: number, formations: readonly [Layout, Layout]) {
  const position = layout(formations, () => {
    seed = (seed * 16807) % modulus;
    return Math.floor((seed / modulus) * (2 * KICKOFF_VARIATION + 1)) - KICKOFF_VARIATION;
  });
  return { ...position, formationSeed: seed, isKickoff: true };
}

/**
 * States saved before formations have neither `formations` nor `starting`: they play on with F3
 * for both teams. Every entry point reads the state through this.
 */
export function normalise(state: State): State {
  if (state.formations) return state;
  return { ...state, formations: ['f3', 'f3'], starting: state.turn };
}

/** The round is waiting for at least one formation. */
export function isSetup(state: State) {
  const [a, b] = normalise(state).formations;
  return a === null || b === null;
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

/**
 * A new round. The seed is drawn here, the only entropy a round needs. Without `setup` both teams
 * start in F3 at once, as before formations. With it both formations are unchosen and the pieces
 * are placed from the seed when the second one arrives (ADR 0023). The kick-off layout no longer
 * depends on tuning; the parameter keeps callers' positions.
 */
export function initialState(
  turn: Seat,
  _tuning = DEFAULTS,
  seed = 1 + Math.floor(Math.random() * (modulus - 1)),
  setup = false,
): State {
  const round = { score: [0, 0] as [number, number], shots: 0, turn, starting: turn, last: null };
  if (!setup) return { ...restart(seed, ['f3', 'f3']), formations: ['f3', 'f3'], ...round };
  const empty = { caps: [], ball: { x: 300, y: 500 }, isKickoff: true, formationSeed: seed };
  return { ...empty, formations: [null, null], ...round };
}

/** The seats still to choose during setup, then the seat to shoot until the match ends. */
export function awaiting(state: State): Seat[] {
  const s = normalise(state);
  if (isSetup(s)) return ([0, 1] as const).filter((seat) => s.formations[seat] === null);
  return outcome(s) ? [] : [s.turn];
}

function choose(state: State, seat: Seat, formation: FormationId): MoveResult<State, MoveError> {
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (state.formations[seat] !== null) return { ok: false, reason: 'already_chosen' };
  if (!FORMATION_IDS.includes(formation)) return { ok: false, reason: 'invalid_move' };
  const formations: State['formations'] = [...state.formations];
  formations[seat] = formation;
  const [a, b] = formations;
  // Until both are in, `turn` is the seat still to choose; either may choose first (ADR 0014).
  if (a === null || b === null)
    return { ok: true, state: { ...state, formations, turn: other(seat) } };
  return {
    ok: true,
    state: {
      ...state,
      ...restart(state.formationSeed, [a, b]),
      formations,
      turn: state.starting,
      shots: 0,
      last: null,
    },
  };
}

export function outcome(state: State): Outcome {
  const [a, b] = state.score;
  if (a < WIN && b < WIN && state.shots < SHOT_LIMIT) return null;
  return a === b ? 'draw' : { winner: a > b ? 0 : 1 };
}

export function applyMove(
  previous: State,
  seat: Seat,
  move: CapsMove,
  tuning = DEFAULTS,
): MoveResult<State, MoveError> {
  const state = normalise(previous);
  if ('formation' in move) return choose(state, seat, move.formation);
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (isSetup(state)) return { ok: false, reason: 'not_ready' };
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
  // After a goal each team goes back to its own formation.
  const formations = state.formations as [Layout, Layout];
  return {
    ok: true,
    state: {
      ...state,
      ...(goal === null
        ? { ...end, isKickoff: false, formationSeed: state.formationSeed ?? 1 }
        : restart(state.formationSeed ?? 1, formations)),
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
export function legalMoves(previous: State): CapsMove[] {
  const state = normalise(previous);
  if (outcome(state)) return [];
  if (isSetup(state))
    return state.formations[state.turn] === null
      ? FORMATION_IDS.map((formation) => ({ formation }))
      : [];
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
