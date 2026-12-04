import { z } from 'zod';
import type { GameEngine } from '../engine';
import { createAi } from './ai';
import { createRules, type Move, type MoveError, type Rules, type State } from './engine';
import { createNotation, type Notation } from './notation';
import { WALL_RACE_BOARD, WALLS_BOARD, type Board } from './paths';

export * from './engine';
export * from './paths';
export * from './notation';
export { HARD_BUDGET_MS } from './ai';

/** A game played by Walls' rules on one board: its engine, board, rules and notation. */
export interface WallsVariant<Type extends string = string> {
  engine: GameEngine<State, Move, MoveError> & {
    type: Type;
    chooseMove: NonNullable<GameEngine<State, Move, MoveError>['chooseMove']>;
  };
  board: Board;
  rules: Rules;
  notation: Notation;
}

const index = (size: number) =>
  z
    .number()
    .int()
    .min(0)
    .max(size - 1);

/**
 * A Walls game on a board as a GameEngine. A move is stored as `{ to }` (pawn target square),
 * `{ h }` or `{ v }` (wall anchor). The bot (`walls/ai.ts`, Phase 4c) plays every board.
 */
export function wallsVariant<Type extends string>(type: Type, board: Board): WallsVariant<Type> {
  const rules = createRules(board);
  const moveSchema = z.union([
    z.object({ to: index(board.squares) }).strict(),
    z.object({ h: index(board.anchorCount) }).strict(),
    z.object({ v: index(board.anchorCount) }).strict(),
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

  const engine = {
    type,
    initialState: rules.initialState,
    parseMove,
    encodeMove,
    applyMove: rules.applyMove,
    outcome: rules.outcome,
    legalMoves: rules.legalMoves,
    chooseMove: createAi(board, rules).chooseMove,
  } satisfies GameEngine<State, Move, MoveError>;

  return { engine, board, rules, notation: createNotation(board) };
}

export const WALLS_VARIANT = wallsVariant('walls', WALLS_BOARD);
export const walls = WALLS_VARIANT.engine;

/** Wall Race (docs/games/wall-race.md): Walls' rules on a 9×11 board, both pawns racing up. */
export const WALL_RACE_VARIANT = wallsVariant('wall-race', WALL_RACE_BOARD);
export const wallRace = WALL_RACE_VARIANT.engine;
