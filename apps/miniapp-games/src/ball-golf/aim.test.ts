import { DEFAULTS, HOLE, START, simulate, type Pieces } from '@xesmona/games/ball-golf';
import { expect, it } from 'vitest';
import { preview } from './aim';

const pieces: Pieces = [{ x: 100, y: 900 }, START[1], { x: 130, y: 780 }, START[3]];

it('shows the way the ball really goes', () => {
  const shot = { seat: 0, dx: 60, dy: -400 } as const;
  const { ball } = preview(HOLE, pieces, shot);
  expect(ball?.piece).toBe(2);
  const { end } = simulate(HOLE, pieces, shot, DEFAULTS);
  const x = end[2]!.x - 130,
    y = end[2]!.y - 780;
  const angle = Math.atan2(y, x) - Math.atan2(ball!.uy, ball!.ux);
  expect(Math.abs(angle)).toBeLessThan(0.05);
});

it('shows none when the cap touches no ball', () => {
  expect(preview(HOLE, pieces, { seat: 0, dx: 400, dy: 0 }).ball).toBeNull();
});
