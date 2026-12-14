import { z } from 'zod';
import type { GameEngine, Seat } from '../engine';
import { chooseMove } from './ai';
import {
  applyMove,
  awaiting,
  initialState,
  legalMoves,
  outcome,
  type CapsMove,
  type MoveError,
  type State,
} from './engine';
import { FORMATION_IDS } from './formations';
import { TEAM, type Tuning } from './physics';

export * from './physics';
export * from './engine';
export * from './formations';
// viewFor and isPublic join the engine object with the server's per-state broadcasts
// (ADR 0023, part 2). Wired earlier, clients would stop predicting shots.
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
  // F3 is internal: only the four offered formations are accepted (ADR 0023).
  z.strictObject({ formation: z.enum(FORMATION_IDS) }),
]);
export const caps = {
  type: 'caps',
  // Rounds start without the formation setup until the Mini App can show it (ADR 0023, part 4).
  initialState: (starting: Seat, tuning?: Tuning, seed?: number) =>
    initialState(starting, tuning, seed),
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
} satisfies GameEngine<State, CapsMove, MoveError>;
