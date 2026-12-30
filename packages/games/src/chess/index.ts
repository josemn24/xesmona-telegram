import { z } from 'zod';
import type { GameEngine } from '../engine';
import {
  applyMove,
  initialState,
  legalMoves,
  outcome,
  type Move,
  type MoveError,
  type State,
} from './engine';

export * from './engine';

const square = z.string().regex(/^[a-h][1-8]$/);
// Strict: resigning and draw offers (ADR 0026) are refused until they are built, instead of being
// played as if they said nothing.
const moveSchema = z.strictObject({
  from: square,
  to: square,
  promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
});

/** Chess as a GameEngine. No `chooseMove`: the bot is the last phase (docs/plans/chess.md). */
export const chess = {
  type: 'chess',
  initialState,
  parseMove: (input): Move | undefined => {
    const move = moveSchema.safeParse(input).data;
    if (!move) return undefined;
    const { from, to, promotion } = move;
    return promotion ? { from, to, promotion } : { from, to };
  },
  encodeMove: ({ from, to, promotion }) => ({ from, to, ...(promotion && { promotion }) }),
  applyMove,
  outcome,
  legalMoves,
} satisfies GameEngine<State, Move, MoveError>;
