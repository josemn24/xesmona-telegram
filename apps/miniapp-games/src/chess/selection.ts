// What a tap on the chess board does: select a piece, change it, move, ask what a pawn becomes, or
// clear. Pure, tested without a DOM. The moves come from outside: this knows no rules.
import {
  fileOf,
  type Color,
  type Move,
  type Piece,
  type PromotionType,
  type Square,
  type Step,
} from './squares';

export type Selection =
  | { kind: 'none' }
  | { kind: 'piece'; square: Square }
  /** The pawn waits for the player to choose what it becomes. */
  | ({ kind: 'promotion' } & Step);

export const NONE: Selection = { kind: 'none' };

/** What the player can do now. */
export interface Options {
  pieces: readonly Piece[];
  /** Every legal move. */
  moves: readonly Move[];
  /** The colour the player can move, or null when they can't. */
  player: Color | null;
}

const movesBetween = (moves: readonly Move[], { from, to }: Step) =>
  moves.filter((move) => move.from === from && move.to === to);

const isOwn = ({ pieces, player }: Options, square: Square) =>
  player !== null && pieces.some((p) => p.square === square && p.color === player);

export function tapSquare(
  selection: Selection,
  square: Square,
  options: Options,
): { selection: Selection; move?: Move } {
  if (options.player === null || selection.kind === 'promotion') return { selection: NONE };
  if (selection.kind === 'piece') {
    if (selection.square === square) return { selection: NONE };
    const step = { from: selection.square, to: square };
    const [move] = movesBetween(options.moves, step);
    if (move?.promotion) return { selection: { kind: 'promotion', ...step } };
    if (move) return { selection: NONE, move };
  }
  return { selection: isOwn(options, square) ? { kind: 'piece', square } : NONE };
}

/** The move once the player has chosen a piece; undefined if nothing was waiting for it. */
export function promote(
  selection: Selection,
  promotion: PromotionType,
  { moves }: Options,
): Move | undefined {
  if (selection.kind !== 'promotion') return undefined;
  return movesBetween(moves, selection).find((move) => move.promotion === promotion);
}

/** The selection, or none when the board changed under it (the piece or the move is gone). */
export function current(selection: Selection, options: Options): Selection {
  if (selection.kind === 'none') return selection;
  const from = selection.kind === 'piece' ? selection.square : selection.from;
  if (!isOwn(options, from)) return NONE;
  if (selection.kind === 'promotion' && movesBetween(options.moves, selection).length === 0) {
    return NONE;
  }
  return selection;
}

export interface Target {
  square: Square;
  capture: boolean;
}

/** Where the piece on `from` can go, each square once. */
export function targetsOf(from: Square, { pieces, moves }: Options): Target[] {
  const pawn = pieces.some((p) => p.square === from && p.type === 'p');
  const squares = new Set(moves.filter((move) => move.from === from).map((move) => move.to));
  return [...squares].map((square) => ({
    square,
    // A pawn that changes file captures, also en passant, when the square is empty.
    capture: pieces.some((p) => p.square === square) || (pawn && fileOf(square) !== fileOf(from)),
  }));
}
