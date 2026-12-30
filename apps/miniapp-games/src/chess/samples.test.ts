import { describe, expect, it } from 'vitest';
import { SAMPLES, mirrored, play, type Sample } from './samples';
import type { Move, Piece } from './squares';

const named = (name: string) => SAMPLES.find((sample) => sample.name === name)!;
const on = (pieces: readonly Piece[], square: string) => pieces.find((p) => p.square === square);
const after = (sample: Sample, move: Move) => play(sample.pieces, move);

describe('chess samples', () => {
  it.each([...SAMPLES, ...SAMPLES.map(mirrored)])('$name moves only its own pieces', (sample) => {
    for (const move of sample.moves) {
      expect(on(sample.pieces, move.from)?.color).toBe(sample.player);
      const next = after(sample, move);
      expect(on(next, move.from)).toBeUndefined();
      expect(on(next, move.to)?.color).toBe(sample.player);
      expect(new Set(next.map((p) => p.square)).size).toBe(next.length);
    }
    if (sample.check) expect(on(sample.pieces, sample.check)?.type).toBe('k');
  });

  it('plays the special moves, for both colours', () => {
    const castled = after(named('Castling'), { from: 'e1', to: 'c1' });
    expect([on(castled, 'c1')?.type, on(castled, 'd1')?.type]).toEqual(['k', 'r']);
    const black = after(mirrored(named('Castling')), { from: 'e8', to: 'g8' });
    expect([on(black, 'g8')?.type, on(black, 'f8')?.type]).toEqual(['k', 'r']);

    const passed = after(named('En passant'), { from: 'e5', to: 'f6' });
    expect(on(passed, 'f5')).toBeUndefined();
    expect(passed).toHaveLength(31);

    const promoted = after(named('Promotion'), { from: 'e7', to: 'd8', promotion: 'n' });
    expect(on(promoted, 'd8')).toEqual({ square: 'd8', color: 'w', type: 'n' });
  });
});
