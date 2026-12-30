// Chess squares by name ('e4') and their places on the board on screen, which Black sees turned.
// Also the pieces of a FEN placement and what slides after a move. Pure, tested without a DOM.
// It knows how the board looks, not the rules: those are the engine's (ADR 0026).

import type { Color, PieceType, Square, Step } from '@xesmona/games/chess';

export type {
  BoardMove as Move,
  Color,
  PieceType,
  PromotionType,
  Square,
  Step,
} from '@xesmona/games/chess';

export interface Piece {
  square: Square;
  color: Color;
  type: PieceType;
}

export const SIZE = 8;
/** The side of a square, in the board's own units. */
export const CELL = 100;
export const BOARD = SIZE * CELL;

const FILES = 'abcdefgh';

export interface Place {
  /** From the left and from the top of the screen, 0 to 7. */
  column: number;
  row: number;
}

export const fileOf = (square: Square): number => FILES.indexOf(square.charAt(0));
export const rankOf = (square: Square): number => Number(square.charAt(1));

/** The square at a place on the screen. `turned` puts Black at the bottom. */
export function squareAt({ column, row }: Place, turned: boolean): Square {
  const file = turned ? SIZE - 1 - column : column;
  const rank = turned ? row + 1 : SIZE - row;
  return `${FILES.charAt(file)}${rank}`;
}

export function placeOf(square: Square, turned: boolean): Place {
  const file = fileOf(square);
  const rank = rankOf(square);
  return turned ? { column: SIZE - 1 - file, row: rank - 1 } : { column: file, row: SIZE - rank };
}

/** The 64 squares as they are on the screen, row by row. */
export const squaresOnScreen = (turned: boolean): Square[] =>
  Array.from({ length: SIZE * SIZE }, (_, i) =>
    squareAt({ column: i % SIZE, row: Math.floor(i / SIZE) }, turned),
  );

/** a1 is dark. */
export const isLight = (square: Square): boolean => (fileOf(square) + rankOf(square)) % 2 === 0;

/** The pieces of a FEN, from its first field. */
export function piecesOf(fen: string): Piece[] {
  const [placement = ''] = fen.split(' ');
  return placement.split('/').flatMap((rank, row) => {
    const pieces: Piece[] = [];
    let column = 0;
    for (const char of rank) {
      if (/\d/.test(char)) {
        column += Number(char);
        continue;
      }
      const type = char.toLowerCase() as PieceType;
      const color = char === type ? 'b' : 'w';
      pieces.push({ square: squareAt({ column, row }, false), color, type });
      column++;
    }
    return pieces;
  });
}

/** What moves on the screen after `last`: its piece, and in castling the rook too. */
export function slidesOf(last: Step | null, pieces: readonly Piece[]): Step[] {
  if (!last) return [];
  const moved = pieces.find((piece) => piece.square === last.to);
  const files = fileOf(last.to) - fileOf(last.from);
  if (moved?.type !== 'k' || Math.abs(files) !== 2) return [last];
  const rank = rankOf(last.to);
  const rook =
    files > 0 ? { from: `h${rank}`, to: `f${rank}` } : { from: `a${rank}`, to: `d${rank}` };
  return [last, rook];
}

/** How many moves have been played, from the FEN's move number and turn: 0 at the start. */
export function plyOf(fen: string): number {
  const [, turn, , , , number] = fen.split(' ');
  return (Number(number) - 1) * 2 + (turn === 'b' ? 1 : 0);
}
