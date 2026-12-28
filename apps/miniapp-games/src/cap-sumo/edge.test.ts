import { DEFAULTS } from '@xesmona/games/cap-sumo';
import { expect, it } from 'vitest';
import { edgeAt, isSoon, shrinkText } from './edge';

it('says when the platform shrinks, until it no longer does', () => {
  expect(edgeAt(0)).toEqual({ radius: 300, next: 260, until: 6 });
  expect(shrinkText(edgeAt(3))).toBe('Shrinks in 3 shots');
  expect([3, 4, 5, 6].map((n) => isSoon(edgeAt(n)))).toEqual([false, true, true, false]);
  expect(shrinkText(edgeAt(5))).toBe('Shrinks after this shot');
  expect(edgeAt(6)).toEqual({ radius: 260, next: 220, until: 6 });
  expect(edgeAt(30)).toEqual({ radius: 100, next: 100, until: null });
  expect(shrinkText(edgeAt(30))).toBeNull();
  expect(isSoon(edgeAt(35))).toBe(false);
  expect(edgeAt(3, { ...DEFAULTS, shrinkBy: 0 }).until).toBeNull();
});
