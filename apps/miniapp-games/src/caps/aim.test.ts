import { describe, it, expect } from 'vitest';
import { CAP, KICKOFF_MAX_SHOT, MAX_SHOT, MIN_SHOT, kickoff, mirror } from '@xesmona/games/caps';
import { aim, pick, firstContact } from './aim';

describe('pulling a cap', () => {
  const centre = { x: 32, y: 500 };
  const board = kickoff();
  board.caps[1] = centre;
  const scale = 310 / 600;
  it('can shoot at full power from the outside of the cap in a 390px viewport', () => {
    const grab = { x: 0, y: 500 };
    const release = { x: centre.x - 48 / scale, y: 500 };
    expect(40 + release.x * scale).toBeGreaterThan(0);
    expect(pick(board, 0, grab, scale)).toBe(1);
    expect(aim(1, centre, grab, release, scale)).toEqual({ cap: 1, dx: MAX_SHOT, dy: 0 });
  });
  it('picks the nearest own piece and cancels taps and returns', () => {
    const outside = { x: -5, y: 500 };
    expect(pick(board, 0, outside, scale)).toBe(1);
    expect(pick(board, 1, outside, scale)).toBeNull();
    expect(aim(1, centre, outside, outside, scale)).toBeNull();
    expect(aim(1, centre, outside, centre, scale)).toBeNull();
  });
  it('mirrors aim, and the guide ends where the edge first touches the ball', () => {
    const grab = mirror(centre);
    const move = aim(1, grab, grab, { x: grab.x + 150, y: 500 }, scale);
    expect(move).toEqual({ cap: 1, dx: -MAX_SHOT, dy: 0 });
    expect(firstContact(board, 1, { cap: 1, dx: 1000, dy: 0 })).toEqual({ x: 250, y: 500 });
    expect(firstContact(board, 1, { cap: 1, dx: -1000, dy: 0 })).toEqual(centre);
  });
  it.each([KICKOFF_MAX_SHOT, MAX_SHOT])(
    'keeps a full pull and diagonal rounding within %i',
    (limit) => {
      expect(
        aim(1, centre, centre, { x: centre.x - 48 / scale, y: 500 }, scale, 48, limit)?.dx,
      ).toBe(limit);
      let valid = true;
      for (let i = 0; i < 3600; i++) {
        for (const d of [CAP + 0.1, 50, 96, 134]) {
          const p = { x: centre.x + Math.cos(i) * d, y: centre.y + Math.sin(i) * d };
          const shot = aim(1, centre, centre, p, scale, 48, limit)!;
          const sq = shot.dx ** 2 + shot.dy ** 2;
          if (
            !Number.isInteger(shot.dx) ||
            !Number.isInteger(shot.dy) ||
            sq < MIN_SHOT ** 2 ||
            sq > limit ** 2
          )
            valid = false;
        }
      }
      expect(valid).toBe(true);
    },
  );
});
