// Positions to try the chess board in the Lab (docs/plans/chess.md). The game goes on from each.
import { START, stateAt, type State, type Step } from '@xesmona/games/chess';

export interface Sample {
  name: string;
  hint: string;
  state: State;
}

/** `last` is the move that led to the position, as 'e2e4'. */
const sample = (name: string, hint: string, fen: string, last?: string): Sample => {
  const step: Step | null = last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null;
  return { name, hint, state: stateAt(fen, 0, step) };
};

export const SAMPLES: readonly Sample[] = [
  sample('Start', 'A whole game', START),
  sample(
    'Capture',
    'Take the pawn in the centre, with a pawn or the knight',
    'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4',
    'b8c6',
  ),
  sample(
    'Castling',
    'Move the king two squares, to either side',
    'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 4 8',
    'd8d7',
  ),
  sample(
    'En passant',
    'The pawn in the centre can take the one beside it that just moved',
    'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3',
    'f7f5',
  ),
  sample(
    'Promotion',
    'Take the pawn to the last row, forward or capturing. Black has one too',
    '3r3k/4P1pp/8/8/8/8/1p3PPP/6K1 w - - 0 1',
    'd2d8',
  ),
  sample(
    'Check',
    'Only two moves save the king',
    'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5P2/PPPP2PP/RNBQKBNR w KQkq - 1 3',
    'd8h4',
  ),
  sample(
    'Last move',
    'The queen gives mate on f8 and stalemate on f7',
    '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1',
  ),
  sample(
    '50 moves',
    'The next move is the last of the 50: mate on a8, or a draw',
    '7k/8/6K1/8/8/8/8/R7 w - - 99 80',
  ),
  sample('Two kings', 'Take the pawn, and nobody can win', '8/8/8/3k4/3P4/8/8/4K3 b - - 0 1'),
];
