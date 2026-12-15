import { expect, it } from 'vitest';
import { BALL } from '@xesmona/games/caps';
import { initialSkin, panels, roll, rotations } from './roll';

it('rolls in the direction of travel and reverses on a straight rebound', () => {
  const quarter = (Math.PI * BALL) / 2;
  const forward = roll(initialSkin, quarter, 0);
  expect(forward[0]![0]![0]).toBeCloseTo(initialSkin[0]![0]![2]);
  expect(panels(forward)).not.toBe(panels(initialSkin));
  const back = roll(forward, -quarter, 0);
  back.flat(2).forEach((value, i) => expect(value).toBeCloseTo(initialSkin.flat(2)[i]!));
});
it('keeps orientation at rest and integrates every step across turns', () => {
  const frames = [
    [0, 0],
    [10, 0],
    [10, 5],
    [10, 5],
  ].map(([x = 0, y = 0]) => ({ caps: [], ball: { x, y } }));
  const skins = rotations(frames, initialSkin);
  expect(skins[0]).toBe(initialSkin);
  expect(skins[2]).toEqual(roll(roll(initialSkin, 10, 0), 0, 5));
  expect(skins[3]).toBe(skins[2]);
});
