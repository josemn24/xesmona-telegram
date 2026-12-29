import { z } from 'zod';
import type { GameEngine } from '../engine';
import { chooseMove } from './ai';
import {
  HANDS,
  applyMove,
  awaiting,
  initialState,
  legalMoves,
  outcome,
  type Hand,
  type MoveError,
  type State,
} from './engine';

export * from './engine';
export { chooseMove } from './ai';

const moveSchema = z.object({ hand: z.number().int().min(0).max(2) });

/** Rock, paper, scissors as a GameEngine. A move is a hand, stored as `{ hand: 0 | 1 | 2 }`. */
export const rockPaperScissors = {
  type: 'rock-paper-scissors',
  initialState,
  parseMove: (input) => {
    const index = moveSchema.safeParse(input).data?.hand;
    return index === undefined ? undefined : HANDS[index];
  },
  encodeMove: (hand: Hand) => ({ hand: HANDS.indexOf(hand) }),
  applyMove,
  outcome,
  legalMoves,
  chooseMove,
  // Both players choose at the same time (ADR 0014).
  simultaneous: () => true,
  // So `turn`, informational here, doesn't name them.
  awaiting,
} satisfies GameEngine<State, Hand, MoveError>;
