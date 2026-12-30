// What Hard sees in a position beyond where each piece stands (docs/games/chess.md#bot): pawns, open
// files, the bishop pair and the king's shelter. Together they won 63% of 189 games against the
// same search without them; no single one was clearly better on its own (2026-12-30).
import { BISHOP, PAWN, ROOK, type Board, type Side } from './board';

const BISHOP_PAIR = 30;
const OPEN_FILE = 20;
const HALF_OPEN_FILE = 10;
const DOUBLED = 12;
const ISOLATED = 12;
/** A pawn no other pawn can stop, by the rows it has left behind; half before the endgame. */
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];
/** A pawn one or two rows in front of the king, on its file or beside it. */
const SHELTER = [12, 6];

interface Army {
  side: Side;
  /** Pawns on each file, with an empty one at each edge. */
  pawns: number[];
  /** The row of each file's pawn nearest its own first row: a rival's pawn past it is free. */
  rear: number[];
  pawnSquares: number[];
  rooks: number[];
  bishops: number;
}

const armyOf = (side: Side): Army => ({
  side,
  pawns: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  // Past the board on the far side: no pawn there stops anything.
  rear: Array.from({ length: 10 }, () => (side > 0 ? -1 : 8)),
  pawnSquares: [],
  rooks: [],
  bishops: 0,
});

function worthOf(board: Board, own: Army, rival: Army, endgame: boolean): number {
  const { side, pawns } = own;
  let score = own.bishops >= 2 ? BISHOP_PAIR : 0;
  for (const rook of own.rooks) {
    const file = (rook & 7) + 1;
    if (pawns[file] === 0) score += rival.pawns[file] === 0 ? OPEN_FILE : HALF_OPEN_FILE;
  }
  for (let file = 1; file <= 8; file++) {
    const count = pawns[file]!;
    if (count > 1) score -= DOUBLED * (count - 1);
    if (count > 0 && pawns[file - 1] === 0 && pawns[file + 1] === 0) score -= ISOLATED;
  }
  for (const pawn of own.pawnSquares) {
    const file = (pawn & 7) + 1;
    const row = pawn >> 4;
    // Stopped by a rival's pawn ahead, on its file or beside it.
    const stopped = (f: number) => (row - rival.rear[f]!) * side > 0;
    if (stopped(file - 1) || stopped(file) || stopped(file + 1)) continue;
    const bonus = PASSED[side > 0 ? 7 - row : row]!;
    score += endgame ? bonus : bonus >> 1;
  }
  if (!endgame) {
    const king = side > 0 ? board.whiteKing : board.blackKing;
    for (const beside of [-1, 0, 1]) {
      for (let row = 1; row <= 2; row++) {
        const square = king - 16 * side * row + beside;
        if ((square & 0x88) !== 0 || board.squares[square] !== PAWN * side) continue;
        score += SHELTER[row - 1]!;
        break;
      }
    }
  }
  return score;
}

/** White's minus Black's, in hundredths of a pawn. */
export function structure(board: Board, endgame: boolean): number {
  const white = armyOf(1);
  const black = armyOf(-1);
  for (let square = 0; square < 120; square++) {
    if ((square & 0x88) !== 0) {
      square += 7;
      continue;
    }
    const piece = board.squares[square]!;
    if (piece === 0) continue;
    const own = piece > 0 ? white : black;
    const type = Math.abs(piece);
    if (type === BISHOP) own.bishops++;
    else if (type === ROOK) own.rooks.push(square);
    else if (type === PAWN) {
      const file = (square & 7) + 1;
      own.pawnSquares.push(square);
      own.pawns[file]!++;
      own.rear[file] =
        piece > 0 ? Math.max(own.rear[file]!, square >> 4) : Math.min(own.rear[file]!, square >> 4);
    }
  }
  return worthOf(board, white, black, endgame) - worthOf(board, black, white, endgame);
}
