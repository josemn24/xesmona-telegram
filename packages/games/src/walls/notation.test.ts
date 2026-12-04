import { describe, expect, it } from 'vitest';
import { squareName, toNotation } from './notation';
import { anchor } from './paths';

describe('walls notation', () => {
  it('names squares from seat 0 view', () => {
    expect(squareName(76)).toBe('e1');
    expect(squareName(4)).toBe('e9');
    expect(squareName(0)).toBe('a9');
    expect(squareName(8)).toBe('i9');
    expect(squareName(72)).toBe('a1');
    expect(squareName(80)).toBe('i1');
  });

  it('writes pawn moves as the target and walls by the square up and left of the anchor', () => {
    expect(toNotation({ kind: 'pawn', to: 67 })).toBe('e2');
    expect(toNotation({ kind: 'wall', orientation: 'h', at: anchor(6, 4) })).toBe('he3');
    expect(toNotation({ kind: 'wall', orientation: 'v', at: anchor(3, 3) })).toBe('vd6');
    expect(toNotation({ kind: 'wall', orientation: 'h', at: anchor(7, 7) })).toBe('hh2');
  });
});
