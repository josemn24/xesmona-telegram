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
// Strict: a move with anything else in it is refused, not played without it.
const moveSchema = z.union([
  z.strictObject({
    from: square,
    to: square,
    promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
    offerDraw: z.literal(true).optional(),
  }),
  z.strictObject({ action: z.enum(['resign', 'acceptDraw']) }),
]);

const clean = (move: z.infer<typeof moveSchema>) => {
  if ('action' in move) return { action: move.action };
  const { from, to, promotion, offerDraw } = move;
  return { from, to, ...(promotion && { promotion }), ...(offerDraw && { offerDraw }) };
};

/** Chess as a GameEngine. No `chooseMove`: the bot is the last phase (docs/plans/chess.md). */
export const chess = {
  type: 'chess',
  initialState,
  parseMove: (input): Move | undefined => {
    const move = moveSchema.safeParse(input).data;
    return move && clean(move);
  },
  encodeMove: (move) => clean(move),
  applyMove,
  outcome,
  legalMoves,
  // Resigning is allowed on either turn, so it is tried again if the other's move is saved first.
  simultaneous: (move) => 'action' in move && move.action === 'resign',
} satisfies GameEngine<State, Move, MoveError>;
