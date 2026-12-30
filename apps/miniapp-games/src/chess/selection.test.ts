import { describe, expect, it } from 'vitest';
import { NONE, current, promote, tapSquare, targetsOf, type Options } from './selection';
import { piecesOf } from './squares';

const options: Options = {
  // White: Kg1, pawns e5 and b7. Black: Kh8, pawn d5 (just moved two squares), rook a8.
  pieces: piecesOf('r6k/1P6/8/3pP3/8/8/8/6K1'),
  moves: [
    { from: 'e5', to: 'e6' },
    { from: 'e5', to: 'd6' },
    { from: 'g1', to: 'f1' },
    ...(['q', 'r', 'b', 'n'] as const).flatMap((promotion) => [
      { from: 'b7', to: 'b8', promotion },
      { from: 'b7', to: 'a8', promotion },
    ]),
  ],
  player: 'w',
};
const pawn = { kind: 'piece', square: 'e5' } as const;
const promoting = { kind: 'promotion', from: 'b7', to: 'b8' } as const;

describe('taps on the chess board', () => {
  it('selects only your own pieces', () => {
    expect(tapSquare(NONE, 'e5', options)).toEqual({ selection: pawn });
    expect(tapSquare(NONE, 'd5', options)).toEqual({ selection: NONE });
    expect(tapSquare(NONE, 'c3', options)).toEqual({ selection: NONE });
  });

  it('moves to a square the piece can reach', () => {
    expect(tapSquare(pawn, 'e6', options)).toEqual({
      selection: NONE,
      move: { from: 'e5', to: 'e6' },
    });
  });

  it('changes to another piece, and clears on the same one or out of reach', () => {
    expect(tapSquare(pawn, 'g1', options).selection).toEqual({ kind: 'piece', square: 'g1' });
    expect(tapSquare(pawn, 'e5', options)).toEqual({ selection: NONE });
    expect(tapSquare(pawn, 'c3', options)).toEqual({ selection: NONE });
  });

  it('asks what the pawn becomes before moving', () => {
    const asked = tapSquare({ kind: 'piece', square: 'b7' }, 'b8', options);
    expect(asked).toEqual({ selection: promoting });
    expect(promote(promoting, 'n', options)).toEqual({ from: 'b7', to: 'b8', promotion: 'n' });
    expect(promote(pawn, 'q', options)).toBeUndefined();
    // Closing the picker cancels the move, even over another piece.
    expect(tapSquare(promoting, 'g1', options)).toEqual({ selection: NONE });
  });

  it('does nothing when the player cannot move', () => {
    expect(tapSquare(NONE, 'e5', { ...options, player: null })).toEqual({ selection: NONE });
  });

  it('drops a selection the board left behind', () => {
    expect(current(pawn, options)).toBe(pawn);
    expect(current(promoting, options)).toBe(promoting);
    expect(current(pawn, { ...options, player: null })).toBe(NONE);
    expect(current(pawn, { ...options, pieces: [] })).toBe(NONE);
    expect(current(promoting, { ...options, moves: [] })).toBe(NONE);
  });

  it('marks captures, also en passant, and each square once', () => {
    expect(targetsOf('e5', options)).toEqual([
      { square: 'e6', capture: false },
      { square: 'd6', capture: true },
    ]);
    expect(targetsOf('b7', options)).toEqual([
      { square: 'b8', capture: false },
      { square: 'a8', capture: true },
    ]);
  });
});
