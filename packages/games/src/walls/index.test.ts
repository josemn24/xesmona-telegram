import { describe, expect, it } from 'vitest';
import { walls, type Move } from '.';

describe('walls GameEngine', () => {
  it('parses the three move shapes', () => {
    expect(walls.parseMove({ to: 67 })).toEqual({ kind: 'pawn', to: 67 });
    expect(walls.parseMove({ h: 0 })).toEqual({ kind: 'wall', orientation: 'h', at: 0 });
    expect(walls.parseMove({ v: 63 })).toEqual({ kind: 'wall', orientation: 'v', at: 63 });
  });

  it.each([
    [{ to: 81 }],
    [{ to: -1 }],
    [{ h: 64 }],
    [{ v: 1.5 }],
    [{ to: '4' }],
    [{ to: 4, h: 3 }],
    [{ to: 4, extra: 1 }],
    [{}],
    [null],
    ['h3'],
    [42],
  ])('rejects %j', (input) => {
    expect(walls.parseMove(input)).toBeUndefined();
  });

  it('encodes moves as one key and round-trips', () => {
    const moves: Move[] = [
      { kind: 'pawn', to: 40 },
      { kind: 'wall', orientation: 'h', at: 12 },
      { kind: 'wall', orientation: 'v', at: 50 },
    ];
    expect(moves.map((move) => walls.encodeMove(move))).toEqual([{ to: 40 }, { h: 12 }, { v: 50 }]);
    for (const move of moves) expect(walls.parseMove(walls.encodeMove(move))).toEqual(move);
  });

  it('has no bot yet', () => {
    expect(walls.type).toBe('walls');
    expect('chooseMove' in walls).toBe(false);
  });
});
