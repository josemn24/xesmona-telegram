import { BALL, type Frame } from '@xesmona/games/ball-golf';
import { BALL as FOOTBALL } from '@xesmona/games/caps';
import { expect, it } from 'vitest';
import { roll } from '../caps/roll';
import { initialSkin, initialSkins, marks, rolled } from './ball';

const caps = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
] as const;
const frame = (a: [number, number] | null, b: [number, number] | null): Frame => [
  ...caps,
  ...[a, b].map((p) => p && { x: p[0], y: p[1] }),
];

it('is the size `roll` turns', () => {
  expect(BALL).toBe(FOOTBALL);
});
it('turns only the ball that moves', () => {
  const [, last] = rolled([frame([0, 0], [50, 50]), frame([10, 0], [50, 50])], initialSkins);
  expect(last![0]).toEqual(roll(initialSkin, 10, 0));
  expect(last![1]).toBe(initialSkin);
  expect(marks(last![0])).not.toEqual(marks(initialSkin));
});
it('keeps its turn while it is out of the board and when it is put back', () => {
  const skins = rolled(
    [frame([0, 0], null), frame([10, 0], null), frame(null, null), frame([0, 0], null)],
    initialSkins,
  );
  expect(skins[3]![0]).toBe(skins[1]![0]);
});
it('draws the stripe and the dimples whichever way it lies', () => {
  let skin = initialSkin;
  for (let i = 0; i < 60; i++) {
    skin = roll(skin, 7, i % 9);
    const { dimples, stripe } = marks(skin);
    expect(dimples).toMatch(/^M/);
    expect(stripe).toMatch(/^M.*L/);
  }
});
