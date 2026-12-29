// What a game other than Cap Football needs; caps/aim.test.ts covers the rest with its numbers.
import { describe, expect, it } from 'vitest';
import { aim, firstContact, pick, powerLabel, type Shots } from './aim';
import { guideGeometry } from './guide';

const shots: Shots = {
  radius: 20,
  min: 10,
  max: 500,
  round: (cap, x, y) => ({ cap, dx: Math.round(x), dy: Math.round(y) }),
};
const pull = { pull: 60, limit: 500, fixed: true, exponent: 1 };
const centre = { x: 100, y: 100 };

describe('a game with its own caps and limits', () => {
  it('gives power from the edge of its own cap to its own maximum', () => {
    const at = (distance: number, options = pull) =>
      aim(shots, 3, centre, 50, { x: 100 - distance, y: 100 }, 1, options);
    expect(at(20)).toBeNull();
    expect(at(20.1)?.move).toEqual({ cap: 3, dx: 10, dy: 0 });
    expect(at(40)).toEqual({ move: { cap: 3, dx: 250, dy: 0 }, capped: false });
    expect(at(60)).toEqual({ move: { cap: 3, dx: 500, dy: 0 }, capped: true });
    expect(at(60, { ...pull, limit: 200 })?.move.dx).toBe(200);
  });
  it('labels the limit against its own maximum', () => {
    const move = { cap: 0, dx: 200, dy: 0 };
    expect(powerLabel(500, 'context', move, 200, true)).toBe('MAX');
    expect(powerLabel(500, 'context', move, 500, true)).toBeNull();
    expect(powerLabel(500, 'live', move, 500, false)).toBe('40%');
  });
  it('picks the nearest of any number of caps', () => {
    const caps = [centre, { x: 130, y: 100 }];
    expect(pick(caps, 20, { x: 117, y: 100 }, 1)).toBe(1);
    expect(pick(caps, 20, { x: 160, y: 100 }, 1)).toBeNull();
    expect(pick([], 20, centre, 1)).toBeNull();
  });
  it('skips a cap that is out, and keeps the numbers of the rest', () => {
    expect(pick([null, centre, null], 20, centre, 1)).toBe(1);
    expect(pick([null, null], 20, centre, 1)).toBeNull();
  });
});

describe('the path on a board without walls', () => {
  const move = { cap: 0, dx: 300, dy: 400 };
  it('ends at the first circle, whatever their order', () => {
    const near = { x: 160, y: 180, radius: 20 },
      far = { x: 220, y: 260, radius: 20 };
    for (const circles of [
      [near, far],
      [far, near],
    ]) {
      const { x, y } = firstContact(centre, move, 20, circles, 1000);
      expect(x).toBeCloseTo(136);
      expect(y).toBeCloseTo(148);
    }
  });
  it('goes on to the reach with nothing in front, and the guide fades without a ring', () => {
    const behind = { x: 40, y: 20, radius: 20 };
    const contact = firstContact(centre, move, 20, [behind], 1000);
    expect(contact.x).toBeCloseTo(700);
    expect(contact.y).toBeCloseTo(900);
    const guide = guideGeometry(centre, contact);
    expect(guide.circleOpacity).toBe(0);
    expect(guide.end.x).toBeCloseTo(340);
    expect(guide.gradient).not.toBeNull();
  });
});

describe('the path on a board with walls', () => {
  const across = { from: { x: 0, y: 300 }, to: { x: 200, y: 300 }, radius: 5 };
  const contact = (from: { x: number; y: number }, dx: number, dy: number, walls = [across]) =>
    firstContact(from, { cap: 0, dx, dy }, 20, [], 1000, walls);
  it('stops a cap’s radius short of a wall, from either side', () => {
    expect(contact(centre, 0, 300).y).toBeCloseTo(275);
    expect(contact({ x: 100, y: 500 }, 0, -300).y).toBeCloseTo(325);
  });
  it('stops at a wall at an angle', () => {
    const slope = { from: { x: 0, y: 200 }, to: { x: 400, y: 600 }, radius: 5 };
    const { x, y } = contact({ x: 200, y: 200 }, 0, 300, [slope]);
    expect(x).toBeCloseTo(200);
    expect(y).toBeCloseTo(400 - 25 * Math.SQRT2);
  });
  it('touches its round end, and goes by further out or away from it', () => {
    // 15 past the end: 25² = 15² + 20².
    expect(contact({ x: 215, y: 100 }, 0, 300).y).toBeCloseTo(280);
    expect(contact({ x: 226, y: 100 }, 0, 300).y).toBeCloseTo(1100);
    expect(contact(centre, 0, -300).y).toBeCloseTo(-900);
    expect(contact(centre, 300, 0).x).toBeCloseTo(1100);
  });
  it('stops at whatever comes first', () => {
    const circle = { x: 100, y: 180, radius: 20 };
    const { y } = firstContact(centre, { cap: 0, dx: 0, dy: 300 }, 20, [circle], 1000, [across]);
    expect(y).toBeCloseTo(140);
  });
});
