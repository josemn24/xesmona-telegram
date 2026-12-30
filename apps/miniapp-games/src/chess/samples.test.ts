import { checkedKing, ending, legalMoves } from '@xesmona/games/chess';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from './samples';
import { piecesOf } from './squares';

describe('chess samples', () => {
  it.each(SAMPLES)('$name can be played', ({ state }) => {
    expect(ending(state)).toBeNull();
    expect(legalMoves(state).length).toBeGreaterThan(0);
    // The last move, when there is one, left a piece where it says.
    if (state.last) {
      const squares = piecesOf(state.fen).map((piece) => piece.square);
      expect(squares).toContain(state.last.to);
      expect(squares).not.toContain(state.last.from);
    }
  });

  it('has a check with two answers', () => {
    const { state } = SAMPLES.find(({ name }) => name === 'Check')!;
    expect(checkedKing(state)).toBe('e1');
    expect(legalMoves(state)).toHaveLength(2);
  });
});
