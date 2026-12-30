// Chess (docs/games/chess.md, ADR 0026). The rules come from chess.js, which only this file
// and the bot (ai.ts) use: each call builds its board from the saved position and drops it, so the
// engine is pure from outside. Here are what the position can't say (repetitions, how a game ended without
// a move) and the order in which the endings are looked at.
import { Chess, type Square as BoardSquare } from 'chess.js';
import { other, type MoveResult, type Outcome, type Seat, type TurnState } from '../engine';

export type Color = 'w' | 'b';
export type PieceType = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';
export type PromotionType = 'q' | 'r' | 'b' | 'n';
/** File and rank: 'a1' to 'h8'. */
export type Square = string;

export interface Step {
  from: Square;
  to: Square;
}
/** Castling is the king's move. `promotion` is there only when a pawn reaches the last row. */
export interface BoardMove extends Step {
  promotion?: PromotionType;
}
/** What ends a game without moving a piece (ADR 0026). */
export interface Action {
  action: 'resign' | 'acceptDraw';
}
/** A draw offer travels with a move on the board. */
export type Move = (BoardMove & { offerDraw?: true }) | Action;

/** A result the position doesn't show. */
export interface End {
  reason: 'resignation' | 'agreement' | 'timeout';
  /** Null for a draw. */
  winner: Seat | null;
}

export interface State extends TurnState {
  /** The position, with castling, en passant and the counters. */
  fen: string;
  /** The seat with White. */
  white: Seat;
  /**
   * The positions since the last capture or pawn move, the current one last, to count
   * repetitions. None from before can come back.
   */
  positions: string[];
  last: Step | null;
  /** The seat whose draw offer is open: it came with the last move, and the next one declines it. */
  offer: Seat | null;
  end: End | null;
}

export type MoveError =
  | 'finished'
  | 'not_your_turn'
  | 'illegal_move'
  /** The move is legal once it says what the pawn becomes. */
  | 'promotion_needed'
  /** There is no draw offer to accept. */
  | 'no_offer';

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const REPETITIONS = 3;
/** 50 moves by each player, counted one by one. */
const QUIET_MOVES = 100;

/**
 * What makes two positions the same: pieces, turn, castling and en passant. chess.js writes the en
 * passant square only when a pawn can really take, as the rule asks.
 */
const positionOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
/** Moves without a capture or a pawn move. */
const quietMoves = (fen: string) => Number(fen.split(' ')[4]);

/** A game that starts at a position, for tests and the Lab. */
export function stateAt(fen: string, white: Seat = 0, last: Step | null = null): State {
  const turn = fen.split(' ')[1] === 'w' ? white : other(white);
  return { fen, turn, white, positions: [positionOf(fen)], last, offer: null, end: null };
}

/** The player who starts has White. */
export const initialState = (starting: Seat): State => stateAt(START, starting);

export const colorOf = (state: State, seat: Seat): Color => (seat === state.white ? 'w' : 'b');

export interface Ending {
  reason: 'checkmate' | 'stalemate' | 'repetition' | 'fifty_moves' | 'few_pieces' | End['reason'];
  /** Null for a draw. */
  winner: Seat | null;
}

/** Why a game ended, as the chat and the Mini App say it. */
export const ENDING_NAMES: Record<Ending['reason'], string> = {
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
  repetition: 'Third repetition',
  fifty_moves: '50 moves without a capture or a pawn move',
  few_pieces: 'Too few pieces to give mate',
  resignation: 'Resignation',
  agreement: 'Draw by agreement',
  timeout: 'Out of time',
};

/** `ENDING_NAMES`, or why running out of time was only a draw. */
export const endingText = ({ reason, winner }: Ending): string =>
  reason === 'timeout' && winner === null
    ? 'Out of time, but too few pieces to give mate'
    : ENDING_NAMES[reason];

/** `ending`, with the board of `state` already built. */
export function endingOn(chess: Chess, state: State): Ending | null {
  if (state.end) return state.end;
  // Checkmate first: on the last of the 50 moves it still wins.
  if (chess.isCheckmate()) return { reason: 'checkmate', winner: other(state.turn) };
  const draw = (reason: Ending['reason']): Ending => ({ reason, winner: null });
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('few_pieces');
  const now = positionOf(state.fen);
  if (state.positions.filter((position) => position === now).length >= REPETITIONS) {
    return draw('repetition');
  }
  return quietMoves(state.fen) >= QUIET_MOVES ? draw('fifty_moves') : null;
}

/** How the game ended and why, or null while it goes on. */
export const ending = (state: State): Ending | null => endingOn(new Chess(state.fen), state);

export function outcome(state: State): Outcome {
  const end = ending(state);
  if (!end) return null;
  return end.winner === null ? 'draw' : { winner: end.winner };
}

/** The square of the king in check, or null. */
export function checkedKing(state: State): Square | null {
  const chess = new Chess(state.fen);
  if (!chess.isCheck()) return null;
  return chess.findPiece({ type: 'k', color: chess.turn() })[0] ?? null;
}

/** Only what a move says, from any object that has it. */
export const moveOf = ({ from, to, promotion }: BoardMove): BoardMove => ({
  from,
  to,
  ...(promotion && { promotion }),
});

/** The legal moves, or only those of the piece on `from`: listing them all takes most of the time. */
const movesOn = (chess: Chess, from?: Square): BoardMove[] =>
  chess
    .moves({ verbose: true, ...(from && { square: from as BoardSquare }) })
    .map((move) => moveOf(move as BoardMove));

/** Every move on the board, never the actions: a promotion counts once per piece. */
export function legalMoves(state: State): BoardMove[] {
  const chess = new Chess(state.fen);
  return endingOn(chess, state) ? [] : movesOn(chess);
}

const ended = (state: State, end: End): MoveResult<State, MoveError> => ({
  ok: true,
  state: { ...state, offer: null, end },
});

/**
 * Whether `color` has more than a king alone or with one bishop or knight. Simpler than the
 * official rule, which asks whether any sequence of moves gives mate (docs/games/chess.md).
 */
function canMate(fen: string, color: Color): boolean {
  const pieces = (fen.split(' ')[0] ?? '').replace(color === 'w' ? /[^QRBNP]/g : /[^qrbnp]/g, '');
  return pieces.length > 1 || /[qrp]/i.test(pieces);
}

/**
 * `seat`, the seat to move, ran out of time in a competitive game (ADR 0026): it loses, or draws
 * when the other player can't give mate.
 */
export function timeout(state: State, seat: Seat): MoveResult<State, MoveError> {
  if (ending(state)) return { ok: false, reason: 'finished' };
  if (seat !== state.turn) return { ok: false, reason: 'not_your_turn' };
  const rival = other(seat);
  const winner = canMate(state.fen, colorOf(state, rival)) ? rival : null;
  return ended(state, { reason: 'timeout', winner });
}

/** The state once a move on the board has led to `fen`. */
export function advance(state: State, fen: string, { from, to }: Step): State {
  const position = positionOf(fen);
  return {
    ...state,
    fen,
    turn: other(state.turn),
    positions: quietMoves(fen) === 0 ? [position] : [...state.positions, position],
    last: { from, to },
    // Moving declines the other player's offer.
    offer: null,
  };
}

export function applyMove(state: State, seat: Seat, move: Move): MoveResult<State, MoveError> {
  const chess = new Chess(state.fen);
  if (endingOn(chess, state)) return { ok: false, reason: 'finished' };
  // Before the turn: a player may resign during the other's.
  if ('action' in move && move.action === 'resign') {
    return ended(state, { reason: 'resignation', winner: other(seat) });
  }
  if (seat !== state.turn) return { ok: false, reason: 'not_your_turn' };
  if ('action' in move) {
    if (state.offer !== other(seat)) return { ok: false, reason: 'no_offer' };
    return ended(state, { reason: 'agreement', winner: null });
  }
  // Compared here and not left to chess.js, which ignores a promotion on any other move.
  const between = movesOn(chess, move.from).filter((m) => m.to === move.to);
  if (!between.some((m) => m.promotion === move.promotion)) {
    const needed = move.promotion === undefined && between.length > 0;
    return { ok: false, reason: needed ? 'promotion_needed' : 'illegal_move' };
  }
  chess.move(moveOf(move));
  const next = advance(state, chess.fen(), move);
  return { ok: true, state: move.offerDraw ? { ...next, offer: seat } : next };
}
