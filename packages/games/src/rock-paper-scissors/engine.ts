// Rock, paper, scissors rules. Pure: no dependency on grammY, Supabase or React.
//
// Both players choose at the same time (ADR 0014): either seat may move while it hasn't chosen,
// so `turn` is only informational. A tie clears both hands and the throw starts again, so
// every game ends with a winner.

import { other, type MoveResult as Result, type Outcome, type Seat } from '../engine';

export { other, startingSeat, type Mode, type Outcome, type Seat } from '../engine';

export const HANDS = ['rock', 'paper', 'scissors'] as const;
export type Hand = (typeof HANDS)[number];

export interface State {
  /** Each seat's choice in the current throw; hidden from the other player until both chose. */
  hands: [Hand | null, Hand | null];
  /** The hand both players showed in the last tied throw, if the last throw was a tie. */
  tie: Hand | null;
  /** Throws played so far (ties); a tap for an older throw is out of date. */
  attempt: number;
  /** The seat that started the game. */
  starting: Seat;
  /** Informational only: the seat still to choose when one has chosen, else `starting`. */
  turn: Seat;
}

export type MoveError = 'already_chosen' | 'finished' | 'invalid_hand';

export type MoveResult = Result<State, MoveError>;

const BEATS: Record<Hand, Hand> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

export const isHand = (value: unknown): value is Hand => HANDS.includes(value as Hand);

export function initialState(starting: Seat): State {
  return { hands: [null, null], tie: null, attempt: 0, starting, turn: starting };
}

export function outcome(state: State): Outcome {
  const [a, b] = state.hands;
  if (a === null || b === null || a === b) return null;
  return { winner: BEATS[a] === b ? 0 : 1 };
}

/** The seats still to choose, in any order; none once the game ends. */
export function awaiting(state: State): Seat[] {
  if (outcome(state)) return [];
  return ([0, 1] as const).filter((seat) => state.hands[seat] === null);
}

export function legalMoves(state: State): Hand[] {
  return outcome(state) ? [] : [...HANDS];
}

export function applyMove(state: State, seat: Seat, hand: Hand): MoveResult {
  if (!isHand(hand)) return { ok: false, reason: 'invalid_hand' };
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (state.hands[seat] !== null) return { ok: false, reason: 'already_chosen' };

  const hands: State['hands'] = [...state.hands];
  hands[seat] = hand;
  const [a, b] = hands;
  if (a !== null && a === b) {
    // A tie: both choose again, the message says what they showed.
    return {
      ok: true,
      state: {
        ...state,
        hands: [null, null],
        tie: a,
        attempt: state.attempt + 1,
        turn: state.starting,
      },
    };
  }
  const turn = a === null || b === null ? other(seat) : state.starting;
  return { ok: true, state: { ...state, hands, turn } };
}
