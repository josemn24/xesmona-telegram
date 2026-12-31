import { describe, expect, it } from 'vitest';
import { SIZE } from '@xesmona/games/five-in-a-row';
import { BOARD, cellName, nearestCell, pointOf } from './points';

describe('five in a row points', () => {
  it('goes from every cell to its point and back', () => {
    for (let cell = 0; cell < SIZE * SIZE; cell++) expect(nearestCell(pointOf(cell))).toBe(cell);
  });

  it('takes the edge from up to one cell outside, and nothing further', () => {
    expect(nearestCell({ x: -60, y: 50 })).toBe(0);
    expect(nearestCell({ x: BOARD + 60, y: BOARD + 60 })).toBe(SIZE * SIZE - 1);
    expect(nearestCell({ x: -101, y: 50 })).toBeNull();
    expect(nearestCell({ x: 50, y: BOARD + 100 })).toBeNull();
  });

  it('names the corners and the centre', () => {
    expect([0, SIZE - 1, SIZE * (SIZE - 1), 60].map(cellName)).toEqual(['A11', 'K11', 'A1', 'F6']);
  });
});
