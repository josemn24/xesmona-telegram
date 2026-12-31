import { z } from 'zod';
import type { GameEngine } from '../engine';
import { chooseMove } from './ai';
import {
  CELLS,
  applyMove,
  initialState,
  legalMoves,
  outcome,
  type MoveError,
  type State,
} from './engine';

export * from './engine';
export { chooseMove } from './ai';

const moveSchema = z.object({
  cell: z
    .number()
    .int()
    .min(0)
    .max(CELLS - 1),
});

/** Five in a row as a GameEngine. A move is the cell (0–120), stored as `{ cell }`. */
export const fiveInARow = {
  type: 'five-in-a-row',
  initialState,
  parseMove: (input) => moveSchema.safeParse(input).data?.cell,
  encodeMove: (cell) => ({ cell }),
  applyMove,
  outcome,
  legalMoves,
  chooseMove,
} satisfies GameEngine<State, number, MoveError>;
