// What a chess position is worth to the bot, shared by its levels (docs/games/chess.md#bot).
import type { Color, PieceType } from './engine';

/** In hundredths of a pawn. */
export const VALUES: Record<PieceType, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
/** An endgame: this much or less on the board, without pawns. Kings come out and pawns run. */
export const ENDGAME = 2600;

/** How near the centre: 3 on the four middle squares, 0 on the edge. */
const centrality = (file: number, row: number) =>
  3.5 - Math.max(Math.abs(file - 3.5), Math.abs(row - 3.5));

export interface Placed {
  type: PieceType;
  white: boolean;
  file: number;
  /** From the top: 0 is the eighth rank. */
  row: number;
}

function placed(fen: string): Placed[] {
  const pieces: Placed[] = [];
  let file = 0;
  let row = 0;
  for (const char of fen) {
    if (char === ' ') break;
    if (char === '/') {
      row++;
      file = 0;
    } else if (char >= '1' && char <= '8') {
      file += Number(char);
    } else {
      const type = char.toLowerCase() as PieceType;
      pieces.push({ type, white: char !== type, file: file++, row });
    }
  }
  return pieces;
}

/** What a piece is worth where it stands. */
export function worth({ type, white, file, row }: Placed, endgame: boolean): number {
  const home = white ? 7 : 0;
  const centre = centrality(file, row);
  switch (type) {
    case 'p': {
      const steps = white ? 6 - row : row - 1;
      const middle = file === 3 || file === 4;
      return VALUES.p + steps * ((endgame ? 12 : 4) + (middle ? 4 : 0));
    }
    case 'n':
    case 'b':
      return VALUES[type] + centre * 10 - (row === home ? 10 : 0);
    case 'q':
      return VALUES.q + centre * 2;
    case 'k': {
      if (endgame) return centre * 8;
      const sheltered = row === home && (file === 1 || file === 2 || file === 6);
      return centre * -12 + (sheltered ? 25 : 0);
    }
    case 'r':
      return VALUES.r;
  }
}

type Place = Pick<Placed, 'file' | 'row'>;

/** How close a lone king is to being mated: near the edge, with the other king beside it. */
export function cornered(strong: Place, lone: Place): number {
  const apart = Math.abs(strong.file - lone.file) + Math.abs(strong.row - lone.row);
  return (3 - centrality(lone.file, lone.row)) * 20 - apart * 8;
}

/** The position as `color` sees it, in hundredths of a pawn. It doesn't see how the game ended. */
export function evaluate(fen: string, color: Color): number {
  const pieces = placed(fen);
  const force = (white: boolean) =>
    pieces.reduce((sum, p) => sum + (p.white === white && p.type !== 'p' ? VALUES[p.type] : 0), 0);
  const [white, black] = [force(true), force(false)];
  const endgame = white + black <= ENDGAME;
  let score = pieces.reduce((sum, p) => sum + (p.white ? 1 : -1) * worth(p, endgame), 0);
  // Enough to mate a king without pieces: push it to the edge and bring the other king near.
  const kings = pieces.filter((p) => p.type === 'k');
  const strong = kings.find((k) => (k.white ? white : black) >= VALUES.r);
  const lone = kings.find((k) => (k.white ? white : black) === 0);
  if (strong && lone) {
    score += (strong.white ? 1 : -1) * cornered(strong, lone);
  }
  return color === 'w' ? score : -score;
}
