import { z } from 'zod';
import type { GameEngine } from '../engine';
import {
  CELL_COUNT,
  FLEET,
  SIZE,
  applyMove,
  awaiting,
  initialState,
  legalMoves,
  outcome,
  type Move,
  type MoveError,
  type State,
} from './engine';
import { chooseMove } from './ai';
import { viewFor } from './view';

export * from './engine';
export * from './view';
export { randomFleet } from './random';
export { BOT_LEVELS, chooseMove, type BotLevel } from './ai';

const cell = z
  .number()
  .int()
  .min(0)
  .max(CELL_COUNT - 1);
const shipSchema = z.object({
  cell,
  length: z.number().int().min(1).max(SIZE),
  vertical: z.boolean(),
});
const moveSchema = z.union([
  z.object({ shot: cell }),
  z.object({ fleet: z.array(shipSchema).length(FLEET.length) }),
]);

/**
 * Sink the Fleet as a GameEngine. A move is `{ fleet: Ship[] }` during setup, which either seat
 * makes in any order (ADR 0014), or `{ shot: 0..63 }`. Clients get views, never the state
 * (ADR 0016). The bot places a random fleet, then shoots by level.
 */
export const fleet = {
  type: 'fleet',
  initialState,
  parseMove: (input): Move | undefined => {
    const move = moveSchema.safeParse(input).data;
    if (!move) return undefined;
    return 'shot' in move ? { shot: move.shot } : { fleet: move.fleet };
  },
  encodeMove: (move) =>
    'shot' in move
      ? { shot: move.shot }
      : { fleet: move.fleet.map(({ cell, length, vertical }) => ({ cell, length, vertical })) },
  applyMove,
  outcome,
  legalMoves,
  chooseMove,
  viewFor,
  simultaneous: (move) => 'fleet' in move,
  awaiting,
} satisfies GameEngine<State, Move, MoveError>;
