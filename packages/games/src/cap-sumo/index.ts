import { z } from 'zod';
import type { GameEngine, Seat } from '../engine';
import { applyMove, initialState, legalMoves, outcome, type MoveError, type State } from './engine';
import { TEAM, type Move } from './physics';

export * from './engine';
export * from './physics';

const moveSchema = z.strictObject({
  cap: z
    .int()
    .min(0)
    .max(TEAM - 1),
  dx: z.int(),
  dy: z.int(),
});

/** No `chooseMove`: there is no bot yet. Nothing is hidden, so no `viewFor`. */
export const capSumo = {
  type: 'cap-sumo',
  initialState: (starting: Seat) => initialState(starting),
  parseMove: (value) => moveSchema.safeParse(value).data,
  encodeMove: ({ cap, dx, dy }) => ({ cap, dx, dy }),
  applyMove: (state, seat, move) => applyMove(state, seat, move),
  outcome,
  legalMoves,
} satisfies GameEngine<State, Move, MoveError>;
