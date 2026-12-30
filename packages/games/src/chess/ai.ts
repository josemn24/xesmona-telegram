// Bot for chess (docs/games/chess.md#bot, ADR 0005). Pure: the random source is injected so tests
// are deterministic. It searches on chess.js (ADR 0026), which is slow, so it looks two moves ahead
// at most and never plays them: each move chess.js lists already carries the position after it.
import { Chess, type Color, type Move as ListedMove } from 'chess.js';
import { pick, type BotLevel, type Seat } from '../engine';
import {
  advance,
  colorOf,
  endingOn,
  moveOf,
  type BoardMove,
  type PieceType,
  type State,
} from './engine';

/** How often Easy moves without thinking. */
export const EASY_RANDOM_CHANCE = 0.35;
/** Moves this close to the best, in hundredths of a pawn, are as good: one is picked at random. */
const EASY_MARGIN = 30;
const NORMAL_MARGIN = 10;

const MATE = 1_000_000;
const VALUES: Record<PieceType, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
/** An endgame: this much or less on the board, without pawns. Kings come out and pawns run. */
const ENDGAME = 2600;

/** How near the centre: 3 on the four middle squares, 0 on the edge. */
const centrality = (file: number, row: number) =>
  3.5 - Math.max(Math.abs(file - 3.5), Math.abs(row - 3.5));

interface Placed {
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
function worth({ type, white, file, row }: Placed, endgame: boolean): number {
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

/** The position as `color` sees it, in hundredths of a pawn. It doesn't see how the game ended. */
function evaluate(fen: string, color: Color): number {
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
    const apart = Math.abs(strong.file - lone.file) + Math.abs(strong.row - lone.row);
    const cornered = (3 - centrality(lone.file, lone.row)) * 20 - apart * 8;
    score += strong.white ? cornered : -cornered;
  }
  return color === 'w' ? score : -score;
}

/** After a reply that captures: what `color` wins back by taking on that square, if it can. */
function recapture(reply: ListedMove, color: Color): number {
  if (!reply.captured) return 0;
  const board = new Chess(reply.after);
  const attackers = board.attackers(reply.to, color);
  // The king can't take a piece that is defended.
  const able =
    attackers.length > 1 ||
    (attackers[0] !== undefined &&
      (board.get(attackers[0])?.type !== 'k' || !board.isAttacked(reply.to, reply.color)));
  return able ? VALUES[reply.promotion ?? reply.piece] : 0;
}

/** A listed move as ours. chess.js types a promotion as any piece. */
const played = (move: ListedMove): BoardMove => moveOf(move as BoardMove);

/** The seat's moves worth playing: all within `margin` of the best by `value`. */
function best(
  moves: readonly ListedMove[],
  margin: number,
  value: (move: ListedMove) => number,
): ListedMove[] {
  const scored = moves.map((move) => ({ move, score: value(move) }));
  const top = Math.max(...scored.map(({ score }) => score));
  return scored.filter(({ score }) => score >= top - margin).map(({ move }) => move);
}

export function chooseMove(
  state: State,
  seat: Seat,
  level: BotLevel,
  rng: () => number = Math.random,
): BoardMove {
  // Not offered (`botLevels` in the bot's game.ts), and never Normal under another name.
  if (level === 'hard') throw new Error('Chess has no Hard bot yet');
  const color = colorOf(state, seat);
  const moves = new Chess(state.fen).moves({ verbose: true });
  if (level === 'easy' && rng() < EASY_RANDOM_CHANCE) return played(pick(moves, rng));

  /** A result for `seat`, or null while the game goes on. */
  const result = (board: Chess, after: State): number | null => {
    const end = endingOn(board, after);
    if (!end) return null;
    if (end.winner === null) return 0;
    return end.winner === seat ? MATE : -MATE;
  };

  // Easy looks at its own move only, so it leaves pieces where they can be taken.
  const easy = (move: ListedMove) =>
    result(new Chess(move.after), advance(state, move.after, move)) ?? evaluate(move.after, color);

  // Normal takes each move for what it is worth after the other player's best reply.
  const normal = (move: ListedMove) => {
    const after = advance(state, move.after, move);
    const board = new Chess(move.after);
    const over = result(board, after);
    if (over !== null) return over;
    let worst = Infinity;
    for (const reply of board.moves({ verbose: true })) {
      // Listed as mate: '#' ends its notation.
      if (reply.san.endsWith('#')) return -MATE;
      let score = evaluate(reply.after, color);
      if (score < worst) score += recapture(reply, color);
      worst = Math.min(worst, score);
    }
    return worst;
  };

  const choices =
    level === 'easy' ? best(moves, EASY_MARGIN, easy) : best(moves, NORMAL_MARGIN, normal);
  return played(pick(choices, rng));
}
