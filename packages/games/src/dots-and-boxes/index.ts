import { z } from 'zod';
import type { GameEngine } from '../engine';
import { chooseMove } from './ai';
import {
  LINE_COUNT,
  applyMove,
  initialState,
  legalMoves,
  outcome,
  type MoveError,
  type State,
} from './engine';

export * from './engine';
export { BOT_LEVELS, type BotLevel } from '../engine';
export { chooseMove } from './ai';

const moveSchema = z.object({
  line: z
    .number()
    .int()
    .min(0)
    .max(LINE_COUNT - 1),
});

/** Dots and boxes as a GameEngine. A move is the line index (0–30), stored as `{ line }`. */
export const dotsAndBoxes = {
  type: 'dots-and-boxes',
  initialState,
  parseMove: (input) => moveSchema.safeParse(input).data?.line,
  encodeMove: (line) => ({ line }),
  applyMove,
  outcome,
  legalMoves,
  chooseMove,
} satisfies GameEngine<State, number, MoveError>;
