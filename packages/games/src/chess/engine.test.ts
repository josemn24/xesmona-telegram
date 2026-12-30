import { describe, expect, it } from 'vitest';
import {
  START,
  applyMove,
  checkedKing,
  chess,
  colorOf,
  ending,
  endingText,
  initialState,
  legalMoves,
  outcome,
  stateAt,
  timeout,
  type Move,
  type State,
} from './index';

/** 'e2e4', or 'e7e8q' for a promotion. */
const read = (text: string): Move => {
  const move = chess.parseMove({
    from: text.slice(0, 2),
    to: text.slice(2, 4),
    ...(text.length > 4 && { promotion: text.slice(4) }),
  });
  if (!move) throw new Error(`Not a move: ${text}`);
  return move;
};
const tryMove = (state: State, text: string) => applyMove(state, state.turn, read(text));
/** Plays the moves, saving and reading the state as JSON after each, as the server does. */
function play(state: State, moves: string): State {
  return moves.split(' ').reduce((from, text) => {
    const result = tryMove(from, text);
    if (!result.ok) throw new Error(`${text}: ${result.reason}`);
    return JSON.parse(JSON.stringify(result.state)) as State;
  }, state);
}
const refusal = (state: State, text: string) => {
  const result = tryMove(state, text);
  return result.ok ? null : result.reason;
};

/** Every line of `depth` moves, counted: the usual check of a chess engine ("perft"). */
function count(state: State, depth: number): number {
  const moves = legalMoves(state);
  if (depth === 1) return moves.length;
  return moves.reduce((sum, move) => {
    const next = applyMove(state, state.turn, move);
    return sum + (next.ok ? count(next.state, depth - 1) : NaN);
  }, 0);
}

describe('chess moves', () => {
  // Known positions and counts: chessprogramming.org/Perft_Results.
  it.each([
    ['the start', START, [20, 400, 8902]],
    [
      'castling and pins',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      [48, 2039],
    ],
    ['en passant', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264]],
    ['checks', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486]],
  ])('counts every line from %s', (_, fen, counts) => {
    counts.forEach((expected, i) => expect(count(stateAt(fen), i + 1)).toBe(expected));
  });

  it('gives White to the player who starts, and takes turns', () => {
    const state = initialState(1);
    expect([colorOf(state, 1), colorOf(state, 0)]).toEqual(['w', 'b']);
    expect(applyMove(state, 0, read('e2e4'))).toEqual({ ok: false, reason: 'not_your_turn' });
    const next = play(state, 'e2e4');
    expect(next).toMatchObject({ turn: 0, white: 1, last: { from: 'e2', to: 'e4' } });
    expect(refusal(next, 'd2d4')).toBe('illegal_move');
  });

  it('castles moving the rook, but not out of, through or into check', () => {
    const open = (extra: string) => stateAt(`4k3/8/8/8/8/${extra}/8/R3K2R w KQ - 0 1`);
    expect(play(open('8'), 'e1g1').fen).toContain('R4RK1');
    expect(play(open('8'), 'e1c1').fen).toContain('2KR3R');
    // Rooks on e3, f3 and g3 attack the king, the square it crosses and the one it reaches.
    for (const rook of ['4r3', '5r2', '6r1'])
      expect(refusal(open(rook), 'e1g1')).toBe('illegal_move');
    // Only the rook crosses b1.
    expect(refusal(open('1r6'), 'e1c1')).toBeNull();
    const moved = play(open('8'), 'e1e2 e8e7 e2e1 e7e8');
    expect(refusal(moved, 'e1g1')).toBe('illegal_move');
  });

  it('takes en passant only at once', () => {
    const state = play(initialState(0), 'e2e4 a7a6 e4e5 d7d5');
    expect(play(state, 'e5d6').fen).toContain('rnbqkbnr/1pp1pppp/p2P4/8');
    expect(refusal(play(state, 'h2h3 h7h6'), 'e5d6')).toBe('illegal_move');
  });

  it('keeps a pinned piece in its place', () => {
    const state = stateAt('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1');
    expect(refusal(state, 'e2c3')).toBe('illegal_move');
  });

  it.each(['q', 'r', 'b', 'n'])('promotes to %s', (piece) => {
    const state = stateAt('7k/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(play(state, `a7a8${piece}`).fen).toMatch(new RegExp(`^${piece.toUpperCase()}6k/`));
  });

  it('asks for the piece of a promotion, and refuses one on any other move', () => {
    const state = stateAt('7k/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(refusal(state, 'a7a8')).toBe('promotion_needed');
    expect(refusal(state, 'a1b1q')).toBe('illegal_move');
  });

  it('knows which king is in check', () => {
    expect(checkedKing(initialState(0))).toBeNull();
    expect(checkedKing(play(initialState(0), 'e2e4 f7f6 d1h5'))).toBe('e8');
  });

  it('reads moves from untrusted JSON, and nothing else', () => {
    expect(chess.parseMove({ from: 'e2', to: 'e4' })).toEqual({ from: 'e2', to: 'e4' });
    const promotion = { from: 'a7', to: 'a8', promotion: 'n' } as const;
    expect(chess.parseMove(chess.encodeMove(promotion))).toEqual(promotion);
    for (const move of [
      { from: 'e2', to: 'e4', offerDraw: true },
      { action: 'resign' },
      { action: 'acceptDraw' },
    ] as const) {
      expect(chess.parseMove(chess.encodeMove(move))).toEqual(move);
    }
    for (const input of [
      null,
      'e2e4',
      {},
      { from: 'e2' },
      { from: 'e2', to: 'e9' },
      { from: 'i2', to: 'e4' },
      { from: 'a7', to: 'a8', promotion: 'k' },
      { from: 'e2', to: 'e4', offerDraw: false },
      { from: 'e2', to: 'e4', action: 'resign' },
      { action: 'offerDraw' },
    ]) {
      expect(chess.parseMove(input)).toBeUndefined();
    }
  });
});

describe('chess endings', () => {
  const BACK_AND_FORTH = 'g1f3 g8f6 f3g1 f6g8';

  it('wins by checkmate, and then nobody moves', () => {
    const state = play(initialState(1), 'f2f3 e7e5 g2g4 d8h4');
    // Seat 1 has White.
    expect(ending(state)).toEqual({ reason: 'checkmate', winner: 0 });
    expect(outcome(state)).toEqual({ winner: 0 });
    expect(legalMoves(state)).toEqual([]);
    expect(refusal(state, 'a2a3')).toBe('finished');
  });

  it('draws by stalemate', () => {
    const state = play(stateAt('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), 'f1f7');
    expect(ending(state)).toEqual({ reason: 'stalemate', winner: null });
    expect(outcome(state)).toBe('draw');
  });

  it('draws when a position comes for the third time', () => {
    const twice = play(initialState(0), BACK_AND_FORTH);
    expect(outcome(twice)).toBeNull();
    const before = play(twice, 'g1f3 g8f6 f3g1');
    expect(outcome(before)).toBeNull();
    expect(ending(play(before, 'f6g8'))).toEqual({ reason: 'repetition', winner: null });
  });

  it('counts again after a pawn move or a capture', () => {
    const state = play(initialState(0), `${BACK_AND_FORTH} e2e4 e7e5`);
    expect(state.positions).toHaveLength(1);
    expect(outcome(play(state, BACK_AND_FORTH))).toBeNull();
    expect(ending(play(state, `${BACK_AND_FORTH} ${BACK_AND_FORTH}`))?.reason).toBe('repetition');
    expect(play(state, 'g1f3 g8f6 f3e5').positions).toHaveLength(1);
  });

  it('does not count positions with other castling rights as the same', () => {
    const start = stateAt('4k3/8/8/8/8/8/P7/R3K2R w KQ - 0 1');
    const around = 'e1e2 e8e7 e2e1 e7e8';
    // The board of the start is there for the third time, but at first White could castle.
    const twice = play(start, `${around} ${around}`);
    expect(outcome(twice)).toBeNull();
    // The one after the king's step has never had castling.
    expect(ending(play(twice, 'e1e2'))?.reason).toBe('repetition');
  });

  it('draws after 50 quiet moves each, unless the last one mates', () => {
    const state = stateAt('7k/8/6K1/8/8/8/8/R7 w - - 99 80');
    expect(ending(play(state, 'a1a2'))).toEqual({ reason: 'fifty_moves', winner: null });
    expect(ending(play(state, 'a1a8'))).toEqual({ reason: 'checkmate', winner: 0 });
    expect(outcome(play(stateAt(state.fen.replace('99', '98')), 'a1a2'))).toBeNull();
  });

  it.each([
    ['two kings', '4k3/8/8/8/8/8/8/4K3', true],
    ['a bishop', '4k3/8/8/8/8/8/8/4KB2', true],
    ['a knight', '4k3/8/8/8/8/8/8/4KN2', true],
    ['bishops on the same colour', '4kb2/8/8/8/8/8/8/2B1K3', true],
    ['bishops on both colours', '2b1k3/8/8/8/8/8/8/2B1K3', false],
    ['two knights', '4k3/8/8/8/8/8/8/3NKN2', false],
    ['a pawn', '4k3/8/8/8/8/8/P7/4K3', false],
  ])('%s: too few pieces is %s', (_, placement, draw) => {
    const end = ending(stateAt(`${placement} w - - 0 1`));
    expect(end).toEqual(draw ? { reason: 'few_pieces', winner: null } : null);
  });

  it('ends when either player resigns, on any turn', () => {
    const state = initialState(0);
    for (const seat of [0, 1] as const) {
      const result = applyMove(state, seat, { action: 'resign' });
      if (!result.ok) throw new Error(result.reason);
      const winner = seat === 0 ? 1 : 0;
      expect(ending(result.state)).toEqual({ reason: 'resignation', winner });
      expect(applyMove(result.state, winner, { action: 'resign' })).toEqual({
        ok: false,
        reason: 'finished',
      });
    }
    expect(chess.simultaneous({ action: 'resign' })).toBe(true);
    expect(chess.simultaneous({ action: 'acceptDraw' })).toBe(false);
    expect(chess.simultaneous({ from: 'e2', to: 'e4', offerDraw: true })).toBe(false);
  });

  it('agrees a draw only on an open offer of the other player, on your turn', () => {
    const accept = { action: 'acceptDraw' } as const;
    const start = initialState(0);
    expect(applyMove(start, 0, accept)).toEqual({ ok: false, reason: 'no_offer' });
    const offered = applyMove(start, 0, { from: 'e2', to: 'e4', offerDraw: true });
    if (!offered.ok) throw new Error(offered.reason);
    expect(offered.state.offer).toBe(0);
    expect(outcome(offered.state)).toBeNull();
    expect(applyMove(offered.state, 0, accept)).toEqual({ ok: false, reason: 'not_your_turn' });
    const agreed = applyMove(offered.state, 1, accept);
    if (!agreed.ok) throw new Error(agreed.reason);
    expect(ending(agreed.state)).toEqual({ reason: 'agreement', winner: null });
    // Moving declines it, and may offer another.
    const declined = play(offered.state, 'e7e5');
    expect(declined.offer).toBeNull();
    expect(applyMove(declined, 0, accept)).toEqual({ ok: false, reason: 'no_offer' });
    const back = applyMove(offered.state, 1, { from: 'e7', to: 'e5', offerDraw: true });
    expect(back).toMatchObject({ ok: true, state: { offer: 1, turn: 0 } });
  });

  it('reads a result the position does not show', () => {
    const resigned = { ...initialState(0), end: { reason: 'resignation', winner: 1 } as const };
    expect(outcome(resigned)).toEqual({ winner: 1 });
    expect(refusal(resigned, 'e2e4')).toBe('finished');
    const agreed = { ...initialState(0), end: { reason: 'agreement', winner: null } as const };
    expect(outcome(agreed)).toBe('draw');
  });
});

describe('running out of time', () => {
  /** White to move and out of time, against a king and `pieces` on Black's first row. */
  const against = (pieces: string) => stateAt(`${pieces} w - - 0 40`);
  const ended = (state: State) => {
    const result = timeout(state, state.turn);
    if (!result.ok) throw new Error(result.reason);
    return ending(result.state);
  };

  it('loses, with either colour, and closes an open offer', () => {
    const start = initialState(0);
    expect(ended(start)).toEqual({ reason: 'timeout', winner: 1 });
    const offered = applyMove(start, 0, { from: 'e2', to: 'e4', offerDraw: true });
    if (!offered.ok) throw new Error(offered.reason);
    const result = timeout(offered.state, 1);
    expect(result).toMatchObject({ ok: true, state: { offer: null } });
    if (!result.ok) throw new Error(result.reason);
    expect(outcome(result.state)).toEqual({ winner: 0 });
    expect(legalMoves(result.state)).toEqual([]);
    expect(endingText(ending(result.state)!)).toBe('Out of time');
    // The input isn't changed.
    expect(start.end).toBeNull();
  });

  it.each([
    ['a king', '4k3/8/8/8/8/8/8/Q3K3'],
    ['a king and a bishop', '2b1k3/8/8/8/8/8/8/Q3K3'],
    ['a king and a knight', '1n2k3/8/8/8/8/8/8/Q3K3'],
  ])('draws against %s', (_, pieces) => {
    const end = ended(against(pieces));
    expect(end).toEqual({ reason: 'timeout', winner: null });
    expect(endingText(end!)).toBe('Out of time, but too few pieces to give mate');
  });

  it.each([
    ['a pawn', '4k3/p7/8/8/8/8/8/Q3K3'],
    ['a rook', 'r3k3/8/8/8/8/8/8/Q3K3'],
    ['a queen', '3qk3/8/8/8/8/8/8/Q3K3'],
    ['two knights', '1n2k1n1/8/8/8/8/8/8/Q3K3'],
  ])('loses against %s', (_, pieces) => {
    expect(ended(against(pieces))).toEqual({ reason: 'timeout', winner: 1 });
  });

  it("looks at the other player's pieces with either colour", () => {
    // Black runs out of time: White has only its king, whatever Black has.
    expect(ended(stateAt('q3k3/8/8/8/8/8/8/4K3 b - - 0 40'))?.winner).toBeNull();
    expect(ended(stateAt('4k3/8/8/8/8/8/8/R3K3 b - - 0 40'))?.winner).toBe(0);
  });

  it("is refused out of turn and once the game is over, and isn't a move clients can send", () => {
    expect(timeout(initialState(0), 1)).toEqual({ ok: false, reason: 'not_your_turn' });
    const mate = stateAt('R6k/8/6K1/8/8/8/8/8 b - - 11 80');
    expect(timeout(mate, mate.turn)).toEqual({ ok: false, reason: 'finished' });
    expect(chess.parseMove({ timeout: true })).toBeUndefined();
    expect(chess.parseMove({ action: 'timeout' })).toBeUndefined();
  });
});
