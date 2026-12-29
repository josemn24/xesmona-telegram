import { z } from 'zod';
import type { GameEngine } from '../engine';
import { applyMove, initialState, legalMoves, outcome, type MoveError, type State } from './engine';
import type { Move } from './physics';

export * from './engine';
export * from './holes';
export * from './physics';

const moveSchema = z.strictObject({ dx: z.int(), dy: z.int() });

/** Nothing is hidden, so no `viewFor`. There is no bot yet, so no `chooseMove`. */
export const capGolf = {
  type: 'cap-golf',
  // Always the first hole, until the others are tried in the Lab.
  initialState: (starting) => initialState(starting),
  parseMove: (value) => moveSchema.safeParse(value).data,
  encodeMove: ({ dx, dy }) => ({ dx, dy }),
  applyMove: (state, seat, move) => applyMove(state, seat, move),
  outcome,
  legalMoves,
} satisfies GameEngine<State, Move, MoveError>;
