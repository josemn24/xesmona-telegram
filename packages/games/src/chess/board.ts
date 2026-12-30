// A fast chess board for the Hard bot's search (ADR 0026): it makes and takes back millions of moves
// a second, which chess.js can't. It never decides a rule of the game: the engine checks the move
// the search picks with chess.js, and board.test.ts checks that both agree.
import type { BoardMove, PieceType, PromotionType, Square } from './engine';
import { VALUES, worth } from './evaluation';

/** A piece on a square: its type below, positive for White and negative for Black; 0 is empty. */
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;
const TYPES: readonly PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/** 1 for White, -1 for Black. */
export type Side = 1 | -1;

/**
 * Squares are `row * 16 + file`, with a8 at 0 and h1 at 119. A step off the board always sets a bit
 * of 0x88, so one test finds the edge.
 */
const off = (square: number) => (square & 0x88) !== 0;
const UP = -16;
const STRAIGHT = [-16, -1, 1, 16];
const DIAGONAL = [-17, -15, 15, 17];
const AROUND = [...STRAIGHT, ...DIAGONAL];
const JUMPS = [-33, -31, -18, -14, 14, 18, 31, 33];
const STEPS: readonly (readonly number[])[] = [[], [], JUMPS, DIAGONAL, STRAIGHT, AROUND, AROUND];

/** Castling rights, one bit each: White's king and queen side, then Black's. */
const RIGHTS = 'KQkq';
/** The rights left after a move from or to a square: all but on the kings' and rooks' squares. */
const KEEPS = new Uint8Array(128).fill(15);
KEEPS[119] = 15 & ~1;
KEEPS[112] = 15 & ~2;
KEEPS[116] = 15 & ~3;
KEEPS[7] = 15 & ~4;
KEEPS[0] = 15 & ~8;
KEEPS[4] = 15 & ~12;

/** A move in one number: from, to and what a pawn becomes (0 for none). */
export const fromOf = (move: number) => move & 127;
export const toOf = (move: number) => (move >> 7) & 127;
export const promotionOf = (move: number) => move >> 14;
const pack = (from: number, to: number, promotion = 0) => from | (to << 7) | (promotion << 14);

const nameOf = (square: number): Square => `${'abcdefgh'.charAt(square & 7)}${8 - (square >> 4)}`;

export function toBoardMove(move: number): BoardMove {
  const promotion = promotionOf(move);
  return {
    from: nameOf(fromOf(move)),
    to: nameOf(toOf(move)),
    ...(promotion > 0 && { promotion: TYPES[promotion - 1] as PromotionType }),
  };
}

// --- Tables ------------------------------------------------------------------------------

/** Where a piece on a square is in the tables. */
const at = (piece: number, square: number) => ((piece + KING) << 7) | square;
const TABLE = 13 << 7;

/** What each piece is worth on each square, in the middle game and in the endgame; White's plus. */
const MIDDLE = new Int32Array(TABLE);
const END = new Int32Array(TABLE);
/** What a position is told apart by: random numbers, the same in every process (Zobrist's keys). */
const LOW = new Int32Array(TABLE);
const HIGH = new Int32Array(TABLE);

let seed = 20261230;
/** 32 random bits (mulberry32). */
function bits(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return t ^ (t >>> 14);
}
for (let square = 0; square < 128; square++) {
  if (off(square)) continue;
  for (let piece = -KING; piece <= KING; piece++) {
    if (piece === 0) continue;
    const i = at(piece, square);
    const type = TYPES[Math.abs(piece) - 1]!;
    const placed = { type, white: piece > 0, file: square & 7, row: square >> 4 };
    MIDDLE[i] = Math.sign(piece) * worth(placed, false);
    END[i] = Math.sign(piece) * worth(placed, true);
    LOW[i] = bits();
    HIGH[i] = bits();
  }
}
const CASTLING_KEYS = Array.from({ length: 16 }, () => [bits(), bits()] as const);
const FILE_KEYS = Array.from({ length: 8 }, () => [bits(), bits()] as const);
const TURN_KEY = [bits(), bits()] as const;
/** What each type adds to its side's `force`: pawns and kings nothing. */
const FORCE = [0, 0, VALUES.n, VALUES.b, VALUES.r, VALUES.q, 0];

// --- Board -------------------------------------------------------------------------------

/** How many numbers `make` saves to take a move back. */
const SAVED = 5;

export class Board {
  readonly squares = new Int8Array(128);
  turn: Side = 1;
  /** Moves since the last capture or pawn move, each player's counted. */
  quiet = 0;
  /** Where each king is. */
  whiteKing = 0;
  blackKing = 0;
  /** The pieces' worth where they stand, White's minus Black's. */
  middle = 0;
  end = 0;
  /** Each side's pieces, without pawns. */
  whiteForce = 0;
  blackForce = 0;

  private rights = 0;
  /** The square a pawn can take en passant on, only when that is legal; -1 for none. */
  private passant = -1;
  private low = 0;
  private high = 0;
  private readonly saved: number[] = [];

  constructor(fen: string) {
    const [placement = '', turn, rights = '-', passant = '-', quiet = '0'] = fen.split(' ');
    let square = 0;
    for (const char of placement) {
      if (char === '/') square = (square | 15) + 1;
      else if (char >= '1' && char <= '8') square += Number(char);
      else {
        const type = TYPES.indexOf(char.toLowerCase() as PieceType) + 1;
        this.put(char === char.toLowerCase() ? -type : type, square++);
      }
    }
    this.turn = turn === 'b' ? -1 : 1;
    this.quiet = Number(quiet);
    for (const char of rights) {
      const i = RIGHTS.indexOf(char);
      if (i >= 0) this.rights |= 1 << i;
    }
    if (passant !== '-') {
      const target = 'abcdefgh'.indexOf(passant.charAt(0)) + (8 - Number(passant.charAt(1))) * 16;
      this.passant = this.canTakePassant(target) ? target : -1;
    }
  }

  /** The same for two positions only if they are the same for the rules of repetition. */
  get key(): number {
    let low = this.low ^ CASTLING_KEYS[this.rights]![0];
    let high = this.high ^ CASTLING_KEYS[this.rights]![1];
    if (this.passant >= 0) {
      low ^= FILE_KEYS[this.passant & 7]![0];
      high ^= FILE_KEYS[this.passant & 7]![1];
    }
    if (this.turn < 0) {
      low ^= TURN_KEY[0];
      high ^= TURN_KEY[1];
    }
    // As many bits as a number holds exactly.
    return (high & 0x1fffff) * 0x100000000 + (low >>> 0);
  }

  private put(piece: number, square: number) {
    this.squares[square] = piece;
    this.count(piece, square, 1);
    if (piece === KING) this.whiteKing = square;
    else if (piece === -KING) this.blackKing = square;
  }

  private remove(square: number): number {
    const piece = this.squares[square]!;
    this.squares[square] = 0;
    this.count(piece, square, -1);
    return piece;
  }

  private count(piece: number, square: number, times: 1 | -1) {
    const i = at(piece, square);
    this.middle += times * MIDDLE[i]!;
    this.end += times * END[i]!;
    this.low ^= LOW[i]!;
    this.high ^= HIGH[i]!;
    if (piece > 0) this.whiteForce += times * FORCE[piece]!;
    else this.blackForce += times * FORCE[-piece]!;
  }

  /** Whether `by` attacks a square. */
  attacked(square: number, by: Side): boolean {
    const { squares } = this;
    // A pawn attacks forward, so it is looked for behind.
    const behind = square - UP * by;
    if (!off(behind - 1) && squares[behind - 1] === PAWN * by) return true;
    if (!off(behind + 1) && squares[behind + 1] === PAWN * by) return true;
    for (const step of JUMPS) {
      if (!off(square + step) && squares[square + step] === KNIGHT * by) return true;
    }
    for (let i = 0; i < 8; i++) {
      const step = AROUND[i]!;
      const slider = i < 4 ? ROOK : BISHOP;
      let to = square + step;
      if (!off(to) && squares[to] === KING * by) return true;
      while (!off(to)) {
        const piece = squares[to]! * by;
        if (piece !== 0) {
          if (piece === slider || piece === QUEEN) return true;
          break;
        }
        to += step;
      }
    }
    return false;
  }

  /** The king of `side` is attacked. */
  checked(side: Side): boolean {
    return this.attacked(side > 0 ? this.whiteKing : this.blackKing, side > 0 ? -1 : 1);
  }

  /** Whether the side to move has a legal capture en passant on `target`. */
  private canTakePassant(target: number): boolean {
    const { squares, turn } = this;
    const behind = target - UP * turn;
    for (const from of [behind - 1, behind + 1]) {
      if (off(from) || squares[from] !== PAWN * turn) continue;
      // Only the board, without the counts: it is put back at once.
      const taken = squares[behind]!;
      squares[from] = 0;
      squares[behind] = 0;
      squares[target] = PAWN * turn;
      const legal = !this.checked(turn);
      squares[from] = PAWN * turn;
      squares[behind] = taken;
      squares[target] = 0;
      if (legal) return true;
    }
    return false;
  }

  /**
   * The moves of the side to move, or only captures and promotions. Some may leave its king in
   * check: `make` tells.
   */
  moves(forcing = false): number[] {
    const { squares, turn } = this;
    const list: number[] = [];
    for (let from = 0; from < 120; from++) {
      if (off(from)) {
        from += 7;
        continue;
      }
      const type = squares[from]! * turn;
      if (type <= 0) continue;
      if (type === PAWN) {
        this.pawnMoves(from, forcing, list);
        continue;
      }
      const slides = type >= BISHOP && type <= QUEEN;
      for (const step of STEPS[type]!) {
        let to = from + step;
        while (!off(to)) {
          const there = squares[to]! * turn;
          if (there > 0) break;
          if (there < 0 || !forcing) list.push(pack(from, to));
          if (there < 0 || !slides) break;
          to += step;
        }
      }
    }
    if (!forcing) this.castlingMoves(list);
    return list;
  }

  private pawnMoves(from: number, forcing: boolean, list: number[]) {
    const { squares, turn } = this;
    const forward = UP * turn;
    const row = from >> 4;
    const promotes = row === (turn > 0 ? 1 : 6);
    const add = (to: number) => {
      if (!promotes) list.push(pack(from, to));
      else for (let type = QUEEN; type >= KNIGHT; type--) list.push(pack(from, to, type));
    };
    const ahead = from + forward;
    if (squares[ahead] === 0 && (promotes || !forcing)) {
      add(ahead);
      if (row === (turn > 0 ? 6 : 1) && squares[ahead + forward] === 0) add(ahead + forward);
    }
    for (const to of [ahead - 1, ahead + 1]) {
      if (!off(to) && (squares[to]! * turn < 0 || to === this.passant)) add(to);
    }
  }

  private castlingMoves(list: number[]) {
    const { squares, turn } = this;
    const rights = turn > 0 ? this.rights : this.rights >> 2;
    if ((rights & 3) === 0 || this.checked(turn)) return;
    const king = turn > 0 ? 116 : 4;
    const rival: Side = turn > 0 ? -1 : 1;
    const empty = (square: number) => squares[square] === 0;
    if (rights & 1 && empty(king + 1) && empty(king + 2) && !this.attacked(king + 1, rival)) {
      list.push(pack(king, king + 2));
    }
    if (
      rights & 2 &&
      empty(king - 1) &&
      empty(king - 2) &&
      empty(king - 3) &&
      !this.attacked(king - 1, rival)
    ) {
      list.push(pack(king, king - 2));
    }
  }

  /** Plays a move from `moves`. False if it leaves its own king in check: `undo` it either way. */
  make(move: number): boolean {
    const from = fromOf(move);
    const to = toOf(move);
    const promotion = promotionOf(move);
    const { turn, saved } = this;
    const taken = this.squares[to]!;
    if (taken !== 0) this.remove(to);
    const piece = this.remove(from);
    const type = piece * turn;
    this.put(promotion > 0 ? promotion * turn : piece, to);
    const passant = type === PAWN && to === this.passant;
    if (passant) this.remove(to - UP * turn);
    if (type === KING && Math.abs(to - from) === 2) {
      const [rook, landing] = to > from ? [to + 1, to - 1] : [to - 2, to + 1];
      this.put(this.remove(rook), landing);
    }

    saved.push(move, passant ? -PAWN * turn : taken, this.rights, this.passant, this.quiet);
    this.rights &= KEEPS[from]! & KEEPS[to]!;
    this.quiet = type === PAWN || taken !== 0 ? 0 : this.quiet + 1;
    this.passant = -1;
    this.turn = turn > 0 ? -1 : 1;
    if (this.checked(turn)) return false;
    if (type === PAWN && Math.abs(to - from) === 32) {
      const target = (from + to) >> 1;
      if (this.canTakePassant(target)) this.passant = target;
    }
    return true;
  }

  /** Takes the last move back. */
  undo() {
    const { saved } = this;
    const start = saved.length - SAVED;
    const move = saved[start]!;
    const taken = saved[start + 1]!;
    this.rights = saved[start + 2]!;
    this.passant = saved[start + 3]!;
    this.quiet = saved[start + 4]!;
    saved.length = start;
    this.turn = this.turn > 0 ? -1 : 1;

    const from = fromOf(move);
    const to = toOf(move);
    const { turn } = this;
    const moved = this.remove(to);
    const piece = promotionOf(move) > 0 ? PAWN * turn : moved;
    this.put(piece, from);
    if (piece === PAWN * turn && to === this.passant) this.put(taken, to - UP * turn);
    else if (taken !== 0) this.put(taken, to);
    if (piece === KING * turn && Math.abs(to - from) === 2) {
      const [rook, landing] = to > from ? [to + 1, to - 1] : [to - 2, to + 1];
      this.put(this.remove(landing), rook);
    }
  }

  /** Neither side can give mate: bare kings, one minor piece, or bishops all on one colour. */
  tooFewPieces(): boolean {
    // More than two minor pieces are never looked at: it only makes this slower.
    if (this.whiteForce + this.blackForce > 2 * VALUES.b) return false;
    let minors = 0;
    let knights = 0;
    const colours = new Set<number>();
    for (let square = 0; square < 120; square++) {
      if (off(square)) continue;
      const type = Math.abs(this.squares[square]!);
      if (type === 0 || type === KING) continue;
      if (type !== KNIGHT && type !== BISHOP) return false;
      minors++;
      if (type === KNIGHT) knights++;
      else colours.add(((square >> 4) + square) & 1);
    }
    return minors <= 1 || (knights === 0 && colours.size === 1);
  }
}
