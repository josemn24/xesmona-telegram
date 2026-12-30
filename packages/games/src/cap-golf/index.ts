import { z } from 'zod';
import type { GameEngine } from '../engine';
import { chooseMove } from './ai';
import {
  applyMove,
  drawHole,
  initialState,
  legalMoves,
  outcome,
  type MoveError,
  type State,
} from './engine';
import type { Move } from './physics';

export * from './engine';
export * from './holes';
export * from './physics';

const moveSchema = z.strictObject({ dx: z.int(), dy: z.int() });

/** Nothing is hidden, so no `viewFor`. */
export const capGolf = {
  type: 'cap-golf',
  // The server draws the hole and saves it in the state, so both players get the same one.
  initialState: (starting) => initialState(starting, drawHole(Math.random)),
  rematchState: ({ hole }, starting, rng = Math.random) =>
    initialState(starting, drawHole(rng, hole)),
  parseMove: (value) => moveSchema.safeParse(value).data,
  encodeMove: ({ dx, dy }) => ({ dx, dy }),
  applyMove: (state, seat, move) => applyMove(state, seat, move),
  outcome,
  legalMoves,
  chooseMove,
} satisfies GameEngine<State, Move, MoveError>;
