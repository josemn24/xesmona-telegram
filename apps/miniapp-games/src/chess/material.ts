// The pieces each side has lost and the difference in material, from the position alone. Pure,
// tested without a DOM.
import type { Color, Piece, PieceType } from './squares';

/** What a side starts with, in the order they are shown, and what each is worth. */
const SET = [
  ['q', 1, 9],
  ['r', 2, 5],
  ['b', 2, 3],
  ['n', 2, 3],
  ['p', 8, 1],
] as const satisfies readonly (readonly [PieceType, number, number])[];

/**
 * The pieces `color` has lost. A piece over the starting number was a pawn, so that pawn isn't
 * lost. When the original was captured before, the position can't tell: it shows as a lost pawn.
 */
export function lostBy(color: Color, pieces: readonly Piece[]): PieceType[] {
  const own = pieces.filter((piece) => piece.color === color);
  const count = (type: PieceType) => own.filter((piece) => piece.type === type).length;
  const promoted = SET.reduce(
    (sum, [type, start]) => sum + (type === 'p' ? 0 : Math.max(0, count(type) - start)),
    0,
  );
  return SET.flatMap(([type, start]) => {
    const lost = start - count(type) - (type === 'p' ? promoted : 0);
    return Array.from({ length: Math.max(0, lost) }, () => type);
  });
}

/** How much more material `color` has on the board; negative when it has less. */
export const leadOf = (color: Color, pieces: readonly Piece[]): number =>
  pieces.reduce((sum, piece) => {
    const value = SET.find(([type]) => type === piece.type)?.[2] ?? 0;
    return sum + (piece.color === color ? value : -value);
  }, 0);
