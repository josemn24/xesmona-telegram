import { z } from 'zod';
import type { GameEngine } from '../engine';
import { chooseMove } from './ai';
import { applyMove, initialState, legalMoves, outcome, type MoveError, type State } from './engine';
import { TEAM, type Move } from './physics';

export * from './physics';
export * from './engine';
export * from './formations';

const moveSchema = z.strictObject({
  cap: z
    .int()
    .min(0)
    .max(TEAM - 1),
  dx: z.int(),
  dy: z.int(),
});
export const caps = {
  type: 'caps',
  initialState,
  parseMove: (value) => moveSchema.safeParse(value).data,
  encodeMove: ({ cap, dx, dy }) => ({ cap, dx, dy }),
  applyMove,
  outcome,
  legalMoves,
  chooseMove,
} satisfies GameEngine<State, Move, MoveError>;
