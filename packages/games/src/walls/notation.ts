// Walls notation, as seen by seat 0: columns a–i from the left, rows 1–9 from the bottom. Only
// for display (move list, chat texts); nothing parses it.

import type { Move } from './engine';
import { SIZE, anchorColumn, anchorRow, columnOf, rowOf, square } from './paths';

/** `e1` for seat 0's start square (76), `e9` for seat 1's (4). */
export function squareName(sq: number): string {
  return `${String.fromCharCode(97 + columnOf(sq))}${SIZE - rowOf(sq)}`;
}

/** A pawn move is its target square; a wall is `h` or `v` plus the square up and left of its anchor. */
export function toNotation(move: Move): string {
  if (move.kind === 'pawn') return squareName(move.to);
  return `${move.orientation}${squareName(square(anchorRow(move.at), anchorColumn(move.at)))}`;
}
