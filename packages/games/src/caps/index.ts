import { z } from 'zod';
import type { GameEngine, Seat } from '../engine';
import { chooseMove } from './ai';
import {
  applyMove,
  awaiting,
  initialState,
  legalMoves,
  outcome,
  timeout,
  type CapsMove,
  type MoveError,
  type State,
} from './engine';
import { FORMATION_IDS } from './formations';
import { TEAM, type Tuning } from './physics';
import { clockDelayMs } from './replay';
import { isPublic, viewFor } from './view';

export * from './physics';
export * from './engine';
export * from './formations';
export * from './replay';
export * from './view';

const moveSchema = z.union([
  z.strictObject({
    cap: z
      .int()
      .min(0)
      .max(TEAM - 1),
    dx: z.int(),
    dy: z.int(),
  }),
  // Only the four offered formations (ADR 0023).
  z.strictObject({ formation: z.enum(FORMATION_IDS) }),
]);
export const caps = {
  type: 'caps',
  // Every round opens in the formation setup: both players choose, then the pieces are placed
  // (ADR 0023).
  initialState: (starting: Seat, tuning?: Tuning, seed?: number) =>
    initialState(starting, tuning, seed, true),
  parseMove: (value) => moveSchema.safeParse(value).data,
  encodeMove: (move) =>
    'formation' in move
      ? { formation: move.formation }
      : { cap: move.cap, dx: move.dx, dy: move.dy },
  applyMove,
  outcome,
  legalMoves,
  chooseMove,
  simultaneous: (move) => 'formation' in move,
  awaiting,
  // Only the formation setup is hidden. Afterwards every view is the state: saves store
  // `state_public`, broadcasts carry the state again and clients predict shots (ADR 0023).
  viewFor,
  isPublic,
  // Competitive mode (ADR 0024): replays use nobody's time, and a timeout is a goal.
  clockDelayMs,
  timeout,
} satisfies GameEngine<State, CapsMove, MoveError>;
