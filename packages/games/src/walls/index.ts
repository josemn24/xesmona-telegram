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
import { ANCHOR_COUNT, SQUARES } from './paths';

export * from './engine';
export * from './paths';
export * from './notation';

const index = (size: number) =>
  z
    .number()
    .int()
    .min(0)
    .max(size - 1);

const moveSchema = z.union([
  z.object({ to: index(SQUARES) }).strict(),
  z.object({ h: index(ANCHOR_COUNT) }).strict(),
  z.object({ v: index(ANCHOR_COUNT) }).strict(),
]);

function parseMove(input: unknown): Move | undefined {
  const move = moveSchema.safeParse(input).data;
  if (!move) return undefined;
  if ('to' in move) return { kind: 'pawn', to: move.to };
  if ('h' in move) return { kind: 'wall', orientation: 'h', at: move.h };
  return { kind: 'wall', orientation: 'v', at: move.v };
}

function encodeMove(move: Move): Record<string, number> {
  return move.kind === 'pawn' ? { to: move.to } : { [move.orientation]: move.at };
}

/**
 * Walls as a GameEngine. A move is stored as `{ to }` (pawn target square), `{ h }` or `{ v }`
 * (wall anchor). No `chooseMove` until Phase 4c, so there is no "Play vs bot" yet (ADR 0012).
 */
export const walls = {
  type: 'walls',
  initialState,
  parseMove,
  encodeMove,
  applyMove,
  outcome,
  legalMoves,
} satisfies GameEngine<State, Move, MoveError>;
