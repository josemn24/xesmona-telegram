import { START } from '@xesmona/games/chess';
import { describe, expect, it } from 'vitest';
import { leadOf, lostBy } from './material';
import { piecesOf } from './squares';

describe('captured pieces', () => {
  it('has none at the start', () => {
    const pieces = piecesOf(START);
    expect([lostBy('w', pieces), lostBy('b', pieces), leadOf('w', pieces)]).toEqual([[], [], 0]);
  });

  it('lists what each side lost, the strongest first, and who is ahead', () => {
    // White lost a knight and a pawn; Black its queen.
    const pieces = piecesOf('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQKB1R w KQkq - 0 1');
    expect(lostBy('w', pieces)).toEqual(['n', 'p']);
    expect(lostBy('b', pieces)).toEqual(['q']);
    expect([leadOf('w', pieces), leadOf('b', pieces)]).toEqual([5, -5]);
  });

  it('does not count a promoted pawn as lost', () => {
    const pieces = piecesOf('rnbqkbnr/pppppppp/8/8/8/8/QPPPPPPP/RNBQKBNR w - - 0 1');
    expect(lostBy('w', pieces)).toEqual([]);
    expect(leadOf('w', pieces)).toBe(8);
  });
});
