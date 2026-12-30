// Positions to try the chess board in the Lab, before the engine exists (docs/plans/chess.md). The
// moves were listed with chess.js 1.4.0: they are every legal move of White in each position.
import {
  fileOf,
  piecesOf,
  rankOf,
  slidesOf,
  type Color,
  type Move,
  type Piece,
  type PromotionType,
  type Square,
  type Step,
} from './squares';

export interface Sample {
  name: string;
  hint: string;
  pieces: Piece[];
  moves: Move[];
  last: Step | null;
  check: Square | null;
  player: Color;
}

/** 'e2e4', or 'e7e8q' for a promotion. */
const moveOf = (text: string): Move => ({
  from: text.slice(0, 2),
  to: text.slice(2, 4),
  ...(text.length > 4 && { promotion: text.charAt(4) as PromotionType }),
});

const sample = (
  name: string,
  hint: string,
  placement: string,
  moves: string,
  last: string | null,
  check: Square | null = null,
): Sample => ({
  name,
  hint,
  pieces: piecesOf(placement),
  moves: moves.split(' ').filter(Boolean).map(moveOf),
  last: last === null ? null : moveOf(last),
  check,
  player: 'w',
});

export const SAMPLES: readonly Sample[] = [
  sample(
    'Start',
    'Any first move',
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
    'a2a3 a2a4 b2b3 b2b4 c2c3 c2c4 d2d3 d2d4 e2e3 e2e4 f2f3 f2f4 g2g3 g2g4 h2h3 h2h4 b1a3 b1c3 g1f3 g1h3',
    null,
  ),
  sample(
    'Capture',
    'Take the pawn in the centre, with a pawn or the knight',
    'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R',
    'd4d5 d4e5 f3e5 f3g5 f3h4 f3g1 f3d2 a2a3 a2a4 b2b3 b2b4 c2c3 c2c4 g2g3 g2g4 h2h3 h2h4 b1a3 b1c3 b1d2 c1d2 c1e3 c1f4 c1g5 c1h6 d1d2 d1d3 d1e2 e1d2 e1e2 f1e2 f1d3 f1c4 f1b5 f1a6 h1g1',
    'b8c6',
  ),
  sample(
    'Castling',
    'Move the king two squares, to either side',
    'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R',
    'c4b5 c4a6 c4d5 c4e6 c4b3 c3a4 c3b5 c3d5 c3e2 c3d1 c3b1 d3d4 e3d4 e3c5 e3f4 e3g5 e3h6 f3d4 f3e5 f3g5 f3h4 f3g1 a2a3 a2a4 b2b3 b2b4 d2e2 d2d1 d2c1 g2g3 g2g4 h2h3 h2h4 a1b1 a1c1 a1d1 e1e2 e1f1 e1d1 h1g1 h1f1 e1g1 e1c1',
    'd8d7',
  ),
  sample(
    'En passant',
    'The pawn in the centre can take the one beside it that just moved',
    'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR',
    'e5e6 e5f6 a2a3 a2a4 b2b3 b2b4 c2c3 c2c4 d2d3 d2d4 f2f3 f2f4 g2g3 g2g4 h2h3 h2h4 b1a3 b1c3 d1e2 d1f3 d1g4 d1h5 e1e2 f1e2 f1d3 f1c4 f1b5 f1a6 g1e2 g1f3 g1h3',
    'f7f5',
  ),
  sample(
    'Promotion',
    'Take the pawn to the last row, forward or capturing',
    '3r3k/4P1pp/8/8/8/8/5PPP/6K1',
    'e7e8q e7e8r e7e8b e7e8n e7d8q e7d8r e7d8b e7d8n f2f3 f2f4 g2g3 g2g4 h2h3 h2h4 g1h1 g1f1',
    'd2d8',
  ),
  sample(
    'Check',
    'Only two moves save the king',
    'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5P2/PPPP2PP/RNBQKBNR',
    'g2g3 e1e2',
    'd8h4',
    'e1',
  ),
  sample(
    'Mate',
    'No piece can move',
    'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR',
    '',
    'd8h4',
    'e1',
  ),
];

const flip = (square: Square): Square => `${square.charAt(0)}${9 - rankOf(square)}`;
const flipStep = <T extends Step>(step: T): T => ({
  ...step,
  from: flip(step.from),
  to: flip(step.to),
});

/** The same position with the colours swapped, to play it as Black. */
export const mirrored = (s: Sample): Sample => ({
  ...s,
  pieces: s.pieces.map((piece) => ({
    ...piece,
    square: flip(piece.square),
    color: piece.color === 'w' ? 'b' : 'w',
  })),
  moves: s.moves.map(flipStep),
  last: s.last && flipStep(s.last),
  check: s.check && flip(s.check),
  player: s.player === 'w' ? 'b' : 'w',
});

/** The pieces after one of a sample's moves. Only for the Lab: the engine replaces it. */
export function play(pieces: readonly Piece[], move: Move): Piece[] {
  const moving = pieces.find((piece) => piece.square === move.from);
  if (!moving) throw new Error(`Nothing on ${move.from}`);
  const taken = pieces.some((piece) => piece.square === move.to);
  // En passant: the pawn taken is beside the start, not on the target.
  const passed =
    moving.type === 'p' && !taken && fileOf(move.from) !== fileOf(move.to)
      ? `${move.to.charAt(0)}${rankOf(move.from)}`
      : null;
  const next = pieces
    .filter((piece) => piece.square !== move.to && piece.square !== passed)
    .map((piece) =>
      piece === moving ? { ...piece, square: move.to, type: move.promotion ?? piece.type } : piece,
    );
  const [, rook] = slidesOf(move, next);
  return rook
    ? next.map((piece) => (piece.square === rook.from ? { ...piece, square: rook.to } : piece))
    : next;
}
