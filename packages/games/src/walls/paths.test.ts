import { describe, expect, it } from 'vitest';
import {
  DOWN,
  UP,
  anchor,
  blockedMask,
  distanceToGoal,
  hasPath,
  neighbours,
  shortestPath,
  step,
} from './paths';

const empty = blockedMask({ h: [], v: [] });
/** Horizontal walls between rows 4 and 5 over columns 0–7: only column 8 is open. */
const detour = blockedMask({ h: [anchor(4, 0), anchor(4, 2), anchor(4, 4), anchor(4, 6)], v: [] });

describe('walls paths', () => {
  it('blocks both squares on each side of a wall', () => {
    const mask = blockedMask({ h: [anchor(0, 0)], v: [] });
    expect(step(mask, 0, DOWN)).toBeUndefined();
    expect(step(mask, 1, DOWN)).toBeUndefined();
    expect(step(mask, 9, UP)).toBeUndefined();
    expect(step(mask, 10, UP)).toBeUndefined();
    expect(step(mask, 2, DOWN)).toBe(11);

    const vertical = blockedMask({ h: [], v: [anchor(0, 0)] });
    expect(neighbours(vertical, 0)).toEqual([9]);
    expect(neighbours(vertical, 10)).toEqual([1, 19, 11]);
  });

  it('stops at the board edges', () => {
    expect(neighbours(empty, 0)).toEqual([9, 1]);
    expect(neighbours(empty, 80)).toEqual([71, 79]);
  });

  it('measures the distance to each goal row', () => {
    expect(distanceToGoal(empty, 76, 0)).toBe(8);
    expect(distanceToGoal(empty, 4, 8)).toBe(8);
    expect(distanceToGoal(empty, 40, 0)).toBe(4);
    expect(distanceToGoal(detour, 76, 0)).toBe(12);
  });

  it('returns a shortest path made of open steps', () => {
    const path = shortestPath(detour, 76, 0);
    expect(path).toHaveLength(13);
    expect(path?.[0]).toBe(76);
    expect(Math.floor((path?.at(-1) ?? -1) / 9)).toBe(0);
    for (let i = 1; i < (path?.length ?? 0); i++) {
      expect(neighbours(detour, path?.[i - 1] ?? -1)).toContain(path?.[i]);
    }
  });

  it('finds no path out of a closed pocket', () => {
    // Squares 0 and 1 closed in by a horizontal wall under them and a vertical one to the right.
    const mask = blockedMask({ h: [anchor(0, 0)], v: [anchor(0, 1)] });
    expect(hasPath(mask, 0, 8)).toBe(false);
    expect(distanceToGoal(mask, 1, 8)).toBeUndefined();
    expect(shortestPath(mask, 0, 8)).toBeUndefined();
    expect(hasPath(mask, 2, 8)).toBe(true);
  });
});
