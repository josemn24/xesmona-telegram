// Walls notation, as seen by seat 0: columns a–i from the left, rows 1–9 from the bottom (1–11
// on Wall Race's board). Only for display (move list, chat texts); nothing parses it.

import type { Move } from './engine';
import { WALLS_BOARD, type Board } from './paths';

export interface Notation {
  /** `e1` for Walls' seat 0 start square (76), `e9` for seat 1's (4). */
  squareName(sq: number): string;
  /** A pawn move is its target square; a wall is `h` or `v` plus the square up and left of its anchor. */
  toNotation(move: Move): string;
}

export function createNotation(board: Board): Notation {
  const squareName = (sq: number) =>
    `${String.fromCharCode(97 + board.columnOf(sq))}${board.rows - board.rowOf(sq)}`;
  return {
    squareName,
    toNotation: (move) =>
      move.kind === 'pawn'
        ? squareName(move.to)
        : `${move.orientation}${squareName(board.square(board.anchorRow(move.at), board.anchorColumn(move.at)))}`,
  };
}

export const { squareName, toNotation } = createNotation(WALLS_BOARD);
