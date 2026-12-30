import { describe, expect, it } from 'vitest';
import { isLight, piecesOf, plyOf, placeOf, slidesOf, squareAt, squaresOnScreen } from './squares';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('chess squares', () => {
  it('puts White at the bottom, and Black when turned', () => {
    expect(placeOf('a1', false)).toEqual({ column: 0, row: 7 });
    expect(placeOf('h8', false)).toEqual({ column: 7, row: 0 });
    expect(placeOf('a1', true)).toEqual({ column: 7, row: 0 });
    expect(placeOf('h8', true)).toEqual({ column: 0, row: 7 });
    expect(placeOf('e2', false)).toEqual({ column: 4, row: 6 });
  });

  it.each([false, true])('goes from square to place and back (turned: %s)', (turned) => {
    const squares = squaresOnScreen(turned);
    expect(new Set(squares).size).toBe(64);
    for (const square of squares) expect(squareAt(placeOf(square, turned), turned)).toBe(square);
  });

  it('has a light square at the right of each player', () => {
    expect(isLight('h1')).toBe(true);
    expect(isLight('a8')).toBe(true);
    expect(isLight('a1')).toBe(false);
    expect(isLight('d1')).toBe(true);
  });

  it('reads the pieces of a FEN', () => {
    const pieces = piecesOf(START);
    expect(pieces).toHaveLength(32);
    expect(pieces).toContainEqual({ square: 'e1', color: 'w', type: 'k' });
    expect(pieces).toContainEqual({ square: 'd8', color: 'b', type: 'q' });
    expect(piecesOf('8/8/3p4/8/8/8/8/6N1 w - - 0 1')).toEqual([
      { square: 'd6', color: 'b', type: 'p' },
      { square: 'g1', color: 'w', type: 'n' },
    ]);
  });

  it('slides the piece that moved, and the rook in castling', () => {
    const last = { from: 'e1', to: 'g1' };
    expect(slidesOf(null, [])).toEqual([]);
    expect(slidesOf(last, piecesOf('8/8/8/8/8/8/8/5RK1'))).toEqual([
      last,
      { from: 'h1', to: 'f1' },
    ]);
    expect(slidesOf({ from: 'e8', to: 'c8' }, piecesOf('2kr4/8/8/8/8/8/8/8'))).toEqual([
      { from: 'e8', to: 'c8' },
      { from: 'a8', to: 'd8' },
    ]);
    expect(slidesOf(last, piecesOf('8/8/8/8/8/8/8/6R1'))).toEqual([last]);
  });

  it('counts the moves played', () => {
    expect(plyOf(START)).toBe(0);
    expect(plyOf('8/8/8/8/8/8/8/8 b - - 0 1')).toBe(1);
    expect(plyOf('8/8/8/8/8/8/8/8 w - - 4 12')).toBe(22);
  });
});
