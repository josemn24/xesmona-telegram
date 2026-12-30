import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { pick } from '../engine';
import { Board, toBoardMove } from './board';
import { START } from './engine';

/** Small seeded random source (mulberry32), so every run plays the same games. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function legal(board: Board): number[] {
  return board.moves().filter((move) => {
    const ok = board.make(move);
    board.undo();
    return ok;
  });
}
const text = ({ from, to, promotion = '' }: { from: string; to: string; promotion?: string }) =>
  `${from}${to}${promotion}`;
const textOf = (move: number) => text(toBoardMove(move));
/** Everything a board holds, also its private counts. */
const contents = (board: Board) => JSON.stringify({ ...board, squares: [...board.squares] });

/** Every line of `depth` moves, counted ("perft"). */
function count(board: Board, depth: number): number {
  let lines = 0;
  for (const move of board.moves()) {
    if (board.make(move)) lines += depth === 1 ? 1 : count(board, depth - 1);
    board.undo();
  }
  return lines;
}

describe('fast chess board', () => {
  // Known positions and counts: chessprogramming.org/Perft_Results.
  it.each([
    ['the start', START, 4, 197_281],
    [
      'castling and pins',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      3,
      97_862,
    ],
    ['en passant', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674_624],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422_333],
    ['checks', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62_379],
  ])(
    'counts every line from %s',
    (_, fen, depth, lines) => {
      const board = new Board(fen);
      const before = contents(board);
      expect(count(board, depth)).toBe(lines);
      expect(contents(board)).toBe(before);
    },
    60_000,
  );

  it('agrees with chess.js in random games: moves, checks, draws and repetitions', () => {
    /** Each position's key, by its text: one for one. */
    const keys = new Map<string, number>();
    for (let game = 1; game <= 5; game++) {
      const rng = seeded(game);
      const chess = new Chess();
      const board = new Board(START);
      for (let ply = 0; ply < 250; ply++) {
        const fen = chess.fen();
        const position = fen.split(' ').slice(0, 4).join(' ');
        expect(board.key, fen).toBe(keys.get(position) ?? board.key);
        keys.set(position, board.key);
        // Move by move, it holds the same as a board that starts here.
        const fresh = new Board(fen);
        for (const field of ['key', 'middle', 'end', 'whiteForce', 'quiet'] as const) {
          expect(board[field], `${field} ${fen}`).toBe(fresh[field]);
        }
        expect(board.checked(board.turn), fen).toBe(chess.isCheck());
        expect(board.tooFewPieces(), fen).toBe(chess.isInsufficientMaterial());
        const moves = legal(board);
        const theirs = chess.moves({ verbose: true }).map((move) => text(move));
        expect(moves.map(textOf).sort(), fen).toEqual(theirs.sort());
        if (moves.length === 0) break;
        const move = pick(moves, rng);
        board.make(move);
        chess.move(toBoardMove(move));
      }
    }
    expect(new Set(keys.values()).size).toBe(keys.size);
  }, 60_000);

  it('counts en passant in a position only when it is legal', () => {
    const rest = '8/8/8/K2pP2r/8/8/8/7k w - ';
    // Taking would leave the king on a5 in check from h5: the same position with or without it.
    expect(new Board(`${rest}d6 0 1`).key).toBe(new Board(`${rest}- 0 1`).key);
    const free = rest.replace('K2pP2r', '3pP2r').replace('7k', 'K6k');
    expect(new Board(`${free}d6 0 1`).key).not.toBe(new Board(`${free}- 0 1`).key);
  });
});
